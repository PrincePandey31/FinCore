$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../phase15/common.ps1')
$sql=@'
SELECT coalesce(json_agg(q),'[]'::json) FROM (
 SELECT p.id AS "paymentId",w.id AS "walletId",p.state::text AS state,p."amountMinor"::text AS "amountMinor",c.email
 FROM "Payment" p JOIN "Wallet" w ON w.id=p."sourceWalletId" JOIN "Customer" c ON c.id=w."customerId"
 WHERE p.state IN ('SETTLED','FAILED') AND c.email ~* '^[a-z0-9._+-]+@[a-z0-9.-]+[.]invalid$'
 ORDER BY p."completedAt" DESC,p.id LIMIT 100
) q;
'@
$pg=Get-FcContainer 'postgres'
$json=$sql | & docker exec -i $pg psql -X -qAt -U fincore_user -d fincore_db -v ON_ERROR_STOP=1
if($LASTEXITCODE -ne 0){throw 'Read-only notification query failed'}
($json -join "`n") | & node (Join-Path $PSScriptRoot 'notification-sandbox.mjs')
if($LASTEXITCODE -ne 0){throw 'Notification sandbox failed'}
