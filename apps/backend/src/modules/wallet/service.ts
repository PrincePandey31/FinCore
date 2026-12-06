import { Prisma } from '../../generated/prisma/client.js';
import { IdentityError, audit, type Tx } from '../identity/service.js';
import { balanceAmounts, historyCursor, parseHistoryCursor, slicePage } from './validation.js';
export const missing=()=>new IdentityError(404,'NOT_FOUND','Resource not found');
export const walletSelect={id:true,currency:true,createdAt:true} as const;
export const beneficiarySelect={id:true,walletId:true,label:true} as const;
export const profileSelect={id:true,email:true,name:true,createdAt:true} as const;
export async function ownedWallet(tx:Tx,customerId:string,walletId:string) {
  const w=await tx.wallet.findFirst({where:{id:walletId,customerId},select:walletSelect});
  if(!w) throw missing(); return w;
}
export async function createWallet(tx:Tx,actor:string,customerId:string,currency:'INR') {
  // Unique customer/currency prevents races across multiple sessions. A duplicate rolls back both writes.
  const w=await tx.wallet.create({data:{customerId,currency},select:walletSelect});
  await tx.ledgerAccount.create({data:{walletId:w.id,currency,kind:'WALLET_LIABILITY'}});
  await audit(tx,actor,'WALLET_CREATED',w.id); return w;
}
export async function walletBalance(tx:Tx,customerId:string,walletId:string) {
  // A single SQL statement sees the same MVCC snapshot for all three sums.
  // SUM(bigint) returns numeric; cast to text before using BigInt (never floating-point).
  const rows=await tx.$queryRaw<{id:string;currency:string;accountId:string|null;credits:string;debits:string;reserved:string}[]>`
    SELECT w.id,w.currency::text,a.id AS "accountId",
      COALESCE(e.credits,0)::text AS credits, COALESCE(e.debits,0)::text AS debits,
      COALESCE(h.reserved,0)::text AS reserved
    FROM "Wallet" w
    LEFT JOIN "LedgerAccount" a ON a."walletId"=w.id AND a.kind='WALLET_LIABILITY'
    LEFT JOIN LATERAL (
      SELECT SUM(le."amountMinor") FILTER (WHERE le.side='CREDIT') AS credits,
             SUM(le."amountMinor") FILTER (WHERE le.side='DEBIT') AS debits
      FROM "LedgerEntry" le JOIN "LedgerTransaction" t ON t.id=le."transactionId"
      WHERE le."accountId"=a.id AND t.state='POSTED'
    ) e ON true
    LEFT JOIN LATERAL (
      SELECT SUM("amountMinor") AS reserved FROM "Hold" WHERE "walletId"=w.id AND state='ACTIVE'
    ) h ON true
    WHERE w.id=${walletId}::uuid AND w."customerId"=${customerId}::uuid`;
  const r=rows[0]; if(!r) throw missing();
  if(!r.accountId) throw new IdentityError(409,'WALLET_ACCOUNT_MISSING','Wallet requires operator repair');
  return {walletId:r.id,currency:r.currency,...balanceAmounts(r.credits,r.debits,r.reserved)};
}
type HistoryRow={transactionId:string;reference:string;createdAt:Date;currency:string;reversalOfId:string|null;debitMinor:string;creditMinor:string};
export async function walletHistory(tx:Tx,customerId:string,walletId:string,limit:number,rawCursor?:string,from?:Date,to?:Date) {
  await ownedWallet(tx,customerId,walletId);
  const a=await tx.ledgerAccount.findUnique({where:{walletId},select:{id:true}});
  if(!a) throw new IdentityError(409,'WALLET_ACCOUNT_MISSING','Wallet requires operator repair');
  const c=parseHistoryCursor(rawCursor,walletId);
  const rows=await tx.$queryRaw<HistoryRow[]>(Prisma.sql`
    SELECT t.id AS "transactionId",t.reference,t."createdAt",t.currency::text,t."reversalOfId",
      COALESCE(SUM(le."amountMinor") FILTER (WHERE le.side='DEBIT'),0)::text AS "debitMinor",
      COALESCE(SUM(le."amountMinor") FILTER (WHERE le.side='CREDIT'),0)::text AS "creditMinor"
    FROM "LedgerEntry" le JOIN "LedgerTransaction" t ON t.id=le."transactionId"
    JOIN "LedgerAccount" a ON a.id=le."accountId" JOIN "Wallet" w ON w.id=a."walletId"
    WHERE le."accountId"=${a.id}::uuid AND w.id=${walletId}::uuid AND w."customerId"=${customerId}::uuid AND t.state='POSTED'
      ${from?Prisma.sql`AND t."createdAt">=${from}`:Prisma.empty}
      ${to?Prisma.sql`AND t."createdAt"<${to}`:Prisma.empty}
      ${c?Prisma.sql`AND (t."createdAt",t.id)<(${c.createdAt},${c.id}::uuid)`:Prisma.empty}
    GROUP BY t.id ORDER BY t."createdAt" DESC,t.id DESC LIMIT ${limit+1}`);
  const mapped=rows.map(r=>({...r,netMinor:(BigInt(r.creditMinor)-BigInt(r.debitMinor)).toString()}));
  return slicePage(mapped,limit,r=>historyCursor(walletId,r.createdAt,r.transactionId));
}
