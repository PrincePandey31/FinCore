# Release and environment policy

| Environment | Current state | Policy |
|---|---|---|
| Local | Implemented | Synthetic accounts, loopback DB/Redis, explicit demo MFA |
| Integration test | Implemented | Dedicated named local test databases, no real data, retained fixtures |
| Staging | Planned | Separate private database, secrets and controlled access; isolated simulation only |
| Production | Not supported | Real-money operation prohibited; current backend rejects production NODE_ENV |

## Release gate

- Clean reviewed source commit, lockfiles and six migration history verified.
- Quick and Full test runner reports with no failed/blocked groups; production build verified, no ignored compiler errors.
- Dependency audit findings triaged, secrets scanning and container image scan evidence when implemented.
- Verify environment configuration, least privilege, private DB/cache/analytics, HTTPS, access restrictions and independent demo credentials.
- Validate startup/health, synthetic customer journey, duplicate callback, refund and reconciliation after deployment.
- Encrypted independent backup, completed restore drill, monitored service and rollback decision recorded.

Phase 13 adds documentation only. Phase 14 application containers/CI and Phase 15 deployment/monitoring are not implemented by this package. A built frontend does not authorize exposing the local demo API. The hard-coded analytics loopback and production MFA guard must be addressed in a reviewed container/deployment design; do not simply disable protections. No automatic approval or release tag is created by the installer.

## Proposed observability

Request IDs and startup events already exist; readiness probes check dependency availability. Structured financial audit rows are not a general metrics platform. Plan counters for error rate, latency, pending payment age, reconciliation findings and alerts; define thresholds from measured baseline. Do not label example metrics as observed. Health and recovery checks must be independently recorded.
