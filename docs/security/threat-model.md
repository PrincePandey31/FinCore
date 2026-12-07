# Threat model and residual risks

Scope: local educational simulation through Phase 12. Assets include ledger integrity, available balances, account ownership, credentials, provider events, audit history and backups. Threat actors include anonymous callers, malicious customers, compromised staff/browser sessions and anyone with host or database privileges. Trust boundaries are shown in the [architecture](../architecture/system.md).

| Threat / impact | Implemented control | Remaining risk / next action |
|---|---|---|
| Account takeover | Salted scrypt, short signed access tokens, hashed rotating refresh credentials, DB session checks, fixed-window rate limits | Simulated code returned to client; implement independent MFA and delivery before production use; rate limits behind proxy need trusted client-IP design |
| Cross-customer access | Ownership scoped queries and server roles | Keep negative authorization regression tests; no role-change HTTP API |
| Altered transfer | Password + recent MFA + exact intent hash, one-time confirmation | Browser compromise can impersonate a user; enforce secure client and CSP review |
| Duplicate debit or concurrent overspend | Idempotency uniqueness, stable wallet lock order, atomic writes | All future money writers must honor the locking protocol; operator scripts must not run concurrently |
| Forged or stale webhook | Separate derived key, HMAC timing-safe comparison, ±300s freshness, event uniqueness | Key shares root AUTH_SECRET; independent key rotation and durable provider delivery still needed |
| Invalid or edited financial history | SQL checks/triggers, deferred posting check, exact reversal, immutable audit events | DB owner can bypass triggers; create least-privilege runtime role, external audit export, access monitoring |
| Unbounded resource use | 64 KiB JSON limit, bounded page sizes, analytics timeout and output cap | No production load tests or gateway limits; rate-limit bucket cleanup needs policy |
| Stored/reflected XSS or token theft | React rendering, Helmet on API, tokens held in memory | Memory-only is not XSS-proof; review frontend CSP, dependencies and third-party scripts |
| Unsafe upstream requests | Fixed loopback analytics URL, no redirects or token forwarding | Internal DNS/config validation and service authentication needed for containers |
| Data exposure via DB/Redis/network | Loopback infrastructure, no-store identity responses, synthetic data policy | API listen address is not restricted by current server code; keep firewall private. Redis unauthenticated locally. Require TLS and private network for deployment |
| Missing/incorrect provider records | Internal checks and supplied statement comparison | No external completeness/authenticity assurance, automated repair or persisted run history |
| Data loss or hostile operator | PostgreSQL volume and Redis AOF, documented backup drill | Encrypted independent backups, restore evidence, access review and alerting are not yet implemented |
| Compromised dependencies | Lockfile and optional npm audit | CI secret/image scans, SBOM and patch review remain future work; audit alone does not certify security |

## Identity details

Access JWT lifetime at most five minutes, session seven days, challenge five minutes and five attempts, reauthentication five minutes and confirmation up to two minutes. Refresh replay revokes the session. Password minimum 12 characters and maximum 128 UTF-8 bytes. Keys are server-only. Do not use real passwords or customer details. The code explicitly rejects `NODE_ENV=production` with the current MFA design; this is a safety boundary, not a bug to bypass.

## Risk acceptance

Only the local synthetic educational environment is in scope. No real funds, payment rails, identity documents, public registration service or regulatory compliance claims. Deployment requires a new review and documented residual risk acceptance. Security review checklist: negative authorization tests, signature replay tests, database invariants, dependency scans, backup drill, secrets review and recovery exercise. Track unresolved issues in the repository without including secrets.
