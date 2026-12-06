import type { PrismaClient } from '../../generated/prisma/client.js';
import { active, audit, denied, forbidden, IdentityError, lockedSession, type Tx } from '../identity/service.js';
import { missing, walletBalance } from '../wallet/service.js';
import type { PaymentActor } from '../payment/service.js';
import { canReview, decisionAction, hasRefundFunds, inverseEntries, type Decision } from './policy.js';

const conflict = (message:string) => new IdentityError(409,'DISPUTE_CONFLICT',message);
export function disputeReceipt<T extends { amountMinor: bigint }>(d:T) {
  const {amountMinor,...rest}=d;
  return {...rest,amountMinor:amountMinor.toString()};
}
async function session(tx:Tx,a:PaymentActor) {
  const s=await lockedSession(tx,a.id);
  if(!s||s.userId!==a.userId||!active(s)) throw denied();
  return s;
}
async function lockPayment(tx:Tx,paymentId:string) {
  const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Payment" WHERE id=${paymentId}::uuid FOR UPDATE`;
  if(!rows.length) throw missing();
  return tx.payment.findUniqueOrThrow({where:{id:paymentId},include:{sourceWallet:true,destinationWallet:true}});
}
export async function openInTransaction(tx:Tx,a:PaymentActor,paymentId:string,reason:string) {
  const s=await session(tx,a);
  if(s.user.role!=='CUSTOMER'||!s.user.customerId) throw forbidden();
  const p=await lockPayment(tx,paymentId);
  if(p.sourceWallet.customerId!==s.user.customerId) throw missing();
  const existing=await tx.dispute.findUnique({where:{paymentId}});
  if(existing) {
    if(existing.reason!==reason) throw conflict('A dispute already exists for this payment');
    return {replayed:true,data:disputeReceipt(existing)};
  }
  if(p.state!=='SETTLED'||!p.transactionId) throw conflict('Only completed payments can be disputed');
  if(await tx.ledgerTransaction.findUnique({where:{reversalOfId:p.transactionId}})) throw conflict('Payment already reversed; contact operations');
  const d=await tx.dispute.create({data:{paymentId,amountMinor:p.amountMinor,reason}});
  await audit(tx,s.userId,'DISPUTE_OPENED',d.id);
  return {replayed:false,data:disputeReceipt(d)};
}
export async function decideInTransaction(tx:Tx,a:PaymentActor,disputeId:string,decision:Decision,resolution:string) {
  const s=await session(tx,a);
  if(!canReview(s.user.role)) throw forbidden();
  const initial=await tx.dispute.findUnique({where:{id:disputeId}});
  if(!initial) throw missing();
  const p=await lockPayment(tx,initial.paymentId);
  const d=await tx.dispute.findUniqueOrThrow({where:{id:disputeId}});
  const action=decisionAction(d.state,decision);
  if(action==='CONFLICT'||(action==='REPLAY'&&d.resolution!==resolution)) throw conflict('Dispute already resolved differently');
  if(action==='REPLAY') return {replayed:true,data:disputeReceipt(d)};
  let refundTransactionId:string|null=null;
  if(decision==='REFUND') {
    if(p.state!=='SETTLED'||!p.transactionId||p.amountMinor!==d.amountMinor) throw conflict('Payment requires reconciliation');
    for(const walletId of [p.sourceWalletId,p.destinationWalletId].sort()) {
      const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Wallet" WHERE id=${walletId}::uuid FOR UPDATE`;
      if(!rows.length) throw missing();
    }
    const original=await tx.ledgerTransaction.findUniqueOrThrow({where:{id:p.transactionId},include:{entries:{include:{account:true}},reversal:true,settlement:true}});
    const matches=(side:'DEBIT'|'CREDIT',walletId:string)=>original.entries.some(e=>e.side===side&&e.amountMinor===p.amountMinor&&e.account.walletId===walletId&&e.account.kind==='WALLET_LIABILITY'&&e.account.currency===p.currency);
    if(original.state!=='POSTED'||original.currency!==p.currency||original.reversal||original.entries.length!==2||!matches('DEBIT',p.sourceWalletId)||!matches('CREDIT',p.destinationWalletId)||original.settlement?.state!=='SETTLED'||original.settlement.providerReference!=='sim:'+p.id) throw conflict('Original posting requires reconciliation');
    const balance=await walletBalance(tx,p.destinationWallet.customerId,p.destinationWalletId);
    if(!hasRefundFunds(balance.availableBalanceMinor,p.amountMinor)) throw new IdentityError(409,'REFUND_FUNDS_UNAVAILABLE','Recipient has insufficient available funds. Dispute remains open.');
    const reversal=await tx.ledgerTransaction.create({data:{reference:'refund:v1:'+d.id,currency:p.currency,reversalOfId:original.id}});
    await tx.ledgerEntry.createMany({data:inverseEntries(original.entries).map(e=>({...e,transactionId:reversal.id}))});
    await tx.ledgerTransaction.update({where:{id:reversal.id},data:{state:'POSTED'}});
    refundTransactionId=reversal.id;
    await audit(tx,s.userId,'REFUND_POSTED',reversal.id);
  }
  const updated=await tx.dispute.update({where:{id:d.id},data:{state:decision==='REFUND'?'REFUNDED':'REJECTED',resolution,reviewedBy:s.userId,resolvedAt:new Date(),refundTransactionId}});
  await audit(tx,s.userId,decision==='REFUND'?'DISPUTE_REFUNDED':'DISPUTE_REJECTED',d.id);
  return {replayed:false,data:disputeReceipt(updated)};
}
async function atomic<T>(db:PrismaClient,work:(tx:Tx)=>Promise<T>) {
  try { return await db.$transaction(work,{isolationLevel:'ReadCommitted',maxWait:5000,timeout:20000}); }
  catch(e) { if(['P2034','P2028','P2024'].includes((e as {code?:string}|null)?.code??'')) throw new IdentityError(503,'DISPUTE_RETRY','Retry the same dispute request'); throw e; }
}
export const openDispute=(db:PrismaClient,a:PaymentActor,paymentId:string,reason:string)=>atomic(db,tx=>openInTransaction(tx,a,paymentId,reason));
export const decideDispute=(db:PrismaClient,a:PaymentActor,disputeId:string,decision:Decision,resolution:string)=>atomic(db,tx=>decideInTransaction(tx,a,disputeId,decision,resolution));
