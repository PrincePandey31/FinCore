type StatementRow = { debitMinor: string; creditMinor: string };
export function statementPage<T extends StatementRow>(walletId: string, data: T[], page: {limit:number; nextCursor:string|null}) {
  const totals = data.reduce((a, r) => ({debit:a.debit+BigInt(r.debitMinor),credit:a.credit+BigInt(r.creditMinor)}), {debit:0n,credit:0n});
  return {walletId, currency:'INR', unit:'paise', scope:'page', data, page,
    totals:{debitMinor:totals.debit.toString(),creditMinor:totals.credit.toString(),netMinor:(totals.credit-totals.debit).toString()}};
}
