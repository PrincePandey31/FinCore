type Entry = {side:string;amountMinor:bigint;account:{walletId:string|null;currency:string;kind:string}};
type Posting = {id:string;state:string;currency:string;reversalOfId:string|null;entries:Entry[]};
export type PaymentSnapshot = {
  id:string; state:string; currency:string; amountMinor:bigint; sourceWalletId:string; destinationWalletId:string; transactionId:string|null;
  hold:{state:string;walletId:string;amountMinor:bigint}|null;
  events:{outcome:string}[];
  transaction:(Posting & {settlement:{state:string;providerReference:string}|null;reversal:Posting|null})|null;
  dispute:{state:string;amountMinor:bigint;refundTransactionId:string|null}|null;
};
function entriesMatch(t:Posting,p:PaymentSnapshot,reverse=false) {
  return t.state==='POSTED'&&t.currency===p.currency&&t.entries.length===2&&(['DEBIT','CREDIT'] as const).every(side=>t.entries.some(e=>e.side===side&&e.amountMinor===p.amountMinor&&e.account.kind==='WALLET_LIABILITY'&&e.account.currency===p.currency&&e.account.walletId===((side==='DEBIT')!==reverse?p.sourceWalletId:p.destinationWalletId)));
}
export function inspectPayment(p:PaymentSnapshot) {
  const issues:string[]=[];
  const expectedHold=p.state==='PENDING'?'ACTIVE':p.state==='SETTLED'?'CAPTURED':'RELEASED';
  if(!p.hold||p.hold.state!==expectedHold||p.hold.walletId!==p.sourceWalletId||p.hold.amountMinor!==p.amountMinor) issues.push('HOLD_MISMATCH');
  if(p.state==='PENDING'?p.events.length>0:!p.events.some(e=>e.outcome===p.state)||p.events.some(e=>e.outcome!==p.state)) issues.push('PROVIDER_EVENT_MISMATCH');
  const t=p.transaction;
  if(p.state==='SETTLED') {
    if(!t||t.id!==p.transactionId||t.reversalOfId!==null||!entriesMatch(t,p)) issues.push('LEDGER_MISMATCH');
    if(t?.settlement?.state!=='SETTLED'||t.settlement.providerReference!=='sim:'+p.id) issues.push('SETTLEMENT_MISMATCH');
  } else if(t||p.transactionId) issues.push('UNEXPECTED_POSTING');
  const d=p.dispute,r=t?.reversal;
  if(d&&(p.state!=='SETTLED'||d.amountMinor!==p.amountMinor)) issues.push('DISPUTE_MISMATCH');
  if(d?.state==='REFUNDED') {
    if(!r||r.id!==d.refundTransactionId||r.reversalOfId!==t?.id||!entriesMatch(r,p,true)) issues.push('REFUND_MISMATCH');
  } else if(r||d?.refundTransactionId) issues.push('UNTRACKED_REVERSAL');
  return {paymentId:p.id,state:p.state,amountMinor:p.amountMinor.toString(),refundState:d?.state??null,issues};
}
export type StatementRow={paymentId:string;state:'SETTLED'|'FAILED';currency:'INR';amountMinor:string;providerReference:string};
export type LocalPayment={id:string;state:string;currency:string;amountMinor:bigint;transaction:{settlement:{providerReference:string}|null}|null};
export function compareStatement(row:StatementRow,p:LocalPayment|null) {
  const issues:string[]=[];
  if(!p) issues.push('UNKNOWN_LOCAL_PAYMENT');
  else {
    if(p.state!==row.state) issues.push('PROVIDER_STATE_MISMATCH');
    if(p.currency!==row.currency||p.amountMinor.toString()!==row.amountMinor) issues.push('PROVIDER_AMOUNT_MISMATCH');
    const ref=row.state==='SETTLED'?p.transaction?.settlement?.providerReference:'sim:'+p.id;
    if(ref!==row.providerReference) issues.push('PROVIDER_REFERENCE_MISMATCH');
  }
  return {paymentId:row.paymentId,issues};
}
