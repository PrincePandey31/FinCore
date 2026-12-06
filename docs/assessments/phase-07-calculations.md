# Phase 7: Financial calculations and analytics

## Scope
A local FastAPI service performs synthetic INR calculations. The Express adapter uses existing identity authentication and database-backed rate limiting. No Prisma models or migrations are added, and no ledger mutations occur.

## Financial calculations
Let P be principal in rupees, R annual rate in percent, n months, and r=R/1200. Simple interest is P*r*n. Monthly compound interest is P*((1+r)^n-1). EMI is P*r/(1-(1+r)^(-n)), or P/n when r=0. The practical EMI is rounded half-up to paise and floored above initial rounded interest. Monthly interest is rounded half-up; last payment clears outstanding principal plus interest. A tiny loan may repay early. Fee is amount*percent/100+flat, rounded half-up. No binary floating point money arithmetic is used. JSON monetary outputs are strings.

## Generators and incremental aggregation
`amortize()` yields one payment at a time; `/v1/amortization` streams NDJSON. `iter_flows()` yields validated records from a local NDJSON file, then `summarize()` accumulates counts, credit and debit totals with Python integers. Neither algorithm requires retaining the entire input/schedule. The HTTP summary accepts a bounded list, not an unbounded upload. Summary totals describe caller-provided entries only, not verified wallet balances.

## Security and resilience
Authentication is performed by Phase 4 in Express; no credentials are sent to Python. Local fixed HTTP destination, no redirects, per-user rate limiting, response byte cap, abort on disconnect and deadline. Direct Python is localhost-only development service. The calculators reject malformed/oversized values and unsupported currency. Python failure does not write or roll back ledger entries because calculations are independent and read-only.

## Evidence to capture after local execution
- Python health and Swagger API (no sensitive values).
- Simple versus compound interest, EMI, fee, zero-rate amortization.
- NDJSON stream and local file aggregation.
- Python tests, Node mock and live transport tests, authenticated Express endpoint response, rejection of anonymous requests and unavailable Python service.
- Previous ledger and transfer regression tests, full build and audit, Git commit.

## Limitations
Educational estimates only. No real bank account, tax computation, lender pricing, actual fee deduction, risk scoring or financial advice. Full runtime validation is required on target machine; the phase does not change prior readiness semantics. Record actual results and screenshots rather than claiming expected outputs as observed.
