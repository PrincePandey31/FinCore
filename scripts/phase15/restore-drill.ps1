param([Parameter(Mandatory=$true)][string]$BackupFile,[switch]$KeepScratch)
. (Join-Path $PSScriptRoot 'common.ps1')
$age = Get-Command age -CommandType Application -ErrorAction Stop
$inputFile = Assert-FcOutsideRepo (Resolve-Path -LiteralPath $BackupFile).Path
if (!$inputFile.EndsWith('.dump.age',[StringComparison]::OrdinalIgnoreCase)) { throw 'Choose an encrypted .dump.age backup.' }
$expected = (Get-Content -LiteralPath "$inputFile.sha256" -Raw).Trim()
if ($expected -notmatch '^[0-9A-Fa-f]{64}$' -or (Get-FileHash -LiteralPath $inputFile -Algorithm SHA256).Hash -ne $expected) { throw 'Backup checksum mismatch.' }
$id = Get-FcContainer 'postgres'
$tag = [guid]::NewGuid().ToString('N').Substring(0,16)
$scratch = "fincore_recovery_$tag"
$local = Join-Path (Split-Path -Parent $inputFile) "restore-$tag.dump"
$remote = "/tmp/restore-$tag.dump"
$sqlRemote = "/tmp/verify-$tag.sql"
$sql = Join-Path $script:FcRoot 'deploy/phase15/verify-restore.sql'
$created = $false
$passed = $false
$timer = [Diagnostics.Stopwatch]::StartNew()
try {
    & $age.Source -d -o $local $inputFile
    if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $local)) { throw 'Backup decryption failed.' }
    Invoke-FcDocker -Arguments @('cp',$local,"${id}:$remote")
    Invoke-FcDocker -Arguments @('exec',$id,'pg_restore','--list',$remote) | Out-Null
    Invoke-FcDocker -Arguments @('exec',$id,'createdb','-U','fincore_user','-T','template0',$scratch)
    $created = $true
    Invoke-FcDocker -Arguments @('exec',$id,'pg_restore','-U','fincore_user','-d',$scratch,'--exit-on-error','--no-owner','--no-privileges',$remote)
    Invoke-FcDocker -Arguments @('cp',$sql,"${id}:$sqlRemote")
    Invoke-FcDocker -Arguments @('exec',$id,'psql','-X','-U','fincore_user','-d',$scratch,'-v','ON_ERROR_STOP=1','-f',$sqlRemote)
    $passed = $true
    $timer.Stop()
    Write-Host "PASS: restored $scratch and verified ledger in $([math]::Round($timer.Elapsed.TotalSeconds,2)) seconds."
} finally {
    & docker exec $id rm -f $remote $sqlRemote | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Temporary container files could not be removed.' }
    if (Test-Path -LiteralPath $local) { Remove-Item -LiteralPath $local -Force }
    if ($created -and $passed -and !$KeepScratch) {
        Invoke-FcDocker -Arguments @('exec',$id,'dropdb','-U','fincore_user',$scratch)
        Write-Host 'Verified scratch database removed. Live database unchanged.'
    } elseif ($created) { Write-Host "Scratch retained for review: $scratch" }
}
