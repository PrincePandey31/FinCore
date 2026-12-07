param([string]$RemoteUrl,[switch]$Full)
. (Join-Path $PSScriptRoot '../phase15/common.ps1')
$dir=Assert-FcOutsideRepo (Join-Path $HOME ('FinCore-final-evidence/'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[guid]::NewGuid().ToString('N').Substring(0,8)))
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$rows=@()
function Check([string]$Name,[string]$Exe,[string[]]$ArgsList){
 $timer=[Diagnostics.Stopwatch]::StartNew();$status='FAIL';$exit=-1
 try { & $Exe @ArgsList 2>&1 | Out-File -LiteralPath (Join-Path $dir "$Name.log") -Encoding utf8; $exit=$LASTEXITCODE; if($exit -eq 0){$status='PASS'} } catch { $_.Exception.Message | Add-Content -LiteralPath (Join-Path $dir "$Name.log") }
 $script:rows += [pscustomobject]@{check=$Name;status=$status;exitCode=$exit;seconds=[math]::Round($timer.Elapsed.TotalSeconds,2)}
 Write-Host "$Name : $status"
}
Push-Location $script:FcRoot
try {
 Check 'phase14-container-smoke' 'powershell.exe' @('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/container.ps1','-Action','Verify')
 Check 'phase15-private-stack' 'powershell.exe' @('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/phase15/verify.ps1')
 Check 'local-api-and-statement' 'node' @('scripts/phase16/remote-smoke.mjs','http://127.0.0.1:8081')
 Check 'new-node-tests' 'node' @('--experimental-strip-types','--test','apps/backend/tests/statement.unit.test.mjs','scripts/phase16/notification.test.mjs','scripts/phase16/latency.test.mjs')
 $frontendTests=@(Get-ChildItem 'apps/frontend/tests' -Filter '*.test.mjs' -File | ForEach-Object {$_.FullName})
 if(!$frontendTests.Count){throw 'Frontend tests missing'}
 Check 'frontend-tests' 'node' (@('--experimental-strip-types','--test')+$frontendTests)
 $python=Join-Path $script:FcRoot 'services/financial-analytics/.venv/Scripts/python.exe'
 if(Test-Path -LiteralPath $python){Push-Location services/financial-analytics;try{Check 'python-reconciliation' $python @('-m','pytest','-q','tests/test_reconciliation_preview.py')}finally{Pop-Location}}
 else{$rows += [pscustomobject]@{check='python-reconciliation';status='BLOCKED';exitCode=-1;seconds=0}}
 $pg=Get-FcContainer 'postgres'
 try {Get-Content -LiteralPath 'deploy/phase16/verify-ledger.sql' -Raw | & docker exec -i $pg psql -X -U fincore_user -d fincore_db -v ON_ERROR_STOP=1 2>&1 | Out-File -LiteralPath (Join-Path $dir 'ledger.log') -Encoding utf8; $exit=$LASTEXITCODE} catch {$exit=-1}
 $rows += [pscustomobject]@{check='live-read-only-ledger';status=if($exit -eq 0){'PASS'}else{'FAIL'};exitCode=$exit;seconds=0}
 if($RemoteUrl){Check 'tailnet-api' 'node' @('scripts/phase16/remote-smoke.mjs',$RemoteUrl)}else{$rows += [pscustomobject]@{check='tailnet-api';status='NOT_RUN';exitCode=-1;seconds=0}}
 if($Full){Check 'full-regression' 'powershell.exe' @('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/test-all.ps1','-Mode','Full','-Audit')}else{$rows += [pscustomobject]@{check='full-regression';status='NOT_RUN';exitCode=-1;seconds=0}}
}finally{Pop-Location;$rows | Export-Csv -LiteralPath (Join-Path $dir 'summary.csv') -NoTypeInformation -Encoding UTF8;$rows | Format-Table;Write-Host "Evidence: $dir"}
if(@($rows|Where-Object {$_.status -in @('FAIL','BLOCKED')}).Count){throw 'Final checks failed or blocked; inspect logs.'}
Write-Host 'Only executed checks are reported. Browser review, unauthorized-device rejection, backup restore, CI and branch governance remain manual gates.'
