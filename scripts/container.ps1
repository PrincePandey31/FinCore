param([ValidateSet('Build','Up','Status','Logs','Down','Verify')][string]$Action='Status',[string]$Root=(Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference='Stop'
$Root=(Resolve-Path $Root).Path
$dir=Join-Path $Root 'deploy/phase14'
$envFile=Join-Path $dir '.env'
if(!(Test-Path $envFile)){throw 'Run scripts/init-container.ps1 first'}
foreach($key in @('FINCORE_DB_PASSWORD','FINCORE_REDIS_PASSWORD','FINCORE_AUTH_SECRET')){if(Test-Path "Env:$key"){throw "Remove shell override $key before using local container secrets."}}
$compose=@('compose','--env-file',$envFile,'-f',(Join-Path $dir 'compose.yml'))
function Invoke-Docker([string[]]$ArgsList){
 & docker @compose @ArgsList
 if($LASTEXITCODE -ne 0){throw "Docker Compose failed ($LASTEXITCODE)"}
}
switch($Action){
 'Build' {Invoke-Docker @('config','--quiet'); Invoke-Docker @('--parallel','1','build')}
 'Up' {Invoke-Docker @('up','-d','--no-build'); Invoke-Docker @('ps','-a')}
 'Status' {Invoke-Docker @('ps','-a')}
 'Logs' {Invoke-Docker @('logs','--tail','100')}
 'Down' {Invoke-Docker @('down')}
 'Verify' {& node (Join-Path $Root 'scripts/container-smoke.mjs'); if($LASTEXITCODE -ne 0){throw 'Container smoke test failed'}}
}
