# Phase 9 — Financial frontend and customer dashboard

## Objective

Make the existing FinCore simulation understandable for a first-time customer, while preserving its immutable ledger and server-side authorization.

## Implementation

The overview separates available balance, posted balance and reserved funds. Customers can create an INR wallet, copy its identifier, view transaction history, filter dates and manage beneficiaries. A four-stage transfer process separates details, identity verification, final confirmation and receipt. The exact intent and idempotency key are retained for deliberate retries. Financial inputs are converted to integer paise without floating-point rounding. Loan, interest and fee estimates use the existing Python microservice. Authorized staff can scan posted transfers and view explainable risk assessments and alerts. Alert totals are page-local. The responsive layout uses a collapsible menu, text labels, focus indicators, form labels, clear empty states and error feedback.

The API client keeps credentials in memory, serializes refresh rotation, rejects insecure remote origins and never automatically retries a transfer. The backend remains the authority for every financial write and role decision. Simulated MFA is explicitly identified as local demonstration only.

## Evidence to collect locally

Capture login/MFA with code redacted, customer overview, wallet creation, transfer review and posted receipt, beneficiary management, filtered history, EMI schedule, risk assessment with explanation, responsive mobile view, successful tests and Git commit. Use synthetic records only. Do not include credentials or token values.

## Verification

The package includes 18 frontend helper/API tests using mocked network responses. These passed under Node 22 in the package environment. Actual Next.js build, browser interaction, Windows installer execution and integrated Phase 8 services must be verified locally. No additional dependencies or migrations were introduced.
