# Phase 8 – Financial risk analytics

FinCore is a synthetic wallet and ledger simulation. This phase adds an operator-triggered, post-transfer monitoring workflow. It does not block, reverse or approve payments, and a risk flag is not a finding of fraud.

## Data and risk features

Only posted INR transfer records with the Phase 6 transfer reference prefix are considered. The backend verifies the candidate's two balanced wallet liability entries. It derives the prior outgoing transfer counts over ten minutes, 24 hours and 30 days, the last 100 outgoing amounts from the 30-day window, and whether the destination was previously seen in that window. The current transfer and subsequent records are excluded by the deterministic `(createdAt, id)` ordering. The timestamp is the ledger creation time, not a guaranteed commit-order timestamp. Funding and non-transfer ledger records are excluded. There is no customer-facing endpoint for submitting the history used in an assessment.

The Python scorer uses integer minor units and a median-based amount anomaly rule. The sample needs five prior transfers before the anomaly check is available. This is a transparent heuristic, not a trained fraud classifier or probability estimate. Policy constants are in `app/risk.py`. The v1 scoring contract is validated by the TypeScript client; changing points or classification bands requires a coordinated policy update, including the SQL constraints as appropriate.

## Persistence and security

`RiskAssessment` records a single versioned result per ledger transaction, including its feature snapshot and explanation codes. `RiskAlert` is created for HIGH or CRITICAL results. Unique indexes prevent duplicate assessments and alerts. The application commits the assessment, alert and existing `AuditEvent` writes together. SQL checks enforce the score range, level correspondence and JSON shape; triggers reject updates, deletes and truncation of these risk records and alerts on lower-level assessments. These controls do not constrain a database administrator who can disable triggers.

Only operations analysts and platform administrators can assess transfers or read alerts. The existing JWT/session mechanism and rate limiter are reused. The Python service is local-only; the Express bridge uses a fixed URL, a three-second request timeout, a 16 KiB response limit and validates the response contract. Authentication credentials are not forwarded. The financial ledger and transfer service are unchanged.

## Verification and evidence

Run the Python suite, Node risk-client suite and isolated `fincore_risk_test` integration suite. Capture the migration status, risk response with explanation codes, operations alert list, unauthorized response, repeated assessment result and tests. Redact passwords, tokens and any private credentials. Record actual test results instead of reporting targets as passing. The original ledger and transfer regression tests should continue to pass.

## Scope and limitations

Scans must be initiated by an authorized operator. There is no automatic scheduler, real-time blocking or manual alert resolution in this phase. Failed assessments can be retried. A persistent malformed record may require operator attention to allow a small scan to progress. Each assessment captures a snapshot and is immutable; later policy versions or late-arriving transactions do not rewrite it. No personal attributes or real bank data are used. Historical query work grows with the number of entries in the wallet's history; only the scoring sample and response are bounded. Production use would require independent review, policy calibration, monitoring, privacy controls and service-to-service authentication.
