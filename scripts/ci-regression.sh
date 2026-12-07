#!/usr/bin/env bash
set -euo pipefail
: "${CI_POSTGRES_CONTAINER:?CI PostgreSQL service ID required}"
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo 'GitHub Actions only'; exit 1; }
export REDIS_URL=redis://127.0.0.1:6379
export AUTH_SIMULATED_MFA=true
export AUTH_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
export DATABASE_URL=postgresql://fincore_user:ci_only_password@127.0.0.1:5433/fincore_integrity_test
npm run db:generate -w @fincore/backend
npm test -w @fincore/backend
node --experimental-strip-types --test apps/backend/tests/container-mode.test.mjs apps/frontend/tests/container-origin.test.mjs
for suite in payment dispute integrity; do npm run "test:$suite" -w @fincore/backend; done
for suite in frontend payments disputes; do npm run "test:$suite" -w @fincore/frontend; done
npm run test:analytics:live -w @fincore/backend
for pair in infra:test:infra ledger:test:ledger identity:test:identity:integration wallet:test:wallet:integration transfer:test:transfer:integration risk:test:risk:integration payment:test:payment:integration dispute:test:dispute:integration integrity:test:integrity:integration; do
  suite=${pair%%:*}; command=${pair#*:}; db="fincore_${suite}_test"
  docker exec "$CI_POSTGRES_CONTAINER" createdb -U fincore_user "$db"
  export DATABASE_URL="postgresql://fincore_user:ci_only_password@127.0.0.1:5433/$db"
  npm run db:migrate -w @fincore/backend
  NODE_ENV=test npm run "$command" -w @fincore/backend
done
node --experimental-strip-types --test apps/backend/tests/statement.unit.test.mjs scripts/phase16/notification.test.mjs scripts/phase16/latency.test.mjs apps/frontend/tests/tunnel-session.test.mjs
npm run build
npm audit --audit-level=high
