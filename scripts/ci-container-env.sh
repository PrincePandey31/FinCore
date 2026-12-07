#!/usr/bin/env bash
set -euo pipefail
umask 077
node -e "const c=require('crypto'); for(const k of ['FINCORE_DB_PASSWORD','FINCORE_REDIS_PASSWORD','FINCORE_AUTH_SECRET']) console.log(k+'='+c.randomBytes(32).toString('hex'))" > deploy/phase14/.env
