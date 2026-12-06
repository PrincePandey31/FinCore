CREATE TYPE "PaymentState" AS ENUM ('PENDING','SETTLED','FAILED');
CREATE TABLE "Payment" (
  id UUID PRIMARY KEY,
  "intentId" UUID NOT NULL,
  "sourceWalletId" UUID NOT NULL REFERENCES "Wallet"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "destinationWalletId" UUID NOT NULL REFERENCES "Wallet"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "holdId" UUID NOT NULL REFERENCES "Hold"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  currency CHAR(3) NOT NULL,
  "amountMinor" BIGINT NOT NULL,
  state "PaymentState" NOT NULL DEFAULT 'PENDING',
  "transactionId" UUID REFERENCES "LedgerTransaction"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT payment_amount CHECK ("amountMinor">0 AND currency='INR' AND "sourceWalletId"<>"destinationWalletId"),
  CONSTRAINT payment_state CHECK ((state='PENDING' AND "transactionId" IS NULL AND "completedAt" IS NULL) OR (state='FAILED' AND "transactionId" IS NULL AND "completedAt" IS NOT NULL) OR (state='SETTLED' AND "transactionId" IS NOT NULL AND "completedAt" IS NOT NULL))
);
CREATE UNIQUE INDEX "Payment_holdId_key" ON "Payment"("holdId");
CREATE UNIQUE INDEX "Payment_transactionId_key" ON "Payment"("transactionId");
CREATE UNIQUE INDEX "Payment_sourceWalletId_intentId_key" ON "Payment"("sourceWalletId","intentId");
CREATE INDEX "Payment_state_id_idx" ON "Payment"(state,id);
CREATE TABLE "PaymentEvent" (
  id UUID PRIMARY KEY,
  "paymentId" UUID NOT NULL REFERENCES "Payment"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  outcome "PaymentState" NOT NULL CHECK(outcome IN ('SETTLED','FAILED')),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "PaymentEvent_paymentId_idx" ON "PaymentEvent"("paymentId");
CREATE FUNCTION fincore_payment_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.state<>'PENDING' THEN RAISE EXCEPTION 'Payment must start pending'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Payment cannot be deleted'; END IF;
  IF OLD.state<>'PENDING' OR NEW.state NOT IN ('SETTLED','FAILED') OR
     (to_jsonb(OLD)-ARRAY['state','transactionId','completedAt']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['state','transactionId','completedAt']) THEN
    RAISE EXCEPTION 'Invalid payment transition';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_transition BEFORE INSERT OR UPDATE OR DELETE ON "Payment" FOR EACH ROW EXECUTE FUNCTION fincore_payment_transition();
CREATE FUNCTION fincore_check_payment(pid UUID) RETURNS void LANGUAGE plpgsql AS $$
DECLARE p "Payment"%ROWTYPE; h "Hold"%ROWTYPE;
BEGIN
  SELECT * INTO STRICT p FROM "Payment" WHERE id=pid;
  SELECT * INTO STRICT h FROM "Hold" WHERE id=p."holdId";
  IF h."walletId"<>p."sourceWalletId" OR h."amountMinor"<>p."amountMinor" OR
     (p.state='PENDING' AND h.state<>'ACTIVE') OR (p.state='FAILED' AND h.state<>'RELEASED') OR (p.state='SETTLED' AND h.state<>'CAPTURED') THEN
    RAISE EXCEPTION 'Payment and hold mismatch';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM "Wallet" WHERE id=p."sourceWalletId" AND currency=p.currency) OR NOT EXISTS(SELECT 1 FROM "Wallet" WHERE id=p."destinationWalletId" AND currency=p.currency) THEN RAISE EXCEPTION 'Payment currency mismatch'; END IF;
  IF p.state<>'PENDING' AND NOT EXISTS(SELECT 1 FROM "PaymentEvent" WHERE "paymentId"=p.id AND outcome=p.state) THEN RAISE EXCEPTION 'Payment requires provider event'; END IF;
  IF p.state='SETTLED' THEN
    IF NOT EXISTS(SELECT 1 FROM "LedgerTransaction" t JOIN "Settlement" s ON s."transactionId"=t.id WHERE t.id=p."transactionId" AND t.state='POSTED' AND t.currency=p.currency AND s.state='SETTLED' AND s."providerReference"='sim:'||p.id::text) THEN RAISE EXCEPTION 'Missing settlement'; END IF;
    IF (SELECT count(*) FROM "LedgerEntry" WHERE "transactionId"=p."transactionId")<>2 OR
       NOT EXISTS(SELECT 1 FROM "LedgerEntry" e JOIN "LedgerAccount" a ON a.id=e."accountId" WHERE e."transactionId"=p."transactionId" AND e.side='DEBIT' AND e."amountMinor"=p."amountMinor" AND a."walletId"=p."sourceWalletId" AND a.kind='WALLET_LIABILITY') OR
       NOT EXISTS(SELECT 1 FROM "LedgerEntry" e JOIN "LedgerAccount" a ON a.id=e."accountId" WHERE e."transactionId"=p."transactionId" AND e.side='CREDIT' AND e."amountMinor"=p."amountMinor" AND a."walletId"=p."destinationWalletId" AND a.kind='WALLET_LIABILITY') THEN RAISE EXCEPTION 'Incorrect settlement entries'; END IF;
  END IF;
