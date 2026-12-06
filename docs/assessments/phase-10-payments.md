# Phase 10 — Payment processing and settlement

Purpose: demonstrate a deferred simulated wallet-to-wallet payment, separate from the immediate transfer option.

- Customer confirms the exact intent with existing password and MFA flow. Initiation creates an ACTIVE hold and PENDING payment atomically; no ledger entries are created yet.
- Provider success captures the hold, posts balanced debit and credit entries, inserts a SETTLED settlement and finalizes the payment in one transaction. Failure releases the hold without posting.
- Same idempotency scope as immediate transfers, distinct request hash. Reusing an intent for a different mode conflicts. Provider events are signed, timestamped and deduplicated by event UUID.
- Finance and platform administrators can simulate terminal provider outcomes. Customers only see their own outgoing payments. A pending payment remains pending until an authorized signed event arrives.
- Financial writers lock wallet rows in ascending UUID order. PostgreSQL checks payment/hold consistency at commit, terminal immutability, settlement entries and event outcome. The application lock protocol remains necessary for preventing overspend.

Evidence: four prior migrations plus new payment migration; customer pending payment and reserved balance; settlement desk success and failure; before/after sender and recipient balances; duplicate and tampered callback tests; audit events; build and commit. Use synthetic accounts only and redact secrets.
