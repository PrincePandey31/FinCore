# Phase 05 — Wallet and Customer Management

## Objective
Implement customer-owned financial REST APIs without modifying immutable accounting records. Reuse Phase 4 authentication and Phase 3 schema. All data is synthetic.

## Design and constraints
- Name-only customer profile edit; email, role and identity linkage cannot be mass-assigned.
- One INR wallet per customer, with a liability account created in the same transaction; append audit event. No balance column or funding endpoint.
- Posted wallet credits less debits = ledger balance. Active holds = reserved; available = ledger less reserved. Exact integer minor-unit strings; single statement snapshot.
- Transaction history grouped by transaction, stable date/UUID keyset pagination, optional UTC range. Wallet and beneficiary lists use UUID keysets. Max page size 100.
- Beneficiary address book: add exact recipient wallet UUID, list/read, rename and remove. Customer ownership enforced in every query. No target personal information exposed. Duplicate target rejected by schema. Audit events are immutable.
- Bearer token validation and active session recheck using Phase 4, role CUSTOMER only, write rate limits, validation and parameterized SQL. No financial movement, hold management or insufficient-funds enforcement in this phase.
- Existing Phase 4 wallet detail route is preserved; separate balance and history endpoints fail closed when wallet lacks a ledger account.

## Evidence checklist (capture actual output after execution)
1. Phase 4 prerequisite source and test status.
2. Prisma migration status (three existing migrations).
3. Profile GET/PATCH with synthetic user and no secrets.
4. Wallet creation and account relation in Prisma Studio.
5. Ledger balance / active hold test and history pagination.
6. Beneficiary CRUD and cross-customer denial.
7. Audit log records, 5 unit and 12 integration tests, earlier tests, build and npm audit.
8. Git commit and PR. Redact passwords, OTPs, bearer/refresh tokens and DB credentials.

## Limits
Simulated MFA is not production authentication. No transfer endpoint, funds creation, account deletion, staff customer lookup or KYC. Isolated tests use synthetic posted entries and holds; these are not real balances. Runtime verification on the local Windows project is required. Phase 6 must enforce available funds and consume transaction confirmation in the same posting transaction.
