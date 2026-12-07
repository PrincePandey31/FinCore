# Financial incident exercise — evidence worksheet

Run `scripts/phase16/incident-drill.ps1 -IncludeRisk` with the isolated development infrastructure running. The generated `timeline.csv` records actual UTC start/end and exit codes. No live financial failures are injected. Use the tests and read-only inspection to investigate each case.

| Scenario | Trigger / expected control | Evidence to retain |
|---|---|---|
| Concurrent debit | Competing transfers or reservation; wallet locks serialize writes | transfer / integrity suite, balances, no duplicate idempotency result |
| Duplicate webhook | Replay identical event concurrently; one posting | payment / integrity suite, replay flag, entry counts |
| Failed settlement | FAILED outcome releases hold; no debit | payment suite, hold and balance assertions |
| Provider mismatch | Alter independent statement amount; reconcile flags | dispute / integrity suite, mismatch code, no writes |
| Unbalanced ledger | Attempt invalid posting in test transaction | ledger suite, rejected commit and no orphan draft |
| Reversal | Concurrent refund approvals; one exact reversal | dispute suite, original and inverse entries |
| Suspicious pattern | Synthetic velocity/amount features | risk integration suite, alert and role checks |
| Latency | Loopback mock delays response; timeout and successful GET recovery | injected-latency.log plus live baseline monitoring CSV |

## Actual incident record (fill after execution)

- Exercise date / commit: __________
- Environment and isolated DB name: __________
- Observed symptom, request ID and UTC timeline: __________
- Impact and scope: __________
- Root cause (test-induced or actual defect): __________
- Containment and corrective action: __________
- Regression test / commit: __________
- Proof of recovery and balanced ledger: __________
- Remaining risks and preventive actions: __________

Do not describe expected outcomes as observed. If a test fails, preserve the failure, reproduce it and fix the underlying issue before rerun. Do not change ledger rows manually or delete financial history. A full release incident response also requires an accountable reviewer and rollback rehearsal.
