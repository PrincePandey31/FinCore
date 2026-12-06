# Phase 6 — Financial Transfers and Transaction Consistency

Educational sandbox; no real money, bank accounts or payment rails. This document describes implementation, not verified local results.

## API and security
POST `/api/v1/transfers` with Bearer access token and `Idempotency-Key` equal to the UUID `intentId`. Body: exactly `intentId`, `sourceWalletId`, `destinationWalletId`, `currency` (INR), `amountMinor` (canonical positive decimal integer string within signed bigint), `confirmationId`. Use Phase 4 password/MFA reauthentication and POST `/transfers/confirmations` first, with the five intent fields only. No direct customer ID or account ID is accepted. A customer can debit only their own wallet. Both accounts must be INR wallet liabilities. Repeated completed requests return the original result (200); first commit returns 201. Changed intent under the same key returns 409. An active authenticated customer may retrieve a previous result without new MFA; no new money movement occurs. New transfers require a current confirmation bound to the exact intent and session.

## Transaction protocol
1. Start PostgreSQL READ COMMITTED interactive transaction; lock AuthSession and verify current role/status.
2. Insert idempotency row using ON CONFLICT DO NOTHING on existing unique (scope,key). Scope is customer-specific; compare canonical intent hash. A committed result is returned without posting. No pending record is committed on failure.
3. Acquire both Wallet row locks in lexicographic UUID order in separate statements, then re-read accounts and balances in fresh statements. All concurrent Phase 6 transfer writers use the same protocol.
4. Consume one-time confirmation through Phase 4 helper; compute available balance = posted credits - posted debits - ACTIVE holds using Phase 5 query. Reject insufficient funds.
5. Create DRAFT transaction, insert equal source DEBIT and destination CREDIT entries, transition to POSTED under Phase 3 SQL guards, audit TRANSFER_POSTED, persist idempotency resultRef. Commit once. Exceptions roll back all those writes including confirmation consumption. Request rate-limit counters intentionally persist independently.

## Concurrency and limits
Wallet locks protect concurrent transfers and the included demo funding operator. Existing Phase 3 generic postLedger, seed, direct SQL, and hold writes do not universally implement this lock protocol. Do not run them concurrently against live customer wallets. Future hold, settlement, reversal and adjustment writers MUST lock affected wallets in the same order before their balance checks and writes. The database does not itself enforce nonnegative available balances against arbitrary privileged SQL. Local DB owner is trusted; production requires restricted roles, independent MFA, real security review, lock discipline enforcement and recovery policies. Do not deploy as a real financial system.

READ COMMITTED is deliberate: the fresh query after waiting for row locks sees the prior commit. Do not substitute the old nested `postLedger` transaction; it would break atomicity. Idempotency is permanent per customer and intent UUID; don't delete receipts or reuse UUIDs. On unknown outcome retry exactly the same intent and key. A retry may be rejected if the session is revoked or rate limited. An explicit 503 retry response covers common Prisma transaction conflicts/timeouts. Other unexpected errors use the existing generic error handler. No automatic retry of a changed payload.

## Verification plan
Five unit tests and twelve integration tests. Isolated database: fincore_transfer_test. Test fixtures use unique synthetic users/accounts, no truncation, and trusted fixture-only funding. Verify balanced posting, receipt replay, payload conflict, hold-aware insufficient funds, exact amount, confirmation mismatch, expiry/revocation, authorization, concurrent duplicate execution across sessions, concurrent overspending, opposite direction transfers, injected rollback after posting. Save redacted test logs and build evidence. Existing migrations and tests must remain intact; Phase 6 adds no migration. Record actual pass counts after running locally.
