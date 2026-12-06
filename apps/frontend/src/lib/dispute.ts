export type Dispute = {id:string;paymentId:string;amountMinor:string;reason:string;state:'OPEN'|'REFUNDED'|'REJECTED';resolution:string|null;refundTransactionId:string|null;createdAt:string;resolvedAt:string|null};
export type Finding = {paymentId:string;state?:string;amountMinor?:string;refundState?:string|null;issues:string[]};
export function disputeStatus(state:Dispute['state']) {
  if(state==='OPEN') return {title:'Under review',detail:'A finance administrator will review your request.'};
  if(state==='REFUNDED') return {title:'Refunded',detail:'The full payment was returned to the original wallet.'};
  return {title:'Declined',detail:'No money was moved by this decision.'};
}
const labels:Record<string,string>={HOLD_MISMATCH:'Reserved funds do not match payment',PROVIDER_EVENT_MISMATCH:'Provider outcome does not match payment',LEDGER_MISMATCH:'Ledger posting does not match payment',SETTLEMENT_MISMATCH:'Settlement reference or status differs',UNEXPECTED_POSTING:'Unexpected ledger transaction',DISPUTE_MISMATCH:'Dispute amount or payment status differs',REFUND_MISMATCH:'Refund does not match reversal',UNTRACKED_REVERSAL:'Reversal without an approved refund',UNKNOWN_LOCAL_PAYMENT:'Provider payment not found locally',PROVIDER_STATE_MISMATCH:'Provider reports a different status',PROVIDER_AMOUNT_MISMATCH:'Provider reports a different amount',PROVIDER_REFERENCE_MISMATCH:'Provider reference differs'};
export const findingLabel=(code:string)=>labels[code]??code;
export function statementBody(text:string):{rows:unknown[]} {
  if(text.length>60000) throw new Error('Statement is too large. Use batches of up to 100 rows.');
  const data:unknown=JSON.parse(text);
  if(!Array.isArray(data)||data.length<1||data.length>100) throw new Error('Paste a JSON array containing 1–100 statement rows.');
  return {rows:data};
}
