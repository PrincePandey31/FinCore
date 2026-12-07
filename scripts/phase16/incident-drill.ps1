param([switch]$IncludeRisk)
. (Join-Path $PSScriptRoot '../phase15/common.ps1')
$dir=Assert-FcOutsideRepo (Join-Path $HOME ('FinCore-incident-evidence/'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[guid]::NewGuid().ToString('N').Substring(0,8)))
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$results=@();$suites=@('ledger','transfer','payment','dispute','integrity');if($IncludeRisk){$suites+= 'risk'}
foreach($suite in $suites){
 $start=[DateTime]::UtcNow.ToString('o');$exit=-1
 try { $ErrorActionPreference="Continue"; $global:LASTEXITCODE=-1; & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $script:FcRoot 'scripts/test-isolated.ps1') -Root $script:FcRoot -Suite $suite 2>&1 | Out-File -LiteralPath (Join-Path $dir "$suite.log") -Encoding UTF8; $exit=$global:LASTEXITCODE }catch{ $_.Exception.Message | Add-Content -LiteralPath (Join-Path $dir "$suite.log") } finally { $ErrorActionPreference="Stop" }
 $results += [pscustomobject]@{scenario=$suite;startedUtc=$start;endedUtc=[DateTime]::UtcNow.ToString('o');status=if($exit -eq 0){'PASS'}else{'FAIL'};exitCode=$exit}
}
if(!$IncludeRisk){$results += [pscustomobject]@{scenario='risk';startedUtc='';endedUtc='';status='NOT_RUN';exitCode=-1}}
$start=[DateTime]::UtcNow.ToString('o');$exit=-1
try{& node --test (Join-Path $PSScriptRoot 'latency.test.mjs') 2>&1 | Out-File -LiteralPath (Join-Path $dir 'injected-latency.log') -Encoding utf8;$exit=$global:LASTEXITCODE}catch{ $_.Exception.Message | Add-Content -LiteralPath (Join-Path $dir 'injected-latency.log') }
$results += [pscustomobject]@{scenario='isolated-latency-injection';startedUtc=$start;endedUtc=[DateTime]::UtcNow.ToString('o');status=if($exit -eq 0){'PASS'}else{'FAIL'};exitCode=$exit}
$start=[DateTime]::UtcNow.ToString('o');$exit=-1
try{& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $script:FcRoot 'scripts/phase15/monitor.ps1') -Samples 5 -IntervalSeconds 5 2>&1 | Out-File -LiteralPath (Join-Path $dir 'latency.log') -Encoding UTF8;$exit=$global:LASTEXITCODE}catch{ $_.Exception.Message | Add-Content -LiteralPath (Join-Path $dir 'latency.log') }
$results += [pscustomobject]@{scenario='readiness-baseline';startedUtc=$start;endedUtc=[DateTime]::UtcNow.ToString('o');status=if($exit -eq 0){'PASS'}else{'FAIL'};exitCode=$exit}
$results | Export-Csv -LiteralPath (Join-Path $dir 'timeline.csv') -NoTypeInformation -Encoding UTF8
$results | Format-Table;Write-Host "Incident evidence: $dir"
if(@($results|Where-Object status -eq 'FAIL').Count){throw 'Incident suite failed. Investigate logs, do not claim recovery.'}
Write-Host 'Record actual root cause and corrections using the incident worksheet. Injected latency is a loopback mock; readiness sampling is a live baseline.'
