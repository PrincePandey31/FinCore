BEGIN TRANSACTION READ ONLY;
DO $$
BEGIN
  IF current_database() !~ '^fincore_recovery_[0-9a-f]{16}$' THEN
    RAISE EXCEPTION 'Recovery verification requires a generated scratch database';
  END IF;
  IF (SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) <> 6
     OR EXISTS (SELECT 1 FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL) THEN
    RAISE EXCEPTION 'Expected six successfully applied migrations';
  END IF;
  IF EXISTS (
    SELECT t.id FROM "LedgerTransaction" t LEFT JOIN "LedgerEntry" e ON e."transactionId"=t.id
    GROUP BY t.id,t.state HAVING t.state <> 'POSTED' OR count(e.id)<2 OR
      coalesce(sum(e."amountMinor") FILTER (WHERE e.side='DEBIT'),0) <>
      coalesce(sum(e."amountMinor") FILTER (WHERE e.side='CREDIT'),0)
  ) THEN RAISE EXCEPTION 'Unbalanced or incomplete ledger transaction'; END IF;
  IF EXISTS (
    WITH posted AS (
      SELECT a."walletId",sum(CASE WHEN e.side='CREDIT' THEN e."amountMinor"::numeric ELSE -e."amountMinor"::numeric END) AS balance
      FROM "LedgerAccount" a JOIN "LedgerEntry" e ON e."accountId"=a.id
      JOIN "LedgerTransaction" t ON t.id=e."transactionId" AND t.state='POSTED'
      WHERE a.kind='WALLET_LIABILITY' GROUP BY a."walletId"
    ), reserved AS (
      SELECT "walletId",sum("amountMinor") AS amount FROM "Hold" WHERE state='ACTIVE' GROUP BY "walletId"
    ) SELECT 1 FROM "Wallet" w LEFT JOIN posted p ON p."walletId"=w.id LEFT JOIN reserved r ON r."walletId"=w.id
    WHERE coalesce(p.balance,0)-coalesce(r.amount,0)<0
  ) THEN RAISE EXCEPTION 'Negative available wallet balance'; END IF;
  IF EXISTS (
    SELECT 1 FROM "Payment" p LEFT JOIN "Hold" h ON h.id=p."holdId"
    WHERE h.id IS NULL OR h."walletId"<>p."sourceWalletId" OR h."amountMinor"<>p."amountMinor" OR
      (p.state='PENDING' AND h.state<>'ACTIVE') OR (p.state='SETTLED' AND h.state<>'CAPTURED') OR
      (p.state='FAILED' AND h.state<>'RELEASED')
  ) THEN RAISE EXCEPTION 'Payment hold inconsistency'; END IF;
END $$;
SELECT 'Customer' AS entity,count(*) FROM "Customer"
UNION ALL SELECT 'Wallet',count(*) FROM "Wallet"
UNION ALL SELECT 'LedgerTransaction',count(*) FROM "LedgerTransaction"
UNION ALL SELECT 'Payment',count(*) FROM "Payment"
UNION ALL SELECT 'Dispute',count(*) FROM "Dispute";
COMMIT;
