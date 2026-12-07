# PostgreSQL backup and recovery drill

This is a local procedure, not proof of completed backups or an encrypted production backup system. PostgreSQL is authoritative for balances, holds, sessions and audit. Redis AOF is separate and not a financial source of truth. Proposed demo targets: RPO 24 hours, RTO 60 minutes; measure actual results before accepting either target.

## Create a backup

Use the existing local PostgreSQL container. First inspect `docker ps` and confirm database `fincore_db` and user `fincore_user`. The Phase 12 runner assumes container `fincore-postgres`; if your Compose container is named differently, substitute the actual verified name below. Stop API write traffic for a controlled recovery checkpoint and record current commit and UTC time. A normal pg_dump is a consistent database snapshot, not a coordinated snapshot of other services.

```powershell
cd "$HOME\FinCore"
$container = 'fincore-postgres'
$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
$dir = Join-Path $HOME "FinCore-backups\$stamp"
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$dump = Join-Path $dir 'fincore.dump'
docker exec $container pg_dump -U fincore_user -d fincore_db -Fc -f /tmp/fincore-backup.dump
if ($LASTEXITCODE -ne 0) { throw 'Dump failed' }
docker exec $container pg_restore --list /tmp/fincore-backup.dump
if ($LASTEXITCODE -ne 0) { throw 'Archive inspection failed' }
docker cp "${container}:/tmp/fincore-backup.dump" $dump
if ($LASTEXITCODE -ne 0) { throw 'Copy failed' }
Get-FileHash $dump -Algorithm SHA256 | Select-Object Algorithm,Hash | ConvertTo-Json | Set-Content (Join-Path $dir 'sha256.json')
git rev-parse HEAD | Set-Content (Join-Path $dir 'commit.txt')
docker exec $container rm /tmp/fincore-backup.dump
```

The archive contains authentication hashes and financial records, even if synthetic. Store it outside Git in access-controlled encrypted storage; a custom-format dump is NOT encrypted by itself. Use the host's approved encryption and separate backup location; record encryption and recovery-key custody privately. Do not upload the dump or recovery key as evidence. A checksum only verifies accidental changes, not authenticity against a hostile actor.

## Restore to a new scratch database only

Keep the original database untouched. Use the saved directory and matching PostgreSQL major version. Verify checksum before restore. The commands create a uniquely named scratch database; no `--clean` or `DROP DATABASE` is used. Use trusted local backups only.

```powershell
$expected = (Get-Content (Join-Path $dir 'sha256.json') -Raw | ConvertFrom-Json).Hash
if ((Get-FileHash $dump -Algorithm SHA256).Hash -ne $expected) { throw 'Backup checksum mismatch' }
$scratch = 'fincore_restore_' + [guid]::NewGuid().ToString('N').Substring(0,12)
docker exec $container createdb -U fincore_user $scratch
if ($LASTEXITCODE -ne 0) { throw 'Scratch DB creation failed' }
docker cp $dump "${container}:/tmp/$scratch.dump"
if ($LASTEXITCODE -ne 0) { throw 'Copy failed' }
docker exec $container pg_restore -U fincore_user -d $scratch --no-owner --no-privileges --exit-on-error --single-transaction "/tmp/$scratch.dump"
if ($LASTEXITCODE -ne 0) { throw 'Restore failed; preserve scratch for review' }
docker exec $container psql -U fincore_user -d $scratch -v ON_ERROR_STOP=1 -c '\dt'
docker exec $container psql -U fincore_user -d $scratch -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;'
$integritySql = Get-Content .\docs\runbooks\verify-ledger.sql -Raw
$integritySql | docker exec -i $container psql -U fincore_user -d $scratch -v ON_ERROR_STOP=1
if ($LASTEXITCODE -ne 0) { throw 'Integrity query failed' }
docker exec $container rm "/tmp/$scratch.dump"
```

Expect six finished migrations, zero unbalanced/non-posted transactions and no negative available balances for the supported online workflows. Compare row counts and balances against the recorded checkpoint. The SQL report is read-only; nonzero findings require review, even if psql exits zero. Do not point the normal application or isolated test runner at the scratch database. Record elapsed time, checks and discrepancies. Scratch cleanup is a separate approved action after evidence review.

## Real recovery decision (not an automated procedure)

Stop writes, preserve the current database and logs, assess data loss window and validate a separate restored copy. Compare provider events and pending payments received after the backup. Review migration compatibility, grants, keys and session revocation before any switch. Obtain operator/reviewer approval and plan a rollback. Change only the intended connection configuration, verify readiness and run balance/reconciliation checks before reopening access. Do not blindly restore stale records over current payments. Record actual RPO/RTO and corrective actions.
