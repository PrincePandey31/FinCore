export type PaymentStatus = 'PENDING' | 'SETTLED' | 'FAILED';
export type Payment = { id: string; intentId: string; sourceWalletId: string; destinationWalletId: string; amountMinor: string; currency: string; state: PaymentStatus; transactionId: string | null; createdAt: string; completedAt: string | null };
export function paymentStatus(state: PaymentStatus) {
  if (state === 'PENDING') return { title: 'Awaiting provider', detail: 'Funds reserved, not yet sent.', tone: 'warning' };
  if (state === 'SETTLED') return { title: 'Completed', detail: 'Funds sent to the recipient.', tone: 'success' };
  return { title: 'Failed', detail: 'Reserved funds returned to available balance.', tone: 'error' };
}
export function settlementAccess(role: string) { return ['FINANCE_ADMIN','PLATFORM_ADMIN'].includes(role); }
