CREATE TYPE "AccountKind" AS ENUM ('WALLET_LIABILITY', 'CLEARING_ASSET');
CREATE TYPE "PostingState" AS ENUM ('DRAFT', 'POSTED');
CREATE TYPE "EntrySide" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "HoldState" AS ENUM ('ACTIVE', 'RELEASED', 'CAPTURED');
CREATE TYPE "SettlementState" AS ENUM ('PENDING', 'SETTLED', 'FAILED');
CREATE TABLE "Customer" (
  "id" UUID NOT NULL CONSTRAINT "Customer_pkey" PRIMARY KEY,
  "email" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "Customer_email_key" ON "Customer"("email");
CREATE TABLE "Wallet" (
  "id" UUID NOT NULL CONSTRAINT "Wallet_pkey" PRIMARY KEY,
  "customerId" UUID NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "Wallet_customerId_currency_key" ON "Wallet"("customerId", "currency");
CREATE TABLE "Beneficiary" (
  "id" UUID NOT NULL CONSTRAINT "Beneficiary_pkey" PRIMARY KEY,
  "customerId" UUID NOT NULL,
  "walletId" UUID NOT NULL,
  "label" TEXT NOT NULL
);
CREATE UNIQUE INDEX "Beneficiary_customerId_walletId_key" ON "Beneficiary"("customerId", "walletId");
CREATE TABLE "LedgerAccount" (
  "id" UUID NOT NULL CONSTRAINT "LedgerAccount_pkey" PRIMARY KEY,
  "walletId" UUID,
  "currency" CHAR(3) NOT NULL,
  "kind" "AccountKind" NOT NULL
);
CREATE UNIQUE INDEX "LedgerAccount_walletId_key" ON "LedgerAccount"("walletId");
CREATE TABLE "LedgerTransaction" (
  "id" UUID NOT NULL CONSTRAINT "LedgerTransaction_pkey" PRIMARY KEY,
  "reference" TEXT NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "state" "PostingState" NOT NULL DEFAULT 'DRAFT',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reversalOfId" UUID
);
CREATE UNIQUE INDEX "LedgerTransaction_reference_key" ON "LedgerTransaction"("reference");
CREATE UNIQUE INDEX "LedgerTransaction_reversalOfId_key" ON "LedgerTransaction"("reversalOfId");
CREATE TABLE "LedgerEntry" (
  "id" UUID NOT NULL CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY,
  "transactionId" UUID NOT NULL,
  "accountId" UUID NOT NULL,
  "side" "EntrySide" NOT NULL,
  "amountMinor" BIGINT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "LedgerEntry_accountId_createdAt_idx" ON "LedgerEntry"("accountId", "createdAt");
CREATE INDEX "LedgerEntry_transactionId_idx" ON "LedgerEntry"("transactionId");
CREATE TABLE "Hold" (
  "id" UUID NOT NULL CONSTRAINT "Hold_pkey" PRIMARY KEY,
  "walletId" UUID NOT NULL,
  "amountMinor" BIGINT NOT NULL,
  "state" "HoldState" NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "Hold_walletId_state_idx" ON "Hold"("walletId", "state");
CREATE TABLE "Settlement" (
  "id" UUID NOT NULL CONSTRAINT "Settlement_pkey" PRIMARY KEY,
  "transactionId" UUID NOT NULL,
  "providerReference" TEXT NOT NULL,
  "state" "SettlementState" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "Settlement_transactionId_key" ON "Settlement"("transactionId");
CREATE UNIQUE INDEX "Settlement_providerReference_key" ON "Settlement"("providerReference");
CREATE TABLE "AuditEvent" (
  "id" UUID NOT NULL CONSTRAINT "AuditEvent_pkey" PRIMARY KEY,
  "actorRef" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "entityRef" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "IdempotencyRecord" (
  "id" UUID NOT NULL CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY,
  "scope" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "resultRef" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "IdempotencyRecord_scope_key_key" ON "IdempotencyRecord"("scope", "key");
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Beneficiary" ADD CONSTRAINT "Beneficiary_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Beneficiary" ADD CONSTRAINT "Beneficiary_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LedgerAccount" ADD CONSTRAINT "LedgerAccount_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LedgerTransaction" ADD CONSTRAINT "LedgerTransaction_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "LedgerTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "LedgerTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "LedgerAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Hold" ADD CONSTRAINT "Hold_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "LedgerTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LedgerEntry" ADD CONSTRAINT entry_positive CHECK ("amountMinor" > 0);
ALTER TABLE "Hold" ADD CONSTRAINT hold_positive CHECK ("amountMinor" > 0);
ALTER TABLE "Wallet" ADD CONSTRAINT wallet_currency CHECK (currency ~ '^[A-Z]{3}$');
ALTER TABLE "LedgerAccount" ADD CONSTRAINT account_currency CHECK (currency ~ '^[A-Z]{3}$'), ADD CONSTRAINT account_kind_wallet CHECK ((kind = 'WALLET_LIABILITY') = ("walletId" IS NOT NULL));
ALTER TABLE "LedgerTransaction" ADD CONSTRAINT transaction_currency CHECK (currency ~ '^[A-Z]{3}$'), ADD CONSTRAINT reversal_not_self CHECK ("reversalOfId" IS DISTINCT FROM id);
-- Lock the parent before any entry insertion: posting and insertion serialize.
CREATE FUNCTION fincore_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t "LedgerTransaction"%ROWTYPE; a "LedgerAccount"%ROWTYPE;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Ledger entries are immutable'; END IF;
 SELECT * INTO STRICT t FROM "LedgerTransaction" WHERE id=NEW."transactionId" FOR UPDATE;
 SELECT * INTO STRICT a FROM "LedgerAccount" WHERE id=NEW."accountId";
 IF t.state <> 'DRAFT' THEN RAISE EXCEPTION 'Cannot append to posted transaction'; END IF;
 IF t.currency <> a.currency THEN RAISE EXCEPTION 'Currency mismatch'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER entry_guard BEFORE INSERT OR UPDATE OR DELETE ON "LedgerEntry" FOR EACH ROW EXECUTE FUNCTION fincore_entry_guard();
CREATE FUNCTION fincore_transaction_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total numeric; n bigint; distinct_accounts bigint; original_state "PostingState"; original_currency char(3);
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Transactions are immutable'; END IF;
 IF TG_OP='INSERT' THEN
   IF NEW.state <> 'DRAFT' THEN RAISE EXCEPTION 'Must start as draft'; END IF;
   RETURN NEW;
 END IF;
 IF OLD.state <> 'DRAFT' OR NEW.state <> 'POSTED' OR (to_jsonb(OLD)-'state') IS DISTINCT FROM (to_jsonb(NEW)-'state') THEN RAISE EXCEPTION 'Only draft to posted transition allowed'; END IF;
 SELECT count(*), count(DISTINCT "accountId"), coalesce(sum(CASE WHEN side='DEBIT' THEN "amountMinor"::numeric ELSE -"amountMinor"::numeric END),0) INTO n,distinct_accounts,total FROM "LedgerEntry" WHERE "transactionId"=NEW.id;
 IF n<2 OR distinct_accounts<2 OR total<>0 THEN RAISE EXCEPTION 'Unbalanced ledger transaction'; END IF;
 IF NEW."reversalOfId" IS NOT NULL THEN
   SELECT state,currency INTO STRICT original_state,original_currency FROM "LedgerTransaction" WHERE id=NEW."reversalOfId";
   IF original_state <> 'POSTED' OR original_currency <> NEW.currency THEN RAISE EXCEPTION 'Invalid reversal original'; END IF;
   IF EXISTS (SELECT 1 FROM "LedgerEntry" WHERE "transactionId" IN (NEW.id,NEW."reversalOfId") GROUP BY "accountId" HAVING sum(CASE WHEN side='DEBIT' THEN "amountMinor"::numeric ELSE -"amountMinor"::numeric END)<>0) THEN RAISE EXCEPTION 'Reversal must negate original'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER transaction_guard BEFORE INSERT OR UPDATE OR DELETE ON "LedgerTransaction" FOR EACH ROW EXECUTE FUNCTION fincore_transaction_guard();
-- Deferred check prevents committed drafts, including transactions with zero entries.
CREATE FUNCTION fincore_require_posted() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM "LedgerTransaction" WHERE id=NEW.id AND state='POSTED') THEN RAISE EXCEPTION 'Transaction must be posted before commit'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER require_posted AFTER INSERT ON "LedgerTransaction" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fincore_require_posted();
CREATE FUNCTION fincore_no_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable record'; END $$;
CREATE TRIGGER account_immutable BEFORE UPDATE OR DELETE ON "LedgerAccount" FOR EACH ROW EXECUTE FUNCTION fincore_no_change();
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION fincore_no_change();
CREATE FUNCTION fincore_wallet_currency() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' THEN IF NEW.currency IS DISTINCT FROM OLD.currency THEN RAISE EXCEPTION 'Wallet currency immutable'; END IF;
 ELSE IF NEW."walletId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Wallet" WHERE id=NEW."walletId" AND currency=NEW.currency) THEN RAISE EXCEPTION 'Wallet currency mismatch'; END IF; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER wallet_currency_guard BEFORE UPDATE ON "Wallet" FOR EACH ROW EXECUTE FUNCTION fincore_wallet_currency();
CREATE TRIGGER account_currency_guard BEFORE INSERT ON "LedgerAccount" FOR EACH ROW EXECUTE FUNCTION fincore_wallet_currency();
-- Prevent ordinary TRUNCATE from bypassing row-level immutability.
CREATE TRIGGER entry_no_truncate BEFORE TRUNCATE ON "LedgerEntry" FOR EACH STATEMENT EXECUTE FUNCTION fincore_no_change();
CREATE TRIGGER transaction_no_truncate BEFORE TRUNCATE ON "LedgerTransaction" FOR EACH STATEMENT EXECUTE FUNCTION fincore_no_change();
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON "AuditEvent" FOR EACH STATEMENT EXECUTE FUNCTION fincore_no_change();
CREATE TRIGGER account_no_truncate BEFORE TRUNCATE ON "LedgerAccount" FOR EACH STATEMENT EXECUTE FUNCTION fincore_no_change();
