param([string[]]$AllowedEmail)
. (Join-Path $PSScriptRoot 'common.ps1')
if (!$AllowedEmail) { $AllowedEmail = (Read-Host 'Enter authorized reviewer email(s), comma-separated').Split(',') }
$emails = @($AllowedEmail | ForEach-Object { $_.Trim() })
if ($emails.Count -lt 1 -or $emails.Count -gt 10) { throw 'Provide 1 to 10 specific email addresses.' }
foreach ($email in $emails) {
    if ($email -notmatch '^[A-Za-z0-9][A-Za-z0-9._+%-]*@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' -or $email.Contains('..')) { throw 'Use individual email addresses only; wildcards and domains are not allowed.' }
}
$cf = Get-Command cloudflared -All -CommandType Application -ErrorAction Stop | Sort-Object Version -Descending | Select-Object -First 1
$versionText = (& $cf.Source --version) -join ' '
if ($LASTEXITCODE -ne 0 -or $versionText -notmatch '\b(\d{4}\.\d+\.\d+)\b') { throw 'Cannot verify cloudflared version.' }
if ([version]($Matches[1]) -lt [version]'2026.9.2') { throw 'Upgrade cloudflared to 2026.9.2 or later. Do not create an unprotected tunnel.' }
$help = (& $cf.Source tunnel --help) -join "`n"
if ($LASTEXITCODE -ne 0 -or $help -notmatch '--allowed-mail' -or $help -notmatch '--http-host-header') { throw 'This cloudflared does not advertise required options.' }
foreach ($name in @('config.yml','config.yaml')) {
    if (Test-Path (Join-Path $HOME ".cloudflared/$name")) { throw 'Existing Cloudflare config detected. Use a separate clean Quick Tunnel setup; do not overwrite your existing configuration.' }
}
if (@(Get-ChildItem Env: | Where-Object { $_.Name -like 'TUNNEL_*' }).Count -gt 0) { throw 'Remove TUNNEL_* environment overrides before starting this tunnel.' }
& (Join-Path $PSScriptRoot 'verify.ps1')
Write-Host 'Only share the generated HTTPS URL after verifying the email gate in a fresh private browser.'
Write-Host 'Keep this terminal open. Ctrl+C stops the demo. Never use real financial data.'
& $cf.Source tunnel --url $script:FcBase --http-host-header 'localhost:8081' --allowed-mail ($emails -join ',')
if ($LASTEXITCODE -ne 0) { throw 'Protected tunnel stopped or failed. Do not retry without access control.' }
