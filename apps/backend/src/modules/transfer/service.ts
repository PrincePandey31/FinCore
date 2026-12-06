import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { active,audit,consumeTransferConfirmation,denied,forbidden,IdentityError,intentHash,lockedSession,type Tx } from '../identity/service.js';
import { walletBalance,missing } from '../wallet/service.js';
import { assertFunds,parseTransfer,type TransferRequest } from './validation.js';
export type TransferActor={id:string;userId:string};
const conflict=()=>new IdentityError(409,'IDEMPOTENCY_CONFLICT','Intent ID already used for different transfer details');
const inconsistent=()=>new IdentityError(409,'TRANSFER_STATE_INVALID','Transfer state requires operator review');
export async function executeTransferInTransaction(tx:Tx,actor:TransferActor,request:TransferRequest) {
  // Validate even when called internally, not only through HTTP.
  const {intent,confirmationId,key}=parseTransfer({...request.intent,confirmationId:request.confirmationId},request.key);
  const s=await lockedSession(tx,actor.id);
  if(!s||!active(s)||s.userId!==actor.userId) throw denied();
  if(s.user.role!=='CUSTOMER'||!s.user.customerId) throw forbidden();
  const customerId=s.user.customerId, scope='transfer:v1:'+customerId, hash=intentHash(intent);
  // The unique (scope,key) constraint arbitrates concurrent requests across sessions.
  // At READ COMMITTED a subsequent statement observes a concurrent committed winner.
  await tx.$executeRaw`INSERT INTO "IdempotencyRecord" (id,scope,key,"requestHash") VALUES (${randomUUID()}::uuid,${scope},${key},${hash}) ON CONFLICT (scope,key) DO NOTHING`;
  const record=await tx.idempotencyRecord.findUniqueOrThrow({where:{scope_key:{scope,key}}});
  if(record.requestHash!==hash) throw conflict();
  const reference='transfer:v1:'+customerId+':'+key;
  if(record.resultRef) {
    const posted=await tx.ledgerTransaction.findUnique({where:{reference}});
    if(!posted||posted.id!==record.resultRef||posted.state!=='POSTED') throw inconsistent();
    return {replayed:true,data:{transactionId:posted.id,reference:posted.reference,state:posted.state,createdAt:posted.createdAt,...intent}};
  }
  // Every financial writer must acquire these locks in ascending UUID order before reading funds.
  // Separate statements after locking are essential: an earlier snapshot could miss a prior debit.
  for(const id of [intent.sourceWalletId,intent.destinationWalletId].sort()) {
    const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Wallet" WHERE id=${id}::uuid FOR UPDATE`;
    if(rows.length!==1) throw missing();
  }
  const source=await tx.wallet.findFirst({where:{id:intent.sourceWalletId,customerId,currency:intent.currency},include:{account:true}});
  const destination=await tx.wallet.findFirst({where:{id:intent.destinationWalletId,currency:intent.currency},include:{account:true}});
  if(!source||!destination) throw missing();
  if(!source.account||!destination.account||source.account.kind!=='WALLET_LIABILITY'||destination.account.kind!=='WALLET_LIABILITY'||source.account.currency!==intent.currency||destination.account.currency!==intent.currency) throw inconsistent();
  // Consume the exact confirmed intent inside this transaction; failure later restores it.
  await consumeTransferConfirmation(tx,actor.userId,actor.id,confirmationId,intent);
  const balance=await walletBalance(tx,customerId,source.id);
  if(!assertFunds(balance.availableBalanceMinor,intent.amountMinor)) throw new IdentityError(409,'INSUFFICIENT_FUNDS','Available balance is insufficient');
  const amount=BigInt(intent.amountMinor);
  const draft=await tx.ledgerTransaction.create({data:{reference,currency:intent.currency}});
  await tx.ledgerEntry.createMany({data:[
    {transactionId:draft.id,accountId:source.account.id,side:'DEBIT',amountMinor:amount},
    {transactionId:draft.id,accountId:destination.account.id,side:'CREDIT',amountMinor:amount}
  ]});
  // Phase 3 SQL triggers validate posting, immutability and balanced entries at commit.
  const posted=await tx.ledgerTransaction.update({where:{id:draft.id},data:{state:'POSTED'}});
  await audit(tx,actor.userId,'TRANSFER_POSTED',posted.id);
  await tx.idempotencyRecord.update({where:{id:record.id},data:{resultRef:posted.id}});
  return {replayed:false,data:{transactionId:posted.id,reference:posted.reference,state:posted.state,createdAt:posted.createdAt,...intent}};
}
export async function executeTransfer(db:PrismaClient,actor:TransferActor,input:TransferRequest) {
  try {
    return await db.$transaction(tx=>executeTransferInTransaction(tx,actor,input),{isolationLevel:'ReadCommitted',maxWait:5000,timeout:20000});
  } catch(e) {
    const code=(e as {code?:string}|null)?.code;
    if(code==='P2034'||code==='P2028'||code==='P2024') throw new IdentityError(503,'TRANSFER_RETRY','Retry the identical intent and idempotency key');
    throw e;
  }
}
