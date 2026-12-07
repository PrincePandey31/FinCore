# Financial API contracts

Base origin `http://127.0.0.1:5000`. The paths below include the `/api/v1` prefix. JSON bodies use `Content-Type: application/json`; exact keys are enforced by most financial routes. IDs are UUIDs. Do not send real credentials or bank data.

Import [OpenAPI](openapi.json) into a compatible viewer or [Postman collection](FinCore.postman_collection.json) into Postman. The collection is a manual sandbox reference, not a passing test suite. The API specification covers all listed HTTP operations and request shapes; response `data` is intentionally generic where no shared output schema exists. Python exposes its own runtime OpenAPI at `http://127.0.0.1:8000/openapi.json`. The Express spec is static documentation, not a newly installed Swagger endpoint.

## Access legend

- **Public:** No bearer token
- **Authenticated:** Any active role
- **Customer:** CUSTOMER; ownership enforced
- **Operations:** OPERATIONS_ANALYST or PLATFORM_ADMIN
- **Finance:** FINANCE_ADMIN or PLATFORM_ADMIN
- **Signature:** Valid HMAC, simulated mode only

## Health

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/health` | Public | Process health |
| GET | `/ready` | Public | Database and Redis readiness |
| GET | `/api/v1` | Public | API metadata |

## Identity

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Public | Register synthetic customer |
| POST | `/api/v1/auth/login` | Public | Create simulated login challenge |
| POST | `/api/v1/auth/mfa/verify` | Public | Verify challenge and issue tokens |
| POST | `/api/v1/auth/refresh` | Public | Rotate refresh token |
| POST | `/api/v1/auth/logout` | Authenticated | Revoke current session |
| GET | `/api/v1/auth/me` | Authenticated | Read current identity and role |
| POST | `/api/v1/auth/reauth` | Authenticated | Password verification and new challenge |
| POST | `/api/v1/auth/reauth/verify` | Authenticated | Verify session-bound challenge |

## Wallet

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/customers/me` | Customer | Read own profile |
| PATCH | `/api/v1/customers/me` | Customer | Change display name |
| POST | `/api/v1/wallets` | Customer | Create INR wallet and liability account |
| GET | `/api/v1/wallets` | Customer | List own wallets |
| GET | `/api/v1/wallets/{id}` | Customer | Read owned wallet |
| GET | `/api/v1/wallets/{id}/balance` | Customer | Posted, active hold and available balances |
| GET | `/api/v1/wallets/{id}/transactions` | Customer | Posted history, inclusive from and exclusive to |
| POST | `/api/v1/beneficiaries` | Customer | Save another INR wallet |
| GET | `/api/v1/beneficiaries` | Customer | List own beneficiaries |
| GET | `/api/v1/beneficiaries/{id}` | Customer | Read owned beneficiary |
| PATCH | `/api/v1/beneficiaries/{id}` | Customer | Rename beneficiary |
| DELETE | `/api/v1/beneficiaries/{id}` | Customer | Remove owned beneficiary |

## Transfers

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/v1/transfers/confirmations` | Customer | Bind exact intent to reauthenticated session |
| POST | `/api/v1/transfers` | Customer | Atomic immediate transfer |

## Payments

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/v1/payments` | Customer | Create pending payment with active hold |
| GET | `/api/v1/payments` | Customer | List own outgoing payments |
| GET | `/api/v1/payments/{id}` | Customer | Read owned outgoing payment |
| GET | `/api/v1/operations/payments` | Finance | List provider payment queue |
| POST | `/api/v1/operations/payments/{id}/simulate` | Finance | Simulate signed provider outcome |
| POST | `/api/v1/webhooks/simulated-payments` | Signature | Apply valid signed event |

## Disputes

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/disputes/eligible` | Customer | List settled payments eligible for first dispute |
| POST | `/api/v1/disputes` | Customer | Request full refund |
| GET | `/api/v1/disputes` | Customer | List own disputes |
| GET | `/api/v1/operations/disputes` | Finance | List disputes for review |
| POST | `/api/v1/operations/disputes/{id}/decision` | Finance | Approve exact refund or decline |

## Reconciliation

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/operations/reconciliation` | Finance | Inspect paginated local financial records |
| POST | `/api/v1/operations/reconciliation/statement` | Finance | Compare independently supplied provider rows |

## Risk

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/v1/operations/risk/assess/{transactionId}` | Operations | Assess eligible posted transaction |
| POST | `/api/v1/operations/risk/scan` | Operations | Assess up to five unassessed postings |
| GET | `/api/v1/operations/risk/assessments/{transactionId}` | Operations | Read stored assessment |
| GET | `/api/v1/operations/risk/alerts` | Operations | List risk alerts, limit 1 to 50 |
| GET | `/api/v1/operations/audit` | Operations | Latest 50 audit events |

## Analytics

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/v1/analytics/interest` | Authenticated | Interest estimate |
| POST | `/api/v1/analytics/emi` | Authenticated | Loan payment estimate |
| POST | `/api/v1/analytics/amortization` | Authenticated | NDJSON repayment schedule |
| POST | `/api/v1/analytics/fee` | Authenticated | Fee estimate |
| POST | `/api/v1/analytics/summary` | Authenticated | Aggregate supplied statement records |

## Responses and errors

