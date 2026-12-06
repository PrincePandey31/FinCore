param(
 [string]$Root=(Split-Path -Parent $PSScriptRoot),
 [ValidateSet('Quick','Full')][string]$Mode='Full',
 [switch]$Audit
)
$ErrorActionPreference='Stop'
$Root=(Resolve-Path -LiteralPath $Root).Path
$backend=Join-Path $Root 'apps/backend'
$pythonRoot=Join-Path $Root 'services/financial-analytics'
$python=Join-Path $pythonRoot '.venv/Scripts/python.exe'
$reports=Join-Path $HOME ('FinCore-test-reports/'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[guid]::NewGuid().ToString('N').Substring(0,8))
New-Item -ItemType Directory -Path $reports -Force | Out-Null
$results=New-Object 'System.Collections.Generic.List[object]'
function Run-Check([string]$Name,[string]$Directory,[string]$Executable,[string[]]$Arguments){
 $log=Join-Path $reports ($Name+'.log')
 $watch=[Diagnostics.Stopwatch]::StartNew()
 $code=1
 Write-Host "`n=== $Name ===" -ForegroundColor Cyan
 Push-Location $Directory
 try{
  $previous=$ErrorActionPreference
  $ErrorActionPreference='Continue'
  $global:LASTEXITCODE=1
  & $Executable @Arguments 2>&1 | ForEach-Object { $_.ToString() } | Tee-Object -FilePath $log
  $code=$global:LASTEXITCODE
 }catch{
  $_.Exception.Message | Tee-Object -FilePath $log -Append
  $code=1
 }finally{
  $ErrorActionPreference=$previous
  Pop-Location
  $watch.Stop()
 }
 $status=if($code -eq 0){'PASS'}else{'FAIL'}
 $results.Add([pscustomobject]@{check=$Name;status=$status;exitCode=$code;seconds=[Math]::Round($watch.Elapsed.TotalSeconds,2);log=(Split-Path $log -Leaf)})
 Write-Host "$Name : $status"
}
function Record-Skip([string]$Name,[string]$Reason){
 $results.Add([pscustomobject]@{check=$Name;status='BLOCKED';exitCode=$null;seconds=0;log=$null;reason=$Reason})
 Write-Host "$Name : BLOCKED ($Reason)" -ForegroundColor Yellow
}
function Save-Report {
 $report=[pscustomobject]@{mode=$Mode;timestamp=(Get-Date).ToString('o');checks=@($results.ToArray())}
 $report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $reports 'summary.json') -Encoding UTF8
 $results | Export-Csv -LiteralPath (Join-Path $reports 'summary.csv') -NoTypeInformation -Encoding UTF8
}
try{
 if(!(Test-Path -LiteralPath $python)){throw 'Python virtual environment missing; run the Phase 7 setup-python.ps1 first'}
 if(!(Get-Command npm.cmd -ErrorAction SilentlyContinue)){throw 'Node.js and npm are required'}
 Run-Check 'backend-vitest-unit' $backend 'npm.cmd' @('test')
 Run-Check 'payment-unit' $backend 'npm.cmd' @('run','test:payment')
 Run-Check 'dispute-unit' $backend 'npm.cmd' @('run','test:dispute')
 Run-Check 'integrity-unit' $backend 'npm.cmd' @('run','test:integrity')
 Run-Check 'frontend-unit' $Root 'npm.cmd' @('run','test:frontend','-w','@fincore/frontend')
 Run-Check 'frontend-payment' $Root 'npm.cmd' @('run','test:payments','-w','@fincore/frontend')
 Run-Check 'frontend-dispute' $Root 'npm.cmd' @('run','test:disputes','-w','@fincore/frontend')
 Run-Check 'python-tests' $pythonRoot $python @('-m','pytest','-q')
 Run-Check 'python-dependencies' $pythonRoot $python @('-m','pip','check')
 if($Mode -eq 'Full'){
  Run-Check 'prisma-generate' $backend 'npm.cmd' @('run','db:generate')
  $generated=($results | Where-Object {$_.check -eq 'prisma-generate'}).status -eq 'PASS'
  $live=$false
  try{
   $api=Invoke-RestMethod -Uri 'http://127.0.0.1:8000/openapi.json' -TimeoutSec 5
   $paths=$api.paths.PSObject.Properties.Name
   $live=($paths -contains '/v1/risk/score') -and ($paths -contains '/v1/emi') -and ($paths -contains '/v1/amortization')
  }catch{$live=$false}
  if($live){Run-Check 'analytics-live' $backend 'npm.cmd' @('run','test:analytics:live')}else{Record-Skip 'analytics-live' 'Start the Phase 8+ Python service on port 8000'}
  foreach($suite in @('infra','ledger','identity','wallet','transfer','risk','payment','dispute','integrity')){
   if(!$generated){Record-Skip ('db-'+$suite) 'Prisma generation failed';continue}
   if($suite -eq 'risk' -and !$live){Record-Skip 'db-risk' 'Phase 8+ Python service unavailable';continue}
   Run-Check ('db-'+$suite) $Root 'powershell.exe' @('-NoProfile','-ExecutionPolicy','Bypass','-File',(Join-Path $PSScriptRoot 'test-isolated.ps1'),'-Root',$Root,'-Suite',$suite)
  }
  $oldNode=$env:NODE_ENV
  try{
   Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
   Run-Check 'production-build' $Root 'npm.cmd' @('run','build')
  }finally{
   if($null -eq $oldNode){Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue}else{$env:NODE_ENV=$oldNode}
  }
 }
 if($Audit){
  Run-Check 'npm-audit' $Root 'npm.cmd' @('audit')
  Run-Check 'npm-audit-production' $Root 'npm.cmd' @('audit','--omit=dev')
 }
}catch{
 Record-Skip 'runner-preflight' $_.Exception.Message
}finally{Save-Report}
$results | Format-Table check,status,seconds -AutoSize
Write-Host "Reports: $reports"
if(@($results | Where-Object {$_.status -ne 'PASS'}).Count -gt 0){throw 'One or more checks failed or were blocked. Inspect summary.json and the corresponding logs.'}
Write-Host "$Mode test run passed. Reports are local; review before sharing."

