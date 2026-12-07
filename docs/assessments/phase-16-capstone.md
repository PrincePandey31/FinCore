# Final capstone assessment map

The source is the original FinCore learner project brief (Orion LMS, version 1.0) and archived Phase 1–15 source packages. Fifteen mandatory assessments correspond to sixteen implementation phases. This is an evidence checklist, not a score.

| Assessment | Implementation / evidence | Remaining verification or limitation |
|---|---|---|
| 01 Financial customer frontend | Next.js dashboards, wallet, payment and operations screens | Browser, responsive and keyboard demo |
| 02 Financial REST APIs | Typed endpoints; Phase 16 bounded JSON statement export | Wallet integration tests and live contract; no full snapshot export |
| 03 Double-entry ledger database | Six migrations, SQL triggers, ER and read-only checks | Current DB verification |
| 04 Financial identity and authorization | JWT, hashed refresh credentials, simulated MFA, roles, confirmation | End-to-end authorization, not real MFA |
| 05 Python financial calculations | Decimal interest/fees/EMI/summary and independent reconciliation preview | Preview is independent, not live Python reconciliation endpoint |
| 06 FastAPI risk analytics | Deterministic risk score and alerts | Risk integration test and staff demonstration |
| 07 Transfer consistency engine | Atomic postings and stable locks | Isolated concurrency evidence |
| 08 Payment and notification integrations | Signed provider simulation, local synthetic email/SMS preview | External sandbox delivery and worker/outbox missing |
| 09 Containerized financial stack | Phase 14 Compose, non-root app services and internal networks | Current smoke and scans; notification script manual, not container worker |
| 10 Git and change governance | Policies and branch workflow | Actual protected branch, reviewed PR, release tag and hotfix evidence |
| 11 Secure financial CI/CD | Regression, build, scanning and optional publish | Latest scan success, signed images, approvals and rollback exercise |
| 12 Ledger and payment testing | Existing isolated suites plus new tests | Latest full test report and coverage evidence |
| 13 Financial API contracts | Original OpenAPI/Postman plus statement addendum | Live contract verification |
| 14 Secure deployment and recovery | Private Tailscale HTTPS, encrypted backup and scratch restore, monitoring | Remote browser retest, reviewer access, successful restore, separate environments |
| 15 Financial incident simulation | Isolated suite timeline, latency injection, worksheet | Run and record actual incident evidence |

Capstone acceptance requires concurrent transfers, duplicate webhooks, failed settlement, reversal and balanced ledger with no double movement. Do not mark all 15 passed simply because phase 16 files are installed.

## Evidence observed so far

- Phase 12 quick runner: 157 tests passed in user output; later full runner production build failed before corrections.
- Phase 14 local gateway log: registration 201, login 202, MFA 200, wallet 201, analytics 200, staff denial 403, logout 204 and revoked session 401.
- Phase 15 private-stack verification: PASS reported; Cloudflare protected tunnel connected, remote register 401 despite local 400 for empty input. Tailscale Serve started; first HTTP 421 reported; Nginx correction provided, retest unconfirmed.
- GitHub run 47763711718: regression passed, containers failed at API Trivy scan, publish skipped. Report: 23 OS and 20 bundled npm tar findings (42 high, 1 critical); subsequent scan not supplied.
- Age encrypted backup reached decryption prompt; first recovery failed for incorrect passphrase. No successful restore or monitoring evidence supplied.
- Phase 16 helper unit tests executed in package environment: seven Node tests and eight Python tests pass. No Windows/Docker execution or live DB integration evidence for new code.
