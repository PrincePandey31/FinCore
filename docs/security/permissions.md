# Roles and permissions

The API checks the active session and role; frontend navigation is not an authorization boundary. Public registration always creates CUSTOMER. Staff roles are provisioned only by the trusted local CLI. A platform administrator is not a superuser for every customer endpoint.

| Operation | Customer | Support agent | Operations analyst | Finance admin | Platform admin |
|---|---|---|---|---|---|
| Login, logout, refresh, own identity, reauthentication | Yes | Yes | Yes | Yes | Yes |
| Calculators | Yes | Yes | Yes | Yes | Yes |
| Own profile, wallet, history, beneficiaries | Own | No | No | No | No |
| Confirm intent, transfer, create/list payment | Own | No | No | No | No |
| Eligible payments and dispute creation/history | Own | No | No | No | No |
| Risk scan, assessment, alert list | No | No | Yes | No | Yes |
| Latest audit records | No | No | Yes | No | Yes |
| Settlement queue and simulated outcome | No | No | No | Yes | Yes |
| Review disputes, approve full refund, reject | No | No | No | Yes | Yes |
| Reconciliation and statement comparison | No | No | No | Yes | Yes |
| Change another user's role over HTTP | No | No | No | No | No |

The webhook is authenticated by signature rather than a staff bearer token. Provider events are not a public staff privilege. Local operator provisioning and demo funding are outside HTTP RBAC. Restrict shell and database access separately.

Support-agent role is defined but has no dedicated support workflow yet. Staff approval is one authenticated reviewer, not dual control or additional MFA. Customer transfers/payments require recent reauthentication and exact intent confirmation. Staff accesses should be reviewed and segregated before any shared deployment.

## Review checks

Use separate synthetic accounts for customer, operations and finance. Verify allowed calls, cross-customer wallet denial, finance API denial for customers, and refusal of operations access for finance. A disabled user or revoked session must fail subsequent authorization. Capture redacted HTTP status and request IDs; do not export tokens.
