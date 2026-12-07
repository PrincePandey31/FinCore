# Local setup and troubleshooting

## Existing installation

Use the Phase 12 branch, Docker Desktop and existing `.env` files. Do not replace secrets to solve port conflicts. Check `git status` and `npm ls prisma @prisma/client vitest` in the root. The supplied packages use Prisma 7 config `apps/backend/prisma7.config.ts`.

## First-time local configuration

Create `deploy/.env` from the example with `POSTGRES_DB=fincore_db`, `POSTGRES_USER=fincore_user`, a unique generated password, `POSTGRES_PORT=5433` and `REDIS_PORT=6379`. Generate secrets locally; these values must never be committed. For a newly initialized database only, generate a password with `[guid]::NewGuid().ToString('N')`. For existing volumes, use the original password.

Set `apps/backend/.env` using the following shape (replace placeholders locally):

```dotenv
PORT=5000
FRONTEND_ORIGIN=http://localhost:3000
DATABASE_URL=postgresql://fincore_user:<local-password>@127.0.0.1:5433/fincore_db?schema=public
REDIS_URL=redis://127.0.0.1:6379
AUTH_SECRET=<64-hex-characters>
AUTH_SIMULATED_MFA=true
```

Generate the 32-byte auth secret once using `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` in a private terminal. Do not log or share the result. URL-encode reserved password characters. The Phase 12 isolated runner accepts the strict local database URL above (optional `?schema=public` only); extra connection parameters require a reviewed runner change. `apps/frontend/.env.local` contains `NEXT_PUBLIC_API_URL=http://127.0.0.1:5000`. That is public configuration, not a secret. Do not use production NODE_ENV with the simulated backend.

```powershell
cd "$HOME\FinCore"
docker compose --env-file deploy/.env -f deploy/compose.yml up -d --wait
npm run db:generate -w @fincore/backend
npm run db:migrate -w @fincore/backend
npm run db:status -w @fincore/backend
cd services/financial-analytics
python -m venv .venv
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt
& .\.venv\Scripts\python.exe -m pip check
```

Only create the virtual environment if it does not already exist. Start the three services as described in the root README.

## Trusted synthetic funding and staff accounts

Register and create an INR wallet first. Copy its UUID. In a separate shell at repository root:

```powershell
$env:FINCORE_DEMO_WALLET = Read-Host 'Synthetic wallet UUID'
$env:FINCORE_DEMO_FUND = 'YES'
try { npm run demo:fund-wallet -w @fincore/backend }
finally { Remove-Item Env:FINCORE_DEMO_WALLET,Env:FINCORE_DEMO_FUND -ErrorAction SilentlyContinue }
```

The CLI funds a qualifying synthetic wallet once with ₹5,000. It is not a public deposit endpoint. Never run the old seed/generic ledger writers concurrently with online money writes.

Provision a finance or operations account using a new synthetic email and role. At root:

```powershell
$env:IDENTITY_SEED_EMAIL = 'finance@example.invalid'
$env:IDENTITY_SEED_ROLE = 'FINANCE_ADMIN'
$secure = Read-Host 'Synthetic password' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:IDENTITY_SEED_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  npm run identity:provision -w @fincore/backend
} finally {
  Remove-Item Env:IDENTITY_SEED_EMAIL,Env:IDENTITY_SEED_ROLE,Env:IDENTITY_SEED_PASSWORD -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
}
```

Use OPERATIONS_ANALYST for the risk console. Reuse an existing staff account rather than reprovisioning the same email. The temporary environment variable contains plaintext during provisioning; do this only in a trusted local shell.

## Diagnose before restarting

```powershell
curl.exe -i http://127.0.0.1:5000/health
curl.exe -i http://127.0.0.1:5000/ready
curl.exe -i -X OPTIONS http://127.0.0.1:5000/api/v1/auth/register -H 'Origin: http://localhost:3000' -H 'Access-Control-Request-Method: POST' -H 'Access-Control-Request-Headers: content-type'
(Invoke-RestMethod http://127.0.0.1:8000/openapi.json).paths.PSObject.Properties.Name
Get-NetTCPConnection -State Listen -LocalPort 3000,5000,8000,5433,6379 -ErrorAction SilentlyContinue | Select-Object LocalPort,OwningProcess
```

Connection refused means no listener at that address. Check the API terminal first. CORS must match actual frontend origin; if the browser still fails while direct registration succeeds, inspect DevTools Network and Console. Phase 10+ binds browser fetch correctly. Do not publish raw browser request headers. Check Python routes before restarting port 8000. `/ready` excludes Python. Never kill unknown processes blindly.

If a production build fails, run workspace builds separately. Phase 12 fixes: wallet `currency` validator should return literal `"INR"`; frontend TypeScript target ES2022; save JSON without BOM. Test runner must read the native exit code rather than a stale local `$LASTEXITCODE`. Keep the local verified corrections. Do not overwrite them with an older archive.
