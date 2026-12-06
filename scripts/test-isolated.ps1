param(
 [string]$Root=(Split-Path -Parent $PSScriptRoot),
 [ValidateSet('infra','ledger','identity','wallet','transfer','risk','payment','dispute','integrity')][string]$Suite='integrity'
)
$ErrorActionPreference='Stop'
$Root=(Resolve-Path -LiteralPath $Root).Path
$backend=Join-Path $Root 'apps/backend'
$name='fincore_'+$Suite+'_test'
$commands=@{infra='test:infra';ledger='test:ledger';identity='test:identity:integration';wallet='test:wallet:integration';transfer='test:transfer:integration';risk='test:risk:integration';payment='test:payment:integration';dispute='test:dispute:integration';integrity='test:integrity:integration'}
function Read-EnvValue([string]$Key) {
 $lines=@(Get-Content -LiteralPath (Join-Path $backend '.env') | Where-Object {$_ -match ('^\s*'+[regex]::Escape($Key)+'\s*=')})
 if($lines.Count -gt 1){throw "Duplicate $Key in backend .env"}
 if($lines.Count -eq 0){return $null}
 return ($lines[0] -replace ('^\s*'+[regex]::Escape($Key)+'\s*='),'').Trim().Trim('"').Trim("'")
}
$url=Read-EnvValue 'DATABASE_URL'
if($url -notmatch '^postgres(?:ql)?://[^/@\s]+@(?:127\.0\.0\.1|localhost):5433/fincore_db(?:\?schema=public)?$'){throw 'Expected local fincore_db DATABASE_URL on port 5433. No integration tests run.'}
$testUrl=$url -replace '/fincore_db(?=\?|$)',('/'+$name)
if($testUrl -eq $url){throw 'Could not isolate database'}
$redis=Read-EnvValue 'REDIS_URL'
if(!$redis){$redis='redis://127.0.0.1:6379'}
if($redis -notmatch '^redis://(?:[^/@\s]+@)?(?:127\.0\.0\.1|localhost):6379(?:/0|/)?$'){throw 'Expected local Redis on port 6379, database 0'}
$exists=docker exec fincore-postgres psql -U fincore_user -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$name'"
if($LASTEXITCODE -ne 0){throw 'Cannot inspect local PostgreSQL; start Docker services first'}
if(($exists -join '').Trim() -ne '1'){
 docker exec fincore-postgres createdb -U fincore_user $name
 if($LASTEXITCODE -ne 0){throw 'Test database creation failed'}
}
$oldDb=$env:DATABASE_URL
$oldRedis=$env:REDIS_URL
$oldNode=$env:NODE_ENV
Push-Location $backend
try {
 $env:DATABASE_URL=$testUrl
 $env:REDIS_URL=$redis
 $env:NODE_ENV='test'
 Write-Host "Running $Suite only against $name"
 npm run db:migrate
 if($LASTEXITCODE -ne 0){throw 'Test migration failed'}
 npm run db:status
 if($LASTEXITCODE -ne 0){throw 'Test schema status failed'}
 $command=$commands[$Suite]
 npm run $command
 if($LASTEXITCODE -ne 0){throw "$Suite integration tests failed"}
} finally {
 if($null -eq $oldDb){Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue}else{$env:DATABASE_URL=$oldDb}
 if($null -eq $oldRedis){Remove-Item Env:REDIS_URL -ErrorAction SilentlyContinue}else{$env:REDIS_URL=$oldRedis}
 if($null -eq $oldNode){Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue}else{$env:NODE_ENV=$oldNode}
 Pop-Location
}
Write-Host "Isolated $Suite suite passed. Original environment restored."