Success is generally `{"success":true,"data":...}`. Lists may include `page: {limit,nextCursor}`; retryable operations may include `replayed`. Logout and beneficiary deletion return 204 without a body. Health/readiness use separate status objects. Amortization is `application/x-ndjson`, one JSON row per line; incomplete streams must not be treated as full schedules.

Error shape: `{"success":false,"error":{"code":"INVALID_INPUT","message":"Invalid request"},"requestId":"..."}`. Capture the `X-Request-ID` response header for debugging, never log tokens.

| HTTP | Common codes | Handling |
|---|---|---|
| 400 | INVALID_INPUT, INVALID_JSON | Correct the body; do not retry unchanged |
| 401 | UNAUTHORIZED, INVALID_SIGNATURE | Reauthenticate or verify provider signature and time |
| 403 | FORBIDDEN, REAUTH_REQUIRED, CONFIRMATION_INVALID | Check role or obtain new confirmation only after checking prior result |
| 404 | NOT_FOUND | Check resource ownership or ID |
| 409 | CONFLICT, IDEMPOTENCY_CONFLICT, PAYMENT_CONFLICT, DISPUTE_CONFLICT, INSUFFICIENT_FUNDS, REFUND_FUNDS_UNAVAILABLE | Inspect state; do not blindly retry |
| 413 | PAYLOAD_TOO_LARGE | Reduce request size (API JSON limit 64 KiB) |
| 429 | RATE_LIMITED | Respect Retry-After (identity error handler sets 600 seconds) |
| 500 | INTERNAL_ERROR | Preserve request ID and investigate |
| 502/503 | ANALYTICS_RESPONSE_INVALID, ANALYTICS_UNAVAILABLE, ANALYTICS_TIMEOUT, TRANSFER_RETRY, PAYMENT_RETRY, DISPUTE_RETRY | Check dependencies; retry identical financial intent only when appropriate |

## Manual test sequence

1. Register two different synthetic users. Login returns a challenge ID and simulated code; verify to obtain access and refresh tokens. Store tokens only in a local session. The collection variables intentionally contain no actual credentials or tokens.
2. Create a wallet for each user; fund the sender using the trusted local demo CLI. Read its balance before each transaction.
3. Reauthenticate by password and challenge verification. POST the exact intent to `/api/v1/transfers/confirmations`: `intentId`, `sourceWalletId`, `destinationWalletId`, `currency: "INR"`, `amountMinor: "50000"`. Copy confirmationId.
4. POST that same body plus `confirmationId` to `/api/v1/transfers` OR `/api/v1/payments`. Header `Idempotency-Key` must equal `intentId`. Repeat identical request; never reuse the intent across modes or for different amounts. On network uncertainty inspect history before choosing a new intent.
5. For a pending payment, sign in separately as a finance admin, call simulate with `{"outcome":"SETTLED"}` or `{"outcome":"FAILED"}`. Verify balances, hold and payment state. A repeated equivalent outcome is safe; conflicting terminal outcome is rejected.
6. For a settled payment request a refund with `{"paymentId":"<uuid>","reason":"Service not provided"}`. Staff decision body is `{"decision":"REFUND","resolution":"Reviewed synthetic request"}` (or REJECT). Original posting is preserved.
7. Review reconciliation, then compare a statement using the body **object** `{"rows":[{"paymentId":"<uuid>","state":"SETTLED","currency":"INR","amountMinor":"50000","providerReference":"sim:<uuid>"}]}`. A changed amount should report a discrepancy. This is a synthetic provider statement, not a bank export.

## Pagination and statements

Wallet, beneficiary, payment, dispute and reconciliation lists accept `limit` 1–100 (default 20) and an opaque `cursor` from `page.nextCursor`; risk alerts accept 1–50. History supports UTC ISO timestamps with milliseconds and a half-open `[from,to)` filter. Do not decode or construct history cursors; they bind wallet and sort key. Staff payment/dispute queues also support `state`. Export statement data by collecting pages of owned transaction history and serializing locally after review. There is no dedicated CSV/PDF statement export endpoint at Phase 12; this is an assessment gap. The summary calculator accepts up to 500 supplied records; it is not a bank statement retrieval API.

## Provider signature

`X-Payment-Signature` is lowercase hex HMAC-SHA256. The provider key is HMAC-SHA256 of `fincore:simulated-provider:v1` keyed by the binary AUTH_SECRET. The signed UTF-8 message is JSON.stringify of `["fincore-payment-v1",eventId,paymentId,outcome,timestamp]`, not the raw HTTP body. Both UUIDs must be lowercase; timestamp is integer Unix seconds within ±300 seconds. No real provider signing secret is present in the collection. Use `npm run demo:payment-webhook -- <paymentId> SETTLED` from apps/backend or the staff UI to generate a valid event. Duplicate event IDs and conflicting outcomes are handled by the payment engine. Old signatures outside the freshness window fail before replay handling; use the trusted simulator for fresh signed test events.

## Analytics

The authenticated Node proxy offers interest, EMI, amortization, fee and summary. Direct Python calls are local and unauthenticated; never expose them publicly. Monetary input decimal strings are rupees, `annualRate` and `rate` are percentages, `months` 1–600, rates at most 100. The summary uses integer paise strings. Risk scoring is at `/v1/risk/score` on Python and only staff-initiated through the Node risk endpoints. See live Python OpenAPI for risk feature fields. The rules are deterministic and do not block transfers.
