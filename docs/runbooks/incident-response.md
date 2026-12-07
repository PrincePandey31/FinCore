# Incident response

Run exercises only against synthetic local data or isolated test databases. Do not inject corrupt financial rows into the development ledger. Use [incident template](../incidents/template.md) to record a real exercise. A suspected incorrect balance, duplicate posting or compromised secret is a stop-write event; an analytics outage alone is not evidence of corrupted funds.

## First response

Record UTC time, affected component, request ID and known payment/transaction IDs privately. Preserve logs and current DB checkpoint. Disable write access by stopping the API or restricting ingress; do not reset the database or edit posted entries. Identify the operator and reviewer. If a secret is exposed, isolate the environment, rotate the affected secret through a reviewed plan, revoke affected sessions and reconcile pending signed events; changing AUTH_SECRET affects both tokens and provider signatures.

## Playbooks

| Incident | Investigate | Recover / prove |
|---|---|---|
| Duplicate payment callback | PaymentEvent ID, payment state, transaction and settlement uniqueness; distinguish fresh replay from expired signature | Replay same outcome in isolated test; confirm one posting/hold capture. Conflicting outcome rejected. Do not create a second debit |
| Provider mismatch | Run internal reconciliation and compare independently supplied statement; compare amount, state, reference | Escalate to finance, preserve both records; no automatic balance edits. Re-run report after a reviewed fix |
| Unbalanced ledger attempt | Inspect SQL error and migration trigger, run ledger/integrity tests | Expect rollback and unchanged balances; test original valid intent again only after verifying state |
| Dependency outage / latency | `/health`, `/ready`, Python health, container status, request IDs; check response times | Restart only failed dependency, recheck readiness, retry identical intent if needed; validate no duplicates |
| Suspicious activity | Operations risk assessment/alert and associated transactions | Review synthetic history and explain reasons; score is not proof. No automatic block or accusation. Preserve audit and document decision |
| Failed settlement | Payment state, ACTIVE/RELEASED hold and absence of posting | Use authorized signed FAILED outcome, verify funds released; retry via a new confirmed intent only after terminal failure |
| Refund blocked | Recipient available balance and active holds | Keep request OPEN; do not override available funds or reverse by direct SQL. Reassess after legitimate synthetic funds are available |

## Controlled local outage drill

Stop only Redis with `docker compose --env-file deploy/.env -f deploy/compose.yml stop redis`, observe `/health` and `/ready`, then `docker compose --env-file deploy/.env -f deploy/compose.yml up -d --wait redis`. Verify readiness returns 200 and capture elapsed recovery. Run this with no active transactions. PostgreSQL outage drill is analogous but requires a backup and stopped writes first. This is not a load benchmark.

## Closure

Record root cause and scope, change commit, regression test, before/after results, reconciliation and any outstanding risks. Restore service only after reviewer checks ledger invariants and relevant dependency health. Remove secrets, auth headers and full personal data from shared evidence. No fictional incident timeline should be presented as a completed exercise.
