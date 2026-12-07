# Assessment evidence index

Save actual redacted screenshots or short notes here. Keep raw logs, secrets, tokens and database dumps outside the repository. The following paths are suggested; empty directories and templates do not count as evidence.

| Folder | Suggested evidence |
|---|---|
| frontend/ | Dashboard, mobile, pending/settled/failed, refund |
| api/ | Redacted request/response, status and request ID, Postman demo |
| database/ | Six migrations, balanced ledger verification, holds and reversal |
| security/ | Role denial, token replay, invalid signature, audit review |
| testing/ | Quick/full summary, concurrency and rollback, successful build/audit |
| governance/ | PR review, branch protection, release/hotfix evidence |
| deployment/ | HTTPS, CI run, private networking, health and monitoring (future) |
| recovery/ | Backup checksum, scratch restore result, measured RPO/RTO |
| incidents/ | Actual drill timeline and proof of recovery |

For each item record date, commit, environment, check and result in [index.csv](index.csv). Use PASS / FAIL / BLOCKED / NOT RUN. Do not include screenshots showing credentials, MFA codes or bearer headers. Review CSV/logs for personal details. Avoid putting full dump contents in Git.
