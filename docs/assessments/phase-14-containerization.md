# Phase 14 — Containerization and secure CI/CD

## Goal

Run the existing six-migration FinCore simulation behind one local gateway without starting individual application terminals. Preserve the original development stack and financial records. CI must test, build, scan and optionally publish the exact verified application images.

## Architecture

```mermaid
flowchart TD
  B[Browser on this computer] -->|127.0.0.1:8080| G[Nginx gateway]
  G -->|web network| F[Next.js standalone]
  G -->|web network /api/v1| A[Express API]
  A -->|data network| P[(PostgreSQL 17)]
  A -->|data network| R[(Redis 7)]
  A -->|analytics network| Y[FastAPI]
  M[One-shot Prisma migration] -->|data network| P
  P --> V[(Postgres named volume)]
  R --> W[(Redis named volume)]
```

`web`, `data` and `analytics` are internal networks. Only the gateway joins the edge network and publishes a loopback host port. The migration service must exit 0 before the API starts. The API readiness probe checks PostgreSQL and Redis; the authenticated smoke test checks the analytics call separately.

## Implementation choices

- Node 26 matches the previously reported development runtime; Python 3.12 is the container runtime. The actual platform images and dependency lock compatibility must be tested. The root npm lockfile is reused; no `npm audit fix --force` is performed.
- The API runs compiled JS with `NODE_ENV=development` because the existing synthetic MFA system explicitly forbids production. `FINCORE_CONTAINER_SIMULATION=true` plus explicit MFA opt-in is required for internal binding. The production prohibition remains unchanged. The Next.js runtime uses production mode independently.
- The Next.js Docker build uses a dedicated standalone config and a same-origin API setting. Local Next.js configuration and `.env.local` are not copied into the image. Static and public assets are copied to the monorepo standalone server path.
- API, frontend, analytics, migration and gateway use non-root execution, dropped capabilities and no-new-privileges. The official PostgreSQL and Redis images use their normal entrypoints; no claim is made that their initialization runs as non-root.
- Random credentials are generated once in an ignored `.env`, never baked into images. Docker administrators can inspect container environment variables. These are not a substitute for a managed secrets system. Volumes are persistent, not automatically encrypted.
- Separate `fincore-sandbox` volumes avoid touching the original `fincore-infra`/development data. The container database is initially empty except migrations and synthetic smoke records. There is no automatic import or seed. Trusted demo funding is still one-time per qualifying synthetic wallet and staff provisioning remains a local administrative operation.
- Base images use version tags, not content digests, and Python requirements retain the existing version ranges. Pin reviewed image digests and lock Python dependencies before a reproducible release. CI scans the pulled/built images, not every possible future tag resolution.

## Pipeline

1. On push and pull requests: use a fresh Linux runner with disposable PostgreSQL and Redis services, run the Phase 12 unit, live and isolated integration suites, build both workspaces and gate high/critical npm findings.
2. Build the four application images and start the seven-service sandbox. Smoke-test readiness, HTML, synthetic identity/MFA, wallets, analytics, authorization and logout. Check internal networks, port bindings, migration success, non-root runtime users and data volumes.
3. Trivy scans repository secrets before generating CI secrets, and scans all seven application/infrastructure images for high and critical vulnerabilities. No ignore-unfixed bypass is configured. Direct workflow actions are pinned to verified release commit SHAs. Dependabot proposes updates; review transitive action dependencies and scanner releases separately.
4. Only a manual run on `main` with `publish=true` exports the four scanned application images, then a separate job with package-write permission loads and publishes those exact images to GHCR using the commit SHA tag. It does not publish infrastructure images or deploy a server. No long-lived registry token is required. Repository package settings and permission may need configuration.
5. CI deletes only its disposable sandbox volumes. Local `Down` preserves volumes. Never copy CI's `down -v` command into a local recovery procedure.

A failing test, build, or scan blocks the subsequent jobs. GHCR tags can be overwritten by a privileged publisher; record image digests for release evidence. Set required status checks and branch protection on GitHub if supported. Automated image signing, SBOM attestation, TLS, remote access control, actual deployment and rollback orchestration are not included here.

## Evidence checklist

Record actual results, using `docs/evidence/deployment` and `docs/evidence/testing`. Do not include `.env`, Docker inspect environment output, tokens or raw account credentials.

| Evidence | Actual result |
|---|---|
| Docker Compose validated and built | Pending local run |
| Six migrations applied, migration exited 0 | Pending local run |
| All six long-lived services healthy | Pending local run |
| Only gateway publishes loopback port 8080 | Pending local run |
| Synthetic smoke and browser flows | Pending local run |
| Persistence after down/up | Pending local run |
| GitHub Actions regression and scans | Pending CI run |
| Manual GHCR publish and image digests | Optional, pending release |

Use `scripts/container.ps1 -Action Verify` for automated local evidence. For functional evidence, register two synthetic customers, create wallets, fund one, settle and refund a payment, and run reconciliation. This covers functionality beyond the smoke test. Perform a backup/restore drill before any data migration or deployment. See the Phase 13 recovery and incident runbooks; for this stack obtain the database container ID with `docker compose ... ps -q postgres` rather than assuming `fincore-postgres`.

## Sources for container implementation

- [Next.js standalone output and monorepo tracing](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)
- [Trivy action usage](https://github.com/aquasecurity/trivy-action/tree/ed142fd0673e97e23eac54620cfb913e5ce36c25)
- The archived Phase 1–13 source packages, in particular Phase 4 identity configuration, Phase 7/8 analytics clients, Phase 10 API client and Phase 12 integration guard.

The package was statically checked and eight new native tests plus 28 existing frontend tests were executed against the reconstructed source. Docker, Windows PowerShell, and the user's final installed dependency tree were unavailable. Treat the build, installer, scans, and CI publishing as unverified until actual execution succeeds.
