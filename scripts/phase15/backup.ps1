param([string]$BackupDirectory = "$HOME\FinCore-secure-backups")
. (Join-Path $PSScriptRoot 'common.ps1')
$age = Get-Command age -CommandType Application -ErrorAction Stop
$dir = Assert-FcOutsideRepo $BackupDirectory
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$id = Get-FcContainer 'postgres'
$stamp = (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8)
$remote = "/tmp/fincore-$stamp.dump"
$local = Join-Path $dir "fincore-$stamp.dump"
$output = "$local.age"
$success = $false
try {
    Invoke-FcDocker -Arguments @('exec','-u','postgres',$id,'pg_dump','-U','fincore_user','-d','fincore_db','-Fc','-f',$remote)
    Invoke-FcDocker -Arguments @('exec','-u','postgres',$id,'pg_restore','--list',$remote) | Out-Null
    Invoke-FcDocker -Arguments @('cp',"${id}:$remote",$local)
    Write-Host 'Enter and retain a strong backup passphrase. It is not passed on the command line.'
    & $age.Source -p -o $output $local
    if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $output)) { throw 'Backup encryption failed.' }
    $hash = (Get-FileHash -LiteralPath $output -Algorithm SHA256).Hash
    [IO.File]::WriteAllText("$output.sha256",$hash + "`n",$script:FcUtf8)
    $success = $true
    Write-Host "Encrypted backup: $output"
    Write-Host "SHA256: $hash"
} finally {
    & docker exec -u postgres $id rm -f $remote | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Warning "Remove the temporary container file $remote manually." }
    if (Test-Path -LiteralPath $local) { Remove-Item -LiteralPath $local -Force }
    if (!$success -and (Test-Path -LiteralPath $output)) { Remove-Item -LiteralPath $output -Force }
}
