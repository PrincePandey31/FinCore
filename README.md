# FinCore

Digital wallet, double-entry ledger and payment processing platform built for the Orion LMS technical hands-on assessment. FinCore is an educational simulation; no real money, bank credentials, card data or actual payment provider is used.

## Features

- Customer registration, synthetic MFA, INR wallets, beneficiaries and posted transaction history.
- Atomic transfers, reservation holds, signed simulated payment callbacks, refund/reversal and reconciliation.
- Staff roles for operations and finance, post-transaction heuristic risk alerts, immutable audit records.
- Decimal financial calculators and statement totals, bounded JSON statement download, local email/SMS notification previews.
- Docker Compose, isolated integration tests, CI security gates and encrypted PostgreSQL recovery drills.

## Architecture

![Private deployment architecture](docs/architecture/phase16-system.png)

Next.js / React and TypeScript provide the UI; Express / Prisma / PostgreSQL own all financial writes. Redis supports readiness and persistence infrastructure; FastAPI handles calculations and risk scoring. The ledger uses integer paise (BigInt); Python calculation rules use Decimal. See [database ER diagrams](docs/architecture/database.md), [financial lifecycle](docs/architecture/financial-lifecycle.md) and [Phase 16 ER figure](docs/architecture/phase16-ledger.png).

## Prerequisites and local setup

Windows PowerShell, Git, Node 26, npm, Python 3.12, Docker Desktop/Compose v2, age for backup, Tailscale for private HTTPS. Use existing package lockfiles. Complete the [local setup runbook](docs/runbooks/local-setup.md) for `.env` values, migration generation, synthetic funding and staff accounts. Do not regenerate established database credentials. Never commit secrets or reset a live database.

```powershell
cd "$HOME\FinCore"
npm ci
# Start separate development database/cache, not the Phase 14 volumes.
docker compose --env-file deploy/.env -f deploy/compose.yml up -d --wait
npm run db:generate -w @fincore/backend
npm run db:migrate -w @fincore/backend
npm run db:status -w @fincore/backend
```

For native development, use `npm run dev:api` (5000), `npm run dev:web` (3000) and run `python -m uvicorn app.main:app --host 127.0.0.1 --port 8000` from `services/financial-analytics` in its configured virtual environment. Create synthetic `@example.invalid` customers and use only the trusted funding CLI, not manual balance edits. See the local setup runbook for seed and staff provisioning. Container data is separate from native development data.

## Containerized demo (port 8081)

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\init-container.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\container.ps1 -Action Build
powershell -ExecutionPolicy Bypass -File .\scripts\container.ps1 -Action Up
powershell -ExecutionPolicy Bypass -File .\scripts\phase15\verify.ps1
```

Existing installations should preserve `.env` and volumes. Gateway: `http://localhost:8081`; API: `/api/v1`; health: `/health`, `/ready`. Internal Nginx port remains 8080. Verify exact hostname allowlist before remote sharing. For Phase 16 rebuild API and migrate images; see [capstone runbook](docs/runbooks/phase16-capstone.md).

## Private HTTPS demonstration

Current configured candidate URL: `https://laptop-gkpsj33c.tail744475.ts.net/`. This is a private tailnet endpoint, not a public cloud server; reviewer authorization and end-to-end retesting are required. Use `tailscale serve --bg http://127.0.0.1:8081` and `tailscale serve status`. Keep the laptop, Tailscale, Docker and internet running. Do not enable Funnel or an unprotected public tunnel. Stop with `tailscale serve --https=443 off`.

## Verification and recovery

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\phase16\verify.ps1 -RemoteUrl 'https://laptop-gkpsj33c.tail744475.ts.net/'
# With native dev dependencies, DB/cache and Python running:
powershell -ExecutionPolicy Bypass -File .\scripts\phase16\verify.ps1 -Full
powershell -ExecutionPolicy Bypass -File .\scripts\phase16\incident-drill.ps1 -IncludeRisk
powershell -ExecutionPolicy Bypass -File .\scripts\phase15\backup.ps1
# Run restore-drill.ps1 -BackupFile <actual encrypted archive> and retain result.
powershell -ExecutionPolicy Bypass -File .\scripts\phase15\monitor.ps1 -Samples 5 -IntervalSeconds 10
```

Reports remain outside the repository. Existing evidence: prior local registration/MFA/wallet smoke passed, local private stack verification passed, regression CI job passed in one reported run; the image scan in that run failed (43 high/critical findings). Tailscale Serve startup was confirmed, but hostname correction and remote registration have not been evidenced. An earlier encrypted recovery attempt failed on passphrase; record the successful retry when available. Latest CI, recovery, full regression and browser test results must be captured, not assumed.

## Documentation

- [Assessment map and remaining gaps](docs/assessments/phase-16-capstone.md)
- [API reference](docs/api/README.md), [OpenAPI](docs/api/openapi.json), [Postman](docs/api/FinCore.postman_collection.json), [statement addendum](docs/api/phase16-statement.openapi.json), [statement Postman](docs/api/Phase16-statement.postman_collection.json)
- [Permissions](docs/security/permissions.md), [threat model](docs/security/threat-model.md), [change management](docs/governance/change-management.md), [release policy](docs/governance/release-policy.md)
- [Capstone runbook](docs/runbooks/phase16-capstone.md), [incident worksheet](docs/incidents/phase16-drill.md), [recovery](docs/runbooks/phase15-deployment-recovery.md)
- [Evidence index](docs/evidence/README.md)

## Limitations

Simulated MFA, settlement and local notification previews are not real provider integrations. The statement is a bounded page with exact totals, not a regulatory statement or a point-in-time full-history export. Risk scoring is staff-triggered decision support, not proof of fraud. No separate always-on staging/production infrastructure, independent public uptime, signed image attestation or external email/SMS sandbox delivery is claimed. No production or compliance certification is claimed. CI image security failures must be fixed, not suppressed.

Repository: https://github.com/PrincePandey31/FinCore
