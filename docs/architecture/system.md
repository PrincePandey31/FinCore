# System architecture

The browser is not a trusted financial authority. It displays server responses and sends a confirmed intent; the API verifies identity, ownership and role. PostgreSQL is the system of record. The Python service returns calculations or a risk score, never writes money. Redis currently provides local infrastructure and readiness checking; it is not the financial ledger or an implemented queue.

```mermaid
flowchart TB
  subgraph Client[Untrusted client]
    UI[Next.js dashboard]
  end
  subgraph API[Express API]
    Auth[Identity and role checks]
    Wallet[Wallet and beneficiary]
    Transfer[Transfer engine]
    Pay[Payment and provider events]
    Dispute[Dispute and reconciliation]
    Risk[Risk and analytics adapters]
    Auth --> Wallet & Transfer & Pay & Dispute & Risk
  end
  UI -->|Bearer token and JSON| Auth
  Simulator[Trusted local simulator] -->|Signed callback| Pay
  Wallet & Transfer & Pay & Dispute & Risk --> DB[(PostgreSQL)]
  Risk -->|Bounded loopback HTTP| Py[FastAPI]
  API --> Redis[(Redis readiness)]
```

## Boundaries and dependencies

| Boundary | Data crossing it | Control today |
|---|---|---|
| Browser/API | credentials, token, intent, receipts | strict body validation, authorization, exact origin CORS, request IDs, no-store for identity router |
| API/DB | sessions, financial rows | Prisma parameterized queries, transactions, database constraints |
| API/Python | input amounts and derived risk features | fixed local URL, timeout, response limits, no forwarded bearer tokens |
| Simulator/API | event ID, payment ID, outcome, timestamp | HMAC signature, freshness and deduplication |

The health endpoint indicates process availability; readiness checks PostgreSQL and Redis, not Python or the full customer journey. Analytics failure should not stop local ledger posting. Risk assessments are staff-initiated after posting; risk scores are rule-based decision support, not proof of fraud or automated blocking.

## Deployment shape (future, not installed)

```mermaid
flowchart LR
  Internet --> TLS[HTTPS gateway]
  TLS --> Web[Frontend]
  TLS --> API[API]
  subgraph PrivateNetwork[Private network]
    API --> DB[(PostgreSQL)]
    API --> Redis[(Redis)]
    API --> Python[FastAPI]
  end
```

Phase 14 must replace fixed loopback calls with validated internal service configuration and handle the demo identity startup restriction explicitly. Phase 15 must protect any demo behind access restrictions. Do not remove the production MFA guard just to deploy.
