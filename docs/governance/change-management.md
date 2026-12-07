# Git and change governance

Use feature branches from the most recent integrated or completed phase. Protect main when available: require reviewed pull requests, passing CI once implemented, no force pushes and restricted merges. Current local branch settings and remote protection have not been verified.

## Change process

1. Open a scoped issue/branch describing business behavior, threat and acceptance test. Review existing ledger and API constraints.
2. Implement with meaningful commits (`feat:`, `fix:`, `test:`, `docs:`). Financial changes require independent review of accounting, locks, idempotency and rollback. Include positive, negative and concurrent tests as relevant.
3. New migrations are additive and reviewed with backup/restore plan. Never alter already-applied SQL. Validate fresh and upgraded test databases.
4. Run full Phase 12 verification and record actual logs. Review dependency and secret exposure; stage explicit files only. No `.env`, private dumps or access tokens in commits.
5. Merge only after tests and review; tag reviewed releases. Keep release notes and previous artifact identifiers. A solo learner can document self-review, but must not invent an independent approval.

## Hotfix example (procedure, not completed evidence)

From the actual deployed/released commit, create `hotfix/<short-description>`. Reproduce safely, add failing regression, make minimal fix, run full gates, obtain review and deploy using rollback plan. Merge or cherry-pick the fix into the active development branch to avoid recurrence. Do not roll back schema with destructive commands; prefer compatible forward correction. Record incident and release linkage.

## Review template

- Change purpose and issue:
- Financial invariants affected / money writer lock order:
- Authorization and data exposure:
- Migration compatibility and backup:
- Tests and evidence:
- Rollback plan:
- Known limits and reviewer decision:
