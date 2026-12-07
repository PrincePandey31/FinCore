BEGIN TRANSACTION READ ONLY;
SELECT t.id, t.state, count(e.id) AS entries,
       coalesce(sum(e."amountMinor") FILTER (WHERE e.side='DEBIT'),0) AS debits,
       coalesce(sum(e."amountMinor") FILTER (WHERE e.side='CREDIT'),0) AS credits
FROM "LedgerTransaction" t LEFT JOIN "LedgerEntry" e ON e."transactionId"=t.id
GROUP BY t.id,t.state
HAVING t.state <> 'POSTED' OR count(e.id)<2 OR
       coalesce(sum(e."amountMinor") FILTER (WHERE e.side='DEBIT'),0) <>
       coalesce(sum(e."amountMinor") FILTER (WHERE e.side='CREDIT'),0);
WITH posted AS (
 SELECT a."walletId", sum(CASE WHEN e.side='CREDIT' THEN e."amountMinor"::numeric ELSE -e."amountMinor"::numeric END) AS balance
 FROM "LedgerAccount" a JOIN "LedgerEntry" e ON e."accountId"=a.id
 JOIN "LedgerTransaction" t ON t.id=e."transactionId" AND t.state='POSTED'
 WHERE a.kind='WALLET_LIABILITY' GROUP BY a."walletId"
), reserved AS (
 SELECT "walletId",sum("amountMinor") AS amount FROM "Hold" WHERE state='ACTIVE' GROUP BY "walletId"
)
SELECT w.id,coalesce(p.balance,0) AS posted,coalesce(r.amount,0) AS reserved,
       coalesce(p.balance,0)-coalesce(r.amount,0) AS available
FROM "Wallet" w LEFT JOIN posted p ON p."walletId"=w.id LEFT JOIN reserved r ON r."walletId"=w.id
WHERE coalesce(p.balance,0)-coalesce(r.amount,0)<0;
SELECT p.id,p.state,h.state AS hold_state
FROM "Payment" p JOIN "Hold" h ON h.id=p."holdId"
WHERE h."walletId"<>p."sourceWalletId" OR h."amountMinor"<>p."amountMinor" OR
 (p.state='PENDING' AND h.state<>'ACTIVE') OR (p.state='SETTLED' AND h.state<>'CAPTURED') OR
 (p.state='FAILED' AND h.state<>'RELEASED');
COMMIT;
