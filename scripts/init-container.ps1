param([string]$Root=(Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference='Stop'
$Root=(Resolve-Path $Root).Path
$path=Join-Path $Root 'deploy/phase14/.env'
& git -C $Root check-ignore -q -- deploy/phase14/.env
if($LASTEXITCODE -ne 0){throw 'Ensure deploy/phase14/.env is ignored and untracked before generating secrets.'}
if(Test-Path -LiteralPath $path){Write-Host 'Container secrets already exist; preserving them.'; return}
function New-Secret {
 $bytes=New-Object byte[] 32
 $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
 try{$rng.GetBytes($bytes)}finally{$rng.Dispose()}
 return [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
}
$lines=@("FINCORE_DB_PASSWORD=$(New-Secret)","FINCORE_REDIS_PASSWORD=$(New-Secret)","FINCORE_AUTH_SECRET=$(New-Secret)")
[IO.File]::WriteAllLines($path,[string[]]$lines,(New-Object Text.UTF8Encoding($false)))
Write-Host 'Generated local container credentials. Do not commit or share deploy/phase14/.env.'
