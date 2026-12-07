. (Join-Path $PSScriptRoot 'common.ps1')
Assert-FcPrivateStack
$api = Get-FcContainer 'api'
$mode = Invoke-FcDocker -Arguments @('exec',$api,'node','-e',"console.log(process.env.FINCORE_CONTAINER_SIMULATION === 'true' && process.env.AUTH_SIMULATED_MFA === 'true' && process.env.NODE_ENV !== 'production' ? 'simulation' : 'unexpected')")
if ($mode -ne 'simulation') { throw 'Expected explicit local simulation mode.' }
$page = Invoke-WebRequest -UseBasicParsing -Uri $script:FcBase -TimeoutSec 15
if ($page.StatusCode -ne 200 -or $page.Content -notmatch 'FinCore') { throw 'Frontend response is unexpected.' }
$hostCheck = & curl.exe --silent --show-error --max-time 10 --output NUL --write-out '%{http_code}' -H 'Host: localhost:8081' "$script:FcBase/health"
if ($LASTEXITCODE -ne 0 -or $hostCheck -ne '200') { throw 'Gateway host-header check failed.' }
Write-Host 'PASS: local gateway, private ports, internal networks, migrations, service health, frontend and simulation mode.'
Write-Host 'Remote email gate and browser functionality must be tested separately.'
