# Phase 12 – Financial Integrity and Security Testing

## Objective

Verify that simulated financial transactions conserve money, respect available balance and preserve an immutable double-entry audit trail across transfers, payments, refunds and reconciliation. Confirm that invalid credentials and provider events do not authorize changes.

## Test architecture

- Native Node tests: exact BigInt reference model and database isolation guards.
- Vitest unit tests: API foundation and validation/security clients.
- Supertest integration: real application routes, Prisma 7 and dedicated local PostgreSQL databases.
- Redis integration: isolated probe keys with expiry.
- Python pytest: existing financial calculation and risk scoring engines.
- Frontend native tests: formatting, auth API client, payment and dispute helpers.
- PowerShell: repeatable checks, logs, duration, status, build and optional vulnerability audit.

## Financial invariants

1. Every posted ledger transaction has equal debit and credit totals; entries are positive integer minor units.
2. Posted wallet balances across a closed group are conserved after opening funding.
3. Available balance equals posted balance less active reservations and never goes negative through supported money writers.
4. A repeated intent or provider event cannot debit twice.
5. Settlement captures a hold; failure releases a hold without a posting.
6. Full refunds reverse the original entries exactly, once, without deleting the original transaction.
7. Failed database transactions restore confirmations, idempotency and audit state alongside ledger state.
8. Reconciliation detects mismatches without moving money.

## Reproducibility

Seeded model runs: 1, 17, 12026, 99991, 4294967295; 500 iterations each. HTTP mixed workload: seed 12026, 24 iterations, three wallets. Concurrency tests: eight competing requests, six identical callbacks, two opposite-direction transfers. All amounts are synthetic paise and use BigInt. Record the printed seed/step if an assertion fails.

## Acceptance evidence (fill with actual local results)

| Check | Target | Actual local result |
| --- | --- | --- |
| New native unit tests | 12 passing | Pending |
| New integrity DB tests | 8 passing | Pending |
| Earlier regression groups | All pass | Pending |
| Migration status | Six applied | Pending |
| Full build | Success | Pending |
| npm audit | Review findings | Pending |
| Browser smoke test | Customer and staff flows work | Pending |

Evidence suggestions: phase-12-unit-tests.png, phase-12-integrity-tests.png, phase-12-concurrency.png, phase-12-rollback.png, phase-12-reconciliation.png, phase-12-summary.png, phase-12-build.png, phase-12-audit.png. Save redacted screenshots in docs/evidence; retain original logs privately under the home directory.

## Scope and limitations

No new production schema, API or frontend changes. The reference model tests are not a substitute for real database tests. Stress cases are small, deterministic functional workloads rather than load capacity measurements. No external penetration testing or production certification was performed. The existing simulated MFA and provider are local educational features. Database fixtures are retained and may accumulate; no destructive cleanup is performed. Any failing group must be investigated before marking Phase 12 complete.
