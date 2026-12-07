# Phase 16 capstone runbook

## Install and rebuild

Use Phase 15 checkout with port 8081, local script fixes and Tailscale host allowlist already applied. Installer patches the wallet router, existing wallet integration suite, CI regression runner and README, adds new files, backs up replaced files outside Git. No migration or secret changes. Review `git diff` before building. If installer finds divergent anchors it stops before writes; reconcile manually. Stop remote sharing during rebuild.

```powershell
cd "$HOME\FinCore"
$c=@('compose','--env-file','deploy/phase14/.env','-f','deploy/phase14/compose.yml')
docker @c build --pull api migrate analytics
# Only continue if build succeeds.
docker @c up -d --no-build
docker @c restart gateway
docker @c ps -a
```

The current Dockerfile security changes are preserved. Confirm migrate exits 0 and other services become healthy. If migrate image no longer contains npm, ensure its command invokes the Prisma CLI directly; check the actual Dockerfile and compose configuration. Do not remove runtime dependencies required by Prisma. If CI still flags images, investigate each finding and rebuild; do not disable the security gate.

## Tests and incident drill

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase16\verify.ps1 -RemoteUrl 'https://laptop-gkpsj33c.tail744475.ts.net/'
```

Run `tailscale serve --bg http://127.0.0.1:8081` first for remote smoke. A smoke run registers new synthetic customers and creates empty wallets; records remain intentionally, no demo funds are created. The read-only SQL checks only aggregate results and uses the existing container database. Browser UI, unauthorized device rejection and CI are separate manual gates.

Full regression and incident suites use the separate native-development stack, not the container demo DB. Start original PostgreSQL/Redis and FastAPI according to local setup. Test DB guard must identify `fincore_*_test`; do not change it to the demo database. Full runner requires local Python virtualenv and backend dependencies.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase16\verify.ps1 -Full
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase16\incident-drill.ps1 -IncludeRisk
```

Evidence folders: `$HOME\FinCore-final-evidence`, `$HOME\FinCore-incident-evidence`, `$HOME\FinCore-test-reports`, `$HOME\FinCore-monitoring`. Inspect before sharing. Do not copy secrets, session tokens, private customer records or raw backups into Git. Incident worksheet needs actual root cause, timestamps, corrective action and regression evidence. The latency drill uses a disposable loopback mock and then samples live readiness, not disruption of live financial writes.

## Statement export

Authenticate as an owning customer using the original auth endpoints in Postman. Import `docs/api/Phase16-statement.postman_collection.json` and set `baseUrl`, `walletId`, `accessToken` as local variables. GET `/api/v1/wallets/{id}/statement?limit=20` returns a JSON attachment with posted rows and exact paise totals for that page. Optional `from`, `to` (UTC ISO milliseconds; half-open range), `cursor` and `limit` (1–100). Use `page.nextCursor` to request the next page. The file is JSON, not CSV. Do not sum overlapping pages or treat pagination as a single frozen snapshot. The existing transaction-history UI remains intact; no new download button. Never publish access tokens.

## Notification sandbox

Create two new synthetic `.invalid` customers and wallets; use trusted local admin tooling for synthetic funding and finance account, then settle or fail a simulated payment from an eligible customer. Run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase16\notifications.ps1
```

The script reads the latest 100 terminal payments (only `.invalid` customer email addresses) from the container DB, generates local email/SMS previews and deduplicates by payment/state/channel using exclusive file creation. Run again to observe zero new files if the same set is returned. Output: `$HOME\FinCore-notification-sandbox`. No real SMTP, SMS, provider API, delivery confirmation, automatic worker or durable transactional outbox. An interrupted write may require reviewing a corrupt preview; no money is affected. Only the trusted operator runs this script. Actual external sandbox integration remains a gap.

The Python `reconciliation_preview.py` is an independent bounded Decimal comparator, not an endpoint or replacement for the authoritative Node reconciliation. Run its pytest suite in the local Python environment. It compares synthetic decimal strings and state/reference differences.

## Backup / restore / monitoring

Run Phase 15 backup, store the passphrase separately and select the correct `.dump.age` file with matching checksum. A successful `restore-drill.ps1` must report a scratch database and ledger checks; an incorrect passphrase is a failed drill, not evidence. Do not overwrite live DB. Save encrypted copies off-device. Run monitor and capture actual sample counts and timing. Verify `tailscale serve status`; test an authorized device and a device not on the authorized network (no login, no app access). The URL is private; obtain reviewer acceptance and arrange authorized network access using least privilege. Do not share account credentials or invite untrusted devices.

## Release gate

Check latest GitHub Actions regression/container jobs; review Trivy findings, publish only scanned images under approved policy. Protect main and require review/checks where available; use a PR, not an unreviewed direct merge. Document migration review, release tag, rollback (previous tested image, no destructive migration rollback) and reviewer approvals. Signed images, separate environments and external sandbox providers are not supplied by this patch. Mark each as outstanding until demonstrated. No fabricated evidence.
