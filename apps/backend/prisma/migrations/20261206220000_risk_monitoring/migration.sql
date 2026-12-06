CREATE TYPE "RiskLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

CREATE TABLE "RiskAssessment" (
    "id" UUID NOT NULL,
    "transactionId" UUID NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "level" "RiskLevel" NOT NULL,
    "features" JSONB NOT NULL,
    "reasons" JSONB NOT NULL,
    "baselineReady" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RiskAssessment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RiskAssessment_score_check" CHECK ("score" BETWEEN 0 AND 100),
    CONSTRAINT "RiskAssessment_level_check" CHECK (
      ("score" < 30 AND "level" = 'LOW') OR
      ("score" BETWEEN 30 AND 59 AND "level" = 'MEDIUM') OR
      ("score" BETWEEN 60 AND 79 AND "level" = 'HIGH') OR
      ("score" >= 80 AND "level" = 'CRITICAL')
    ),
    CONSTRAINT "RiskAssessment_json_check" CHECK (jsonb_typeof("features") = 'object' AND jsonb_typeof("reasons") = 'array'),
    CONSTRAINT "RiskAssessment_policy_check" CHECK (length("policyVersion") BETWEEN 1 AND 64)
);
CREATE UNIQUE INDEX "RiskAssessment_transactionId_key" ON "RiskAssessment"("transactionId");
CREATE INDEX "RiskAssessment_level_createdAt_idx" ON "RiskAssessment"("level", "createdAt");
ALTER TABLE "RiskAssessment" ADD CONSTRAINT "RiskAssessment_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "LedgerTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "RiskAlert" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RiskAlert_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RiskAlert_assessmentId_key" ON "RiskAlert"("assessmentId");
CREATE INDEX "RiskAlert_createdAt_id_idx" ON "RiskAlert"("createdAt", "id");
ALTER TABLE "RiskAlert" ADD CONSTRAINT "RiskAlert_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "RiskAssessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION fincore_risk_alert_level() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM "RiskAssessment" WHERE id = NEW."assessmentId" AND level IN ('HIGH', 'CRITICAL')) THEN
        RAISE EXCEPTION 'Risk alert requires a high or critical assessment' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER risk_alert_level BEFORE INSERT ON "RiskAlert" FOR EACH ROW EXECUTE FUNCTION fincore_risk_alert_level();

CREATE FUNCTION fincore_risk_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Risk evidence is append-only' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER risk_assessment_immutable BEFORE UPDATE OR DELETE ON "RiskAssessment" FOR EACH ROW EXECUTE FUNCTION fincore_risk_append_only();
CREATE TRIGGER risk_alert_immutable BEFORE UPDATE OR DELETE ON "RiskAlert" FOR EACH ROW EXECUTE FUNCTION fincore_risk_append_only();
CREATE TRIGGER risk_assessment_no_truncate BEFORE TRUNCATE ON "RiskAssessment" FOR EACH STATEMENT EXECUTE FUNCTION fincore_risk_append_only();
CREATE TRIGGER risk_alert_no_truncate BEFORE TRUNCATE ON "RiskAlert" FOR EACH STATEMENT EXECUTE FUNCTION fincore_risk_append_only();
