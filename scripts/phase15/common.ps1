$ErrorActionPreference = 'Stop'
$script:FcRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$script:FcEnv = Join-Path $script:FcRoot 'deploy/phase14/.env'
$script:FcComposeFile = Join-Path $script:FcRoot 'deploy/phase14/compose.yml'
$script:FcBase = 'http://127.0.0.1:8081'
$script:FcUtf8 = New-Object System.Text.UTF8Encoding($false)
if (!(Test-Path -LiteralPath $script:FcEnv -PathType Leaf)) { throw 'Initialize Phase 14 container credentials first.' }
foreach ($key in @('FINCORE_DB_PASSWORD','FINCORE_REDIS_PASSWORD','FINCORE_AUTH_SECRET','COMPOSE_PROJECT_NAME','COMPOSE_FILE')) {
    if (Test-Path "Env:$key") { throw "Remove shell override $key before continuing." }
}
$script:FcCompose = @('compose','--project-name','fincore-sandbox','--env-file',$script:FcEnv,'-f',$script:FcComposeFile)
function Invoke-FcDocker {
    param([Parameter(Mandatory=$true)][string[]]$Arguments)
    & docker @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Docker command failed (exit $LASTEXITCODE)." }
}
function Invoke-FcCompose {
    param([Parameter(Mandatory=$true)][string[]]$Arguments)
    Invoke-FcDocker -Arguments ($script:FcCompose + $Arguments)
}
function Get-FcContainer {
    param([string]$Service)
    $id = @(Invoke-FcCompose -Arguments @('ps','--all','--quiet',$Service))
    if ($id.Count -ne 1 -or $id[0] -notmatch '^[a-f0-9]{12,64}$') { throw "Expected one Phase 14 container for $Service." }
    $id[0]
}
function Assert-FcOutsideRepo {
    param([string]$Path)
    $full = [IO.Path]::GetFullPath($Path)
    $prefix = $script:FcRoot.TrimEnd([char[]]'\/') + [IO.Path]::DirectorySeparatorChar
    if ($full.Equals($script:FcRoot,[StringComparison]::OrdinalIgnoreCase) -or $full.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) { throw 'Store private backups and logs outside the repository.' }
    $full
}
function Test-FcReady {
    $health = Invoke-RestMethod "$script:FcBase/health" -TimeoutSec 10
    $ready = Invoke-RestMethod "$script:FcBase/ready" -TimeoutSec 10
    if ($health.service -ne 'fincore-api' -or $ready.status -ne 'ready') { throw 'FinCore is not ready at port 8081.' }
}
function Assert-FcPrivateStack {
    foreach ($service in @('postgres','redis','migrate','api','frontend','analytics','gateway')) {
        $id = Get-FcContainer $service
        $raw = Invoke-FcDocker -Arguments @('inspect','--format','{{json .HostConfig.PortBindings}}',$id)
        $bindings = $raw | ConvertFrom-Json
        $keys = @($bindings.PSObject.Properties.Name | Where-Object { $_ })
        if ($service -eq 'gateway') {
            $port = @($bindings.'8080/tcp')
            if ($keys.Count -ne 1 -or $keys[0] -ne '8080/tcp' -or $port.Count -ne 1 -or $port[0].HostIp -ne '127.0.0.1' -or $port[0].HostPort -ne '8081') { throw 'Gateway must publish only 127.0.0.1:8081 -> 8080.' }
        } elseif ($keys.Count -ne 0) { throw "Unexpected published port on $service." }
        $mode = Invoke-FcDocker -Arguments @('inspect','--format','{{.HostConfig.NetworkMode}}',$id)
        if ($mode -eq 'host') { throw "Host networking on $service is forbidden." }
        if ($service -eq 'migrate') {
            $state = Invoke-FcDocker -Arguments @('inspect','--format','{{.State.Status}}:{{.State.ExitCode}}',$id)
            if ($state -ne 'exited:0') { throw 'Migration job has not completed successfully.' }
        } else {
            $state = Invoke-FcDocker -Arguments @('inspect','--format','{{.State.Health.Status}}',$id)
            if ($state -ne 'healthy') { throw "$service is not healthy." }
        }
    }
    foreach ($network in @('web','data','analytics')) {
        $internal = Invoke-FcDocker -Arguments @('network','inspect','--format','{{.Internal}}',"fincore-sandbox_$network")
        if ($internal -ne 'true') { throw "$network must be internal." }
    }
    Test-FcReady
}
