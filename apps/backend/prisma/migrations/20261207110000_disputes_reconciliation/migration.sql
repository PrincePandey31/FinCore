CREATE TYPE "DisputeState" AS ENUM ('OPEN','REFUNDED','REJECTED');
CREATE TABLE "Dispute" (
 id UUID PRIMARY KEY,
 "paymentId" UUID NOT NULL REFERENCES "Payment"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "amountMinor" BIGINT NOT NULL CHECK ("amountMinor">0),
 reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 5 AND 500),
 state "DisputeState" NOT NULL DEFAULT 'OPEN',
 resolution TEXT CHECK (resolution IS NULL OR char_length(btrim(resolution)) BETWEEN 5 AND 500),
 "reviewedBy" UUID,
 "refundTransactionId" UUID REFERENCES "LedgerTransaction"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "resolvedAt" TIMESTAMP(3),
 CONSTRAINT dispute_state CHECK (
 (state='OPEN' AND resolution IS NULL AND "reviewedBy" IS NULL AND "resolvedAt" IS NULL AND "refundTransactionId" IS NULL) OR
 (state='REJECTED' AND resolution IS NOT NULL AND "reviewedBy" IS NOT NULL AND "resolvedAt" IS NOT NULL AND "refundTransactionId" IS NULL) OR
 (state='REFUNDED' AND resolution IS NOT NULL AND "reviewedBy" IS NOT NULL AND "resolvedAt" IS NOT NULL AND "refundTransactionId" IS NOT NULL))
);
CREATE UNIQUE INDEX "Dispute_paymentId_key" ON "Dispute"("paymentId");
CREATE UNIQUE INDEX "Dispute_refundTransactionId_key" ON "Dispute"("refundTransactionId");
CREATE INDEX "Dispute_state_id_idx" ON "Dispute"(state,id);
CREATE FUNCTION fincore_dispute_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disputes cannot be deleted'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'OPEN' THEN RAISE EXCEPTION 'Dispute must start open'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "Payment" WHERE id=NEW."paymentId" AND state='SETTLED' AND "amountMinor"=NEW."amountMinor") THEN RAISE EXCEPTION 'Dispute requires a settled payment'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.state<>'OPEN' OR NEW.state NOT IN ('REFUNDED','REJECTED') OR
 (to_jsonb(OLD)-ARRAY['state','resolution','reviewedBy','resolvedAt','refundTransactionId']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['state','resolution','reviewedBy','resolvedAt','refundTransactionId']) THEN RAISE EXCEPTION 'Invalid dispute transition'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER dispute_guard BEFORE INSERT OR UPDATE OR DELETE ON "Dispute" FOR EACH ROW EXECUTE FUNCTION fincore_dispute_guard();
CREATE FUNCTION fincore_dispute_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "Dispute"%ROWTYPE; p "Payment"%ROWTYPE;
BEGIN
 SELECT * INTO STRICT d FROM "Dispute" WHERE id=NEW.id;
 SELECT * INTO STRICT p FROM "Payment" WHERE id=d."paymentId";
 IF d.state='REFUNDED' AND NOT EXISTS (SELECT 1 FROM "LedgerTransaction" t WHERE t.id=d."refundTransactionId" AND t.state='POSTED' AND t."reversalOfId"=p."transactionId" AND t.currency=p.currency) THEN RAISE EXCEPTION 'Refund requires exact posted reversal'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER dispute_consistency AFTER INSERT OR UPDATE ON "Dispute" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fincore_dispute_check();
CREATE TRIGGER dispute_no_truncate BEFORE TRUNCATE ON "Dispute" FOR EACH STATEMENT EXECUTE FUNCTION fincore_no_change();
