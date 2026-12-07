# Phase 15 runbook — Secure demo and recovery

## Deployment boundary

```mermaid
flowchart TD
    B[Authorized reviewer browser] -->|HTTPS and email PIN| C[Cloudflare protected Quick Tunnel]
    C -->|Outbound tunnel| F[cloudflared on Windows]
    F -->|Loopback HTTP 8081| G[Nginx gateway 8080]
    G --> N[Next.js]
    G --> A[Express API]
    A --> P[(Private PostgreSQL)]
    A --> R[(Private Redis)]
    A --> Y[Private FastAPI]
    P --> D[Encrypted backup outside Git]
    D --> S[(Scratch recovery database)]
```

The tunnel is temporary, not independent cloud compute. The three internal Docker networks, gateway loopback binding and simulation-only mode are verified by `scripts/phase15/verify.ps1`. No firewall inbound rule or router port forwarding is required. Do not expose any database, Redis, analytics, frontend or API container directly. Do not set `NODE_ENV=production` on the simulated-auth backend or disable its production-mode guard.

## Secure configuration

Phase 14 generates `deploy/phase14/.env` with independent random PostgreSQL, Redis and authentication secrets. Keep it untracked and restrict access to the Windows account running Docker. Verify `git check-ignore deploy/phase14/.env` and ensure `git ls-files -- deploy/phase14/.env` returns nothing. Do not print the file, full Compose config or full Docker inspect output. Those may contain secrets. Do not rerun the credential initializer to rotate credentials of an existing database. Rotation requires a coordinated database password change, Redis restart and session invalidation; stop the tunnel before such work. All visitors must use synthetic account information; email PIN addresses are used only at the access gate.

## Backup

From the repository root with Docker running and `age` installed:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase15\backup.ps1
```

The script generates a consistent custom-format PostgreSQL dump in the sandbox container, checks its archive list, copies it outside Git and encrypts it using an interactive age passphrase. Choose a strong unique passphrase and store it securely, separate from the archive. The `.dump.age` and `.sha256` files are retained in `$HOME\FinCore-secure-backups`. Copy both to an access-controlled separate device. A checksum catches accidental corruption; age authenticated encryption also detects tampering. A backup on the same disk alone is not disaster recovery.

A temporary plaintext dump exists during backup and recovery; use an encrypted Windows drive and restricted backup folder, do not run this on a shared machine, and inspect cleanup if interrupted. File deletion is not guaranteed secure erasure on an SSD. The backup is database-only; Redis is not the authoritative ledger. It does not include container images or secrets. Preserve the exact Git commit, lockfiles and a separately encrypted copy of the Phase 14 environment for disaster recovery:

```powershell
$secretBackup = Join-Path "$HOME\FinCore-secure-backups" ('phase14-config-'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'.age')
age -p -o $secretBackup .\deploy\phase14\.env
if ($LASTEXITCODE -ne 0) { throw 'Configuration encryption failed' }
```

Do not commit or share either archive. Keep recovery passphrases separate. On actual replacement infrastructure, rebuild from the recorded commit and restore into an isolated database first; validate credentials, migration history and ledger integrity before any controlled cutover. Revoke old sessions and rotate credentials before sharing again. Never restore blindly over a live database.

## Restore drill (non-destructive)

```powershell
$backup = Get-ChildItem "$HOME\FinCore-secure-backups" -Filter '*.dump.age' -File |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$backup) { throw 'Create an encrypted backup first' }
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase15\restore-drill.ps1 -BackupFile $backup.FullName
```

The drill checks the encrypted archive hash, decrypts temporarily, restores into a unique `fincore_recovery_<random>` database in the sandbox PostgreSQL container and runs strict read-only SQL assertions. A failed assertion exits nonzero. The assertions cover six successful migrations, balanced posted transactions, no negative available balances and consistent payment holds. Counts of restored customers, wallets, transactions, payments and disputes are printed. The successful scratch database is removed by default; `-KeepScratch` retains it for review. A failed restore leaves the scratch database for investigation. Do not drop any live or development database. This is a logical restore drill on the same PostgreSQL instance, not a host-loss exercise; use a separate host for full disaster recovery.

Record the actual backup timestamp, archive checksum, measured restore duration, restored counts and pass/fail. Demonstration targets: backup before each session and after meaningful synthetic changes; RPO is at most the age of the last usable backup, and RTO depends on measured recovery time. These are goals, not guarantees.

## Monitoring

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase15\monitor.ps1 -Samples 20 -IntervalSeconds 30
```

The script records UTC timestamps, readiness outcomes and combined health/readiness request latency to `$HOME\FinCore-monitoring`. Any failed sample causes a nonzero final exit. It monitors the local origin, not public availability or the email authentication provider. For remote availability, verify the protected URL from an authorized browser before the demo and after interruptions. The protected Quick Tunnel is interactive; do not weaken its access control for automated checks. A healthy local API does not prove public access is working. No automatic alerting service is installed.

If monitoring fails, stop the tunnel if financial integrity or access controls are in doubt. Check `scripts/container.ps1 -Action Status`, inspect targeted service logs locally, and test `/ready`. Do not post private logs. Restore only if necessary; prefer resolving service/configuration failures without touching the ledger.

## Controlled shutdown

Stop cloudflared with Ctrl+C. Verify the URL is no longer usable. If stopping the application, run `scripts/container.ps1 -Action Down` without `-v`; never remove persistent volumes as routine cleanup.
