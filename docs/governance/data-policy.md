# Data and evidence governance

Only invented names, `@example.invalid` addresses, synthetic wallet IDs and test payment events belong in this project. Do not collect identity documents, bank details or real payment credentials. Store password hashes and session credentials according to the implementation; never commit plaintext secrets or MFA codes. Frontend public configuration is not a place for private keys.

| Data | Handling | Proposed retention (not automated) |
|---|---|---|
| Posted ledger, reversals, audit | Append-only; restrict direct SQL and exports | Duration of assessment; archive after review |
| Synthetic customer, payment, dispute | Restrict by ownership and role | Duration of demo; dispose of entire isolated environment when approved |
| Tokens, MFA codes and secret keys | Private session or secret storage; redact from evidence | Only required validity period; revoke/rotate on exposure |
| Test logs and screenshots | Review and redact; keep originals private | 30 days after assessment acceptance, unless needed for issue review |
| Backups | Encrypted access-controlled independent storage | Proposed 7 daily / 4 weekly copies, verify restore and approval |

Retention durations are proposed operational policy, not implemented deletion jobs or legal requirements. Immutable financial records cannot be selectively deleted through application routes. Any environment disposal is an explicit approved action; never delete a live volume to solve a test issue. Record data owner, operator, reviewer and exceptions. The project is not a regulatory compliance certification.
