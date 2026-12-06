export type DisputeState = 'OPEN' | 'REFUNDED' | 'REJECTED';
export type Decision = 'REFUND' | 'REJECT';
export const canReview = (role: string) => role === 'FINANCE_ADMIN' || role === 'PLATFORM_ADMIN';
export function decisionAction(state: DisputeState, decision: Decision) {
  if (state === 'OPEN') return 'APPLY';
  return (state === 'REFUNDED' && decision === 'REFUND') || (state === 'REJECTED' && decision === 'REJECT') ? 'REPLAY' : 'CONFLICT';
}
export function hasRefundFunds(availableMinor: string, amountMinor: bigint) {
  return amountMinor > 0n && BigInt(availableMinor) >= amountMinor;
}
export function inverseEntries(entries: { accountId: string; side: 'DEBIT' | 'CREDIT'; amountMinor: bigint }[]) {
  return entries.map(e => ({accountId:e.accountId, amountMinor:e.amountMinor, side:e.side === 'DEBIT' ? 'CREDIT' as const : 'DEBIT' as const}));
}
