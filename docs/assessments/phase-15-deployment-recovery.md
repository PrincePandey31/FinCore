# Phase 15 — Secure deployment and recovery assessment

## Objective

Demonstrate FinCore through an authenticated HTTPS endpoint, preserve private database networking, create an encrypted backup and verify a non-destructive recovery. This satisfies the controlled-demo portion of the deployment objective; an independently hosted, always-on cloud server is not implemented.

## Evidence checklist

| Evidence filename | Actual result to collect |
|---|---|
| `phase-15-private-network.png` | `scripts/phase15/verify.ps1` output |
| `phase-15-https.png` | HTTPS URL in browser, authenticated customer dashboard |
| `phase-15-access-denied.png` | Unlisted email cannot access app; redact email |
| `phase-15-api-gate.png` | Fresh browser cannot read `/api/v1` before email verification |
| `phase-15-frontend-tests.png` | Native frontend test totals and exit status |
| `phase-15-backup.png` | Encrypted archive and checksum, no passphrase |
| `phase-15-restore.png` | Scratch restore counts, invariant result and elapsed time |
| `phase-15-monitor.png` | Timestamped local readiness samples |
| `phase-15-ci.png` | Actual Phase 14 CI checks; record failures honestly |

Store redacted deployment evidence under `docs/evidence/deployment` and recovery evidence under `docs/evidence/recovery`. Keep raw archives, logs, credentials, tokens, email addresses and provider PINs outside the repository. Never show the configuration file in screenshots. Record the review date, commit SHA, actual measured results and limitations in the assessment record.

## Acceptance criteria

1. Gateway remains bound only to 127.0.0.1:8081 and every other container port is private.
2. Unauthorized browsers cannot access either HTML or API; an authorized reviewer can complete email PIN authentication and FinCore's simulated MFA.
3. Existing frontend tests and new tunnel-session tests pass; frontend rebuild is successful.
4. The encrypted backup has a matching checksum, and the scratch restore completes with all SQL checks passing without changing live records.
5. Monitoring logs record real readiness outcomes, including failures. Stop the tunnel when the review ends.

## Results to fill after execution

| Check | Result |
|---|---|
| Local verification | Pending |
| Protected remote access | Pending |
| Backup/restore | Pending |
| Readiness monitoring | Pending |
| Actual CI/security status | Pending |

The package was created using archived Phase 14 sources. Native frontend tests passed in the creation environment. Windows PowerShell, Docker and the real tunnel were not run there. This is an educational simulation; no claims of banking compliance, production readiness, guaranteed uptime, or completed assessment review are made.
