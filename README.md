# FinCore

**Digital wallet, ledger and payment processing platform**

FinCore is a full-stack educational financial simulation. It demonstrates how a wallet system can reserve, transfer, settle and reverse funds while preserving an auditable double-entry ledger. All accounts, funds, payment events and identity challenges are synthetic. It does not connect to a bank or process real money.

## What the application does

- Customer dashboard: registration, simulated MFA, INR wallets, balances, beneficiaries, transfers, payment history, calculators and refund requests.
- Operations dashboard: post-transaction risk scoring, alerts and audit history.
- Finance dashboard: simulated settlement, dispute decisions and reconciliation of local records against synthetic provider statements.
- Data integrity: integer paise, immutable posted entries, exact reversals, transactional holds, idempotent requests and consistent wallet locking.
- Testing: isolated integration databases, deterministic randomized tests, concurrency tests and a unified PowerShell runner.

## Architecture

```mermaid
flowchart LR
    Browser[Customer or staff browser] --> Web[Next.js frontend]
    Browser -->|JSON and bearer token| API[Express TypeScript API]
    API -->|Prisma 7 and pg| DB[(PostgreSQL)]
    API -->|Readiness probe| Redis[(Redis)]
    API -->|Local HTTP| Python[FastAPI calculations and risk]
    Simulator[Local signed provider simulator] --> API
```

See [architecture](docs/architecture/system.md), [database ER diagrams](docs/architecture/database.md), [financial lifecycle](docs/architecture/financial-lifecycle.md) and [API reference](docs/api/README.md).

## Technology and layout

| Layer | Implementation |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Backend | Express, TypeScript, npm workspaces |
| Persistence | PostgreSQL, Prisma 7, SQL constraints and triggers |
| Cache infrastructure | Redis with AOF persistence; current API uses a readiness probe |
| Analytics | Python, FastAPI, Decimal, deterministic risk rules |
| Tests | Vitest, Supertest, Node test runner, pytest |
| Local infrastructure | Docker Compose, Windows PowerShell |

```text
apps/backend/                 API, Prisma schema, six migrations, tests
apps/frontend/                Customer and staff UI, frontend tests
services/financial-analytics/ Python calculations and risk service
deploy/                       Local database and Redis Compose files
scripts/                      Unified and isolated test runners
docs/                         Architecture, API, governance and runbooks
```

## Local setup

Use the complete Phase 12 repository, not the Phase 13 documentation archive alone. Install Git, Node.js (use the previously tested version; the project was exercised with Node 26 and Vitest 5), npm, Python, Docker Desktop with Compose v2, and VS Code. Existing dependency lockfiles are the source of truth. Verify `node -v`, `npm -v`, `python --version`, `docker compose version`.

```powershell
cd "$HOME\FinCore"
git status
npm ci
```

Stop running Node servers before `npm ci` on Windows. Existing installations need not reinstall dependencies. Follow [configuration](docs/runbooks/local-setup.md) for first-time secrets, database and Python setup; do not regenerate existing database credentials.

```powershell
docker compose --env-file deploy/.env -f deploy/compose.yml up -d --wait
npm run db:generate -w @fincore/backend
npm run db:migrate -w @fincore/backend
npm run db:status -w @fincore/backend
```

Six migrations are expected. Never use `prisma migrate reset` on the development database. Seed data is optional: use `npm run db:seed -w @fincore/backend` only for the original local demo fixture, or fund a new synthetic wallet with the trusted CLI described in the setup runbook. Seed customers are not automatically login accounts.

Run each service in a separate terminal:

```powershell
# Terminal A, repository root
npm run dev:api
# Terminal B, repository root
npm run dev:web
# Terminal C, repository root initially
cd services/financial-analytics
& .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

| Service | Local address |
|---|---|
| Dashboard | http://localhost:3000 |
| Backend health / readiness | http://127.0.0.1:5000/health and /ready |
| API | http://127.0.0.1:5000/api/v1 |
| Analytics documentation | http://127.0.0.1:8000/docs |
| PostgreSQL / Redis | 127.0.0.1:5433 / 6379 |

Use a new `@example.invalid` account. Sign in with the simulated code, create an INR wallet and fund it locally. Create another synthetic customer to demonstrate transfers. Finance staff are provisioned through the trusted local CLI, not public registration.

## Verification

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-all.ps1 -Mode Quick
# Keep Docker and Python available; stop Next.js dev server before building.
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-all.ps1 -Mode Full -Audit
```

Reports are stored outside the repository in `$HOME\FinCore-test-reports`. The supplied Phase 12 terminal evidence confirms 157 quick tests passed. A later report listed production build as the only failed group. The final build after TypeScript/encoding fixes is not yet evidenced. See [verification](docs/assessments/phase-13-governance.md) and [evidence index](docs/evidence/README.md). Do not treat planned test counts as execution results.

## Security and deployment

The application is local-demo software. Simulated MFA returns a challenge code in the response and the backend deliberately rejects production mode. The Python client currently calls a fixed loopback URL. Local Redis has no authentication. Do not expose these services directly to the internet. A successful `npm run build` is not proof of production security.

Phase 14 will introduce application containers and CI/CD; Phase 15 will address isolated demo deployment, HTTPS, secret management, monitoring and recovery drills. There is no verified deployed URL in this documentation. Read [threat model](docs/security/threat-model.md), [deployment gate](docs/governance/release-policy.md) and [backup/restore](docs/runbooks/backup-recovery.md).

## Documentation index

- [System architecture](docs/architecture/system.md) and [ER diagrams](docs/architecture/database.md)
- [API contracts](docs/api/README.md), [OpenAPI](docs/api/openapi.json) and [Postman collection](docs/api/FinCore.postman_collection.json)
- [Role and permission matrix](docs/security/permissions.md) and [threat model](docs/security/threat-model.md)
- [Local setup](docs/runbooks/local-setup.md), [incident response](docs/runbooks/incident-response.md), [backup and recovery](docs/runbooks/backup-recovery.md)
- [Change governance](docs/governance/change-management.md), [release policy](docs/governance/release-policy.md), [data governance](docs/governance/data-policy.md)
- [Assessment mapping](docs/assessments/assessment-map.md), [Phase 13](docs/assessments/phase-13-governance.md) and [evidence](docs/evidence/README.md)

Repository: https://github.com/PrincePandey31/FinCore (user-maintained; remote state not independently checked).
