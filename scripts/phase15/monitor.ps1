param([ValidateRange(5,3600)][int]$IntervalSeconds=30,[ValidateRange(1,2880)][int]$Samples=20)
. (Join-Path $PSScriptRoot 'common.ps1')
$dir = Assert-FcOutsideRepo "$HOME\FinCore-monitoring"
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$log = Join-Path $dir ('health-'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[guid]::NewGuid().ToString('N').Substring(0,8)+'.csv')
$failures = 0
for ($i=1; $i -le $Samples; $i++) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $status = 'PASS'
    try { Test-FcReady } catch { $status = 'FAIL'; $failures++ }
    $timer.Stop()
    $row = [pscustomobject]@{utc=[DateTime]::UtcNow.ToString('o'); sample=$i; status=$status; latencyMs=$timer.ElapsedMilliseconds}
    $row | Export-Csv -LiteralPath $log -Append -NoTypeInformation -Encoding UTF8
    Write-Host "$($row.utc) $status $($row.latencyMs) ms"
    if ($i -lt $Samples) { Start-Sleep -Seconds $IntervalSeconds }
}
Write-Host "Local readiness samples: $($Samples-$failures)/$Samples passed. Log: $log"
if ($failures -gt 0) { throw 'One or more readiness samples failed.' }
