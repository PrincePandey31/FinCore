# Assessment 03 — Double-entry ledger database
PostgreSQL owns authoritative postings. Amounts are signed-64-bit positive integer minor units (INR paise in demo); side determines sign. Debit increases clearing assets; credit increases wallet liabilities. Wallet balance is credits minus debits on posted entries, not a cached mutable balance. Drafts exist only inside a transaction; posting checks count, distinct accounts and exact sum using numeric aggregation. Parent row locking serializes insertion and posting; deferred trigger rejects committed drafts. Application helper uses Serializable isolation; callers must handle serialization failures; no automatic retry or idempotent replay response yet. Exact account-net reversals are separate balanced postings, one per original. Database owner can bypass protections via DDL; runtime least privilege is a later requirement. Holds, settlements, beneficiaries and idempotency are schema foundations only; available-balance rules, transitions, authorization and public APIs are later phases. Tests append synthetic records; run only in a disposable test database, never production. No real funds.

```mermaid
erDiagram
 CUSTOMER ||--o{ WALLET : owns
 CUSTOMER ||--o{ BENEFICIARY : saves
 WALLET ||--o{ BENEFICIARY : targets
 WALLET ||--o| LEDGER_ACCOUNT : has
 LEDGER_ACCOUNT ||--o{ LEDGER_ENTRY : receives
 LEDGER_TRANSACTION ||--o{ LEDGER_ENTRY : contains
 LEDGER_TRANSACTION ||--o| SETTLEMENT : reconciles
 WALLET ||--o{ HOLD : reserves
```

Evidence: migration status, seed output, ledger test report, SQL balance query, Git review. Tests not executed by author; capture actual results locally.
