# Assessment mapping

The original FinCore brief has 15 assessments, while the implementation roadmap has 16 phases. These are different numbering systems. The table is a navigation aid, not a score or certification. Source: FinCore learner project brief supplied with the project; implementation mapping reviewed against archived Phase 1–12 packages.

| Assessment | Implementation / evidence to collect | Remaining gap or check |
|---|---|---|
| 01 Financial customer frontend | Phases 9–11, dashboard and mobile/keyboard demo | Verify full browser journey and accessibility |
| 02 Financial REST APIs | Phases 4–11, API contracts and negative tests | Dedicated statement export endpoint absent |
| 03 Double-entry ledger database | Phase 3, six migrations, ER diagram, SQL checks | Verify current schema and test results |
| 04 Financial identity and authorization | Phase 4, session and role tests | MFA explicitly simulated; staff review not dual control |
| 05 Python financial calculations | Phase 7, Decimal, 61 combined Python calculation/risk tests | Statement summary is supplied data, not export; reconciliation engine in Node |
| 06 FastAPI risk analytics | Phase 8, risk alerts and deterministic scores | Staff-driven post-transaction only |
| 07 Transfer consistency engine | Phase 6 and Phase 12, concurrency and idempotency | Record full integration results |
| 08 Payment and notification integrations | Phase 10 signed provider simulation | Email/SMS sandbox delivery not implemented |
| 09 Containerized financial stack | Phase 2 DB/cache only | App containers, workers where needed, non-root and private networking planned Phase 14 |
| 10 Git and change governance | Phase 13 change policy, branch history | Prove protected branches, actual reviews, tags and hotfix exercise |
| 11 Secure financial CI/CD | Phase 12 local runner | CI workflows, scanning, staging approvals and rollback planned Phase 14 |
| 12 Ledger and payment testing | Phase 12 157 quick tests verified, full runner | Capture latest passing full report including build |
| 13 Financial API contracts | Phase 13 Markdown, OpenAPI and Postman | Live contract verification; dedicated statement exports missing |
| 14 Secure deployment and recovery | Phase 13 recovery runbook | HTTPS/private network, encryption, actual restore drill, monitoring and separate environments planned |
| 15 Financial incident simulation | Phase 13 playbooks and incident template | Perform controlled drills and record real timeline/root cause/proof |

Capstone challenge: demonstrate concurrent transfers, duplicate webhooks, failed settlement and reversal with a balanced ledger. A high total does not waive a critical financial-integrity or security issue. The brief asks for source and commit history, test run evidence, architecture and API contracts, live URL when required, Docker and CI evidence, deployment/recovery notes, and demonstration recording. Do not submit fictional results.
