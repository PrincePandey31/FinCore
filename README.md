# FinCore — Phase 1

Educational simulated digital wallet and ledger platform. No real financial data or payments. Phase 1 establishes the monorepo only.

## Prerequisites
Node.js 22 LTS, npm, Python 3.11 or 3.12 recommended, Git, VS Code. PowerShell commands below. Docker is introduced in Phase 2.

## Setup
```powershell
cd "$HOME\FinCore"
npm install
Copy-Item apps/backend/.env.example apps/backend/.env
Copy-Item apps/frontend/.env.example apps/frontend/.env.local
cd services/financial-analytics
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

## Run (three terminals)
From repository root: `npm run dev:api` and separately `npm run dev:web`.
In a third terminal, from services/financial-analytics: `.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000 --reload`.
Open http://localhost:3000, http://localhost:5000/health, http://localhost:8000/docs.

## Verify
From root: `npm test` and `npm run build`. From services/financial-analytics: `.\.venv\Scripts\python.exe -m pytest`.
Check API connectivity in browser, stop backend and click Retry to verify failure state, restart and retry. Capture actual results in docs/evidence. Commit generated package-lock.json. No frontend automated tests yet.

## Limits
No financial operations, database, Redis, authentication, external integrations, CI or deployment yet. Readiness is process-only. Dependencies use version ranges; resolve and review lockfiles before further development. Phase 1 is not a completed mandatory assessment.
