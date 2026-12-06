import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { active, audit, consumeTransferConfirmation, denied, forbidden, IdentityError, intentHash, lockedSession, type Tx } from '../identity/service.js';
import { walletBalance, missing } from '../wallet/service.js';
import { parseTransfer, type TransferRequest } from '../transfer/validation.js';
import { canSettle, transition, type ProviderEvent } from './provider.js';

export type PaymentActor = { id: string; userId: string; user: { role: string; customerId: string | null } };
const conflict = () => new IdentityError(409,'PAYMENT_CONFLICT','Payment intent or provider outcome conflicts with an existing record');
const invalidState = () => new IdentityError(409,'PAYMENT_STATE_INVALID','Payment requires operator review');
const insufficient = () => new IdentityError(409,'INSUFFICIENT_FUNDS','Available balance is insufficient');
export function receipt<T extends { amountMinor: bigint }>(p: T): Omit<T,'amountMinor'> & {amountMinor:string} {
  const {amountMinor,...rest}=p;
  return {...rest,amountMinor:amountMinor.toString()};
}
async function session(tx: Tx, actor: PaymentActor) {
  const s = await lockedSession(tx,actor.id);
  if (!s || !active(s) || s.userId !== actor.userId) throw denied();
  return s;
}
async function lockWallets(tx: Tx, sourceId: string, destinationId: string) {
  for (const id of [sourceId,destinationId].sort()) {
    const rows = await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Wallet" WHERE id=${id}::uuid FOR UPDATE`;
    if (rows.length !== 1) throw missing();
  }
  const source = await tx.wallet.findUniqueOrThrow({where:{id:sourceId},include:{account:true}});
  const destination = await tx.wallet.findUniqueOrThrow({where:{id:destinationId},include:{account:true}});
  const a = source.account, b = destination.account;
  if (source.currency !== 'INR' || destination.currency !== 'INR' || !a || !b || a.kind !== 'WALLET_LIABILITY' || b.kind !== 'WALLET_LIABILITY' || a.currency !== 'INR' || b.currency !== 'INR') throw invalidState();
  return { source, destination, debitAccountId:a.id, creditAccountId:b.id };
}
export async function initiateInTransaction(tx: Tx, actor: PaymentActor, request: TransferRequest) {
  const {intent,confirmationId,key}=parseTransfer({...request.intent,confirmationId:request.confirmationId},request.key);
  const s=await session(tx,actor);
  if(s.user.role!=='CUSTOMER'||!s.user.customerId) throw forbidden();
  const customerId=s.user.customerId, scope='transfer:v1:'+customerId, hash='payment:v1:'+intentHash(intent);
  await tx.$executeRaw`INSERT INTO "IdempotencyRecord" (id,scope,key,"requestHash") VALUES (${randomUUID()}::uuid,${scope},${key},${hash}) ON CONFLICT (scope,key) DO NOTHING`;
  const record=await tx.idempotencyRecord.findUniqueOrThrow({where:{scope_key:{scope,key}}});
  if(record.requestHash!==hash) throw conflict();
  if(record.resultRef) {
    const p=await tx.payment.findFirst({where:{id:record.resultRef,sourceWallet:{customerId}}});
    if(!p) throw invalidState();
    return {replayed:true,data:receipt(p)};
  }
  const {source}=await lockWallets(tx,intent.sourceWalletId,intent.destinationWalletId);
  if(source.customerId!==customerId) throw missing();
  await consumeTransferConfirmation(tx,actor.userId,actor.id,confirmationId,intent);
  const balance=await walletBalance(tx,customerId,source.id);
  const amount=BigInt(intent.amountMinor);
  if(BigInt(balance.availableBalanceMinor)<amount) throw insufficient();
  const hold=await tx.hold.create({data:{walletId:source.id,amountMinor:amount}});
  const p=await tx.payment.create({data:{intentId:key,sourceWalletId:source.id,destinationWalletId:intent.destinationWalletId,holdId:hold.id,currency:'INR',amountMinor:amount}});
  await audit(tx,actor.userId,'PAYMENT_RESERVED',p.id);
  await tx.idempotencyRecord.update({where:{id:record.id},data:{resultRef:p.id}});
  return {replayed:false,data:receipt(p)};
}
export async function applyInTransaction(tx: Tx, event: ProviderEvent, actor?: PaymentActor) {
  if(actor && !canSettle((await session(tx,actor)).user.role)) throw forbidden();
  const locked=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Payment" WHERE id=${event.paymentId}::uuid FOR UPDATE`;
  if(!locked.length) throw missing();
  const p=await tx.payment.findUniqueOrThrow({where:{id:event.paymentId},include:{hold:true}});
  const prior=await tx.paymentEvent.findUnique({where:{id:event.eventId}});
  if(prior) {
    if(prior.paymentId!==p.id||prior.outcome!==event.outcome) throw conflict();
    return {replayed:true,data:receipt(await tx.payment.findUniqueOrThrow({where:{id:p.id}}))};
  }
  const action=transition(p.state,event.outcome);
  if(action==='CONFLICT') throw conflict();
  const created=await tx.paymentEvent.createMany({data:[{id:event.eventId,paymentId:p.id,outcome:event.outcome}],skipDuplicates:true});
  if(!created.count) {
    const existing=await tx.paymentEvent.findUniqueOrThrow({where:{id:event.eventId}});
    if(existing.paymentId!==p.id||existing.outcome!==event.outcome) throw conflict();
    return {replayed:true,data:receipt(await tx.payment.findUniqueOrThrow({where:{id:p.id}}))};
  }
  if(action==='REPLAY') return {replayed:true,data:receipt(await tx.payment.findUniqueOrThrow({where:{id:p.id}}))};
  const {source,debitAccountId,creditAccountId}=await lockWallets(tx,p.sourceWalletId,p.destinationWalletId);
  const hold=await tx.hold.findUniqueOrThrow({where:{id:p.holdId}});
  if(hold.state!=='ACTIVE'||hold.walletId!==source.id||hold.amountMinor!==p.amountMinor) throw invalidState();
  let transactionId:string|null=null;
  if(event.outcome==='SETTLED') {
    const balance=await walletBalance(tx,source.customerId,source.id);
    if(BigInt(balance.ledgerBalanceMinor)<BigInt(balance.reservedBalanceMinor)) throw invalidState();
    const draft=await tx.ledgerTransaction.create({data:{reference:'transfer:v1:'+source.customerId+':'+p.intentId,currency:p.currency}});
    await tx.ledgerEntry.createMany({data:[{transactionId:draft.id,accountId:debitAccountId,side:'DEBIT',amountMinor:p.amountMinor},{transactionId:draft.id,accountId:creditAccountId,side:'CREDIT',amountMinor:p.amountMinor}]});
    await tx.ledgerTransaction.update({where:{id:draft.id},data:{state:'POSTED'}});
    await tx.settlement.create({data:{transactionId:draft.id,providerReference:'sim:'+p.id,state:'SETTLED'}});
    transactionId=draft.id;
  }
  await tx.hold.update({where:{id:hold.id},data:{state:event.outcome==='SETTLED'?'CAPTURED':'RELEASED'}});
  const updated=await tx.payment.update({where:{id:p.id},data:{state:event.outcome,transactionId,completedAt:new Date()}});
  await audit(tx,actor?.userId??'simulated-provider',event.outcome==='SETTLED'?'PAYMENT_SETTLED':'PAYMENT_FAILED',p.id);
  return {replayed:false,data:receipt(updated)};
}
async function atomic<T>(db: PrismaClient, work:(tx:Tx)=>Promise<T>) {
  try { return await db.$transaction(work,{isolationLevel:'ReadCommitted',maxWait:5000,timeout:20000}); }
  catch(e) { if(['P2034','P2028','P2024'].includes((e as {code?:string}|null)?.code??'')) throw new IdentityError(503,'PAYMENT_RETRY','Retry the identical request'); throw e; }
}
export const initiatePayment=(db:PrismaClient,actor:PaymentActor,request:TransferRequest)=>atomic(db,tx=>initiateInTransaction(tx,actor,request));
export const applyEvent=(db:PrismaClient,event:ProviderEvent,actor?:PaymentActor)=>atomic(db,tx=>applyInTransaction(tx,event,actor));