END $$;
CREATE FUNCTION fincore_payment_check_trigger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM fincore_check_payment(NEW.id); RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER payment_consistency AFTER INSERT OR UPDATE ON "Payment" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fincore_payment_check_trigger();
CREATE FUNCTION fincore_payment_hold_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p "Payment"%ROWTYPE;
BEGIN
  SELECT * INTO p FROM "Payment" WHERE "holdId"=OLD.id;
  IF FOUND THEN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Payment hold cannot be deleted'; END IF;
    IF OLD.state<>'ACTIVE' OR NEW.state NOT IN ('CAPTURED','RELEASED') OR (to_jsonb(OLD)-'state') IS DISTINCT FROM (to_jsonb(NEW)-'state') THEN RAISE EXCEPTION 'Invalid payment hold transition'; END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_hold_guard BEFORE UPDATE OR DELETE ON "Hold" FOR EACH ROW EXECUTE FUNCTION fincore_payment_hold_guard();
CREATE FUNCTION fincore_payment_hold_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pid UUID;
BEGIN SELECT id INTO pid FROM "Payment" WHERE "holdId"=NEW.id; IF FOUND THEN PERFORM fincore_check_payment(pid); END IF; RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER payment_hold_check AFTER UPDATE ON "Hold" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fincore_payment_hold_check();
CREATE FUNCTION fincore_payment_event_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM "Payment" WHERE id=NEW."paymentId" AND state=NEW.outcome) THEN RAISE EXCEPTION 'Event outcome mismatch'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payment_event_check AFTER INSERT ON "PaymentEvent" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fincore_payment_event_check();
CREATE FUNCTION fincore_payment_settlement_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM "Payment" WHERE "transactionId"=OLD."transactionId") THEN RAISE EXCEPTION 'Payment settlement immutable'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_settlement_guard BEFORE UPDATE OR DELETE ON "Settlement" FOR EACH ROW EXECUTE FUNCTION fincore_payment_settlement_guard();
CREATE TRIGGER payment_event_immutable BEFORE UPDATE OR DELETE ON "PaymentEvent" FOR EACH ROW EXECUTE FUNCTION fincore_no_change();
CREATE TRIGGER payment_no_truncate BEFORE TRUNCATE ON "Payment" FOR EACH STATEMENT EXECUTE FUNCTION fincore_no_change();
CREATE TRIGGER payment_event_no_truncate BEFORE TRUNCATE ON "PaymentEvent" FOR EACH STATEMENT EXECUTE FUNCTION fincore_no_change();
CREATE TRIGGER payment_hold_no_truncate BEFORE TRUNCATE ON "Hold" FOR EACH STATEMENT EXECUTE FUNCTION fincore_no_change();
CREATE TRIGGER payment_settlement_no_truncate BEFORE TRUNCATE ON "Settlement" FOR EACH STATEMENT EXECUTE FUNCTION fincore_no_change();
