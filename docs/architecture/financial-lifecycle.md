# Financial transaction lifecycle

All monetary API fields ending in `Minor` are integer strings in paise. ₹500 is `"50000"`. Do not parse them into floating-point numbers. Python calculation inputs are decimal strings in rupees and percentages; calculation outputs are rounded with Decimal to two places, half up. Estimates do not write financial entries.

Wallet liability balance = posted credits − posted debits. Available = posted balance − ACTIVE holds. A funding fixture debits a clearing asset and credits a wallet. A transfer debits the sender liability and credits the recipient liability. Both entry amounts are identical.

```mermaid
sequenceDiagram
  participant C as Customer
  participant A as API
  participant D as PostgreSQL
  C->>A: Password and MFA reauthentication
  C->>A: Confirm exact transfer intent
  A->>D: Store expiring intent hash
  C->>A: POST transfers with Idempotency-Key
  A->>D: Lock session and claim idempotency key
  A->>D: Lock wallets in UUID order
  A->>D: Check available funds and consume confirmation
  A->>D: Create balanced posting and audit in one transaction
  D-->>A: Commit
  A-->>C: Receipt (201 or replay 200)
```

Payments share the transfer intent scope; the request hash distinguishes payment from immediate transfer. Using the same key for both modes conflicts. If the network result is unknown, retry the same body and key while authenticated, or inspect history; never invent a second intent to resolve uncertainty.

```mermaid
stateDiagram-v2
  [*] --> PENDING: Reserve ACTIVE hold
  PENDING --> SETTLED: Signed success / capture and post
  PENDING --> FAILED: Signed failure / release
  SETTLED --> [*]
  FAILED --> [*]
```

Example: start with ₹5,000, reserve ₹500: posted ₹5,000, available ₹4,500. Settlement changes posted to ₹4,500 and hold to CAPTURED. Failure instead releases the hold and restores ₹5,000 available. A matching duplicate returns the existing outcome; conflicting outcomes are rejected. No automatic payment expiry or external delivery queue exists.

```mermaid
stateDiagram-v2
  [*] --> OPEN: Customer requests full refund
  OPEN --> REFUNDED: Staff approves and reversal posts
  OPEN --> REJECTED: Staff declines
  REFUNDED --> [*]
  REJECTED --> [*]
```

For a settled ₹500 payment, refund entries debit the recipient and credit the original sender ₹500. Approval requires recipient available funds, not just posted balance; insufficiency leaves the dispute OPEN. Original payment remains SETTLED. One exact reversal, no partial refunds or reopen. Refund writes, audit and dispute resolution are atomic.

Reconciliation compares holds, events, ledger entries, settlement references and dispute/reversal consistency. A separate statement endpoint checks supplied synthetic rows against local payments. It does not detect every omitted external statement row or guarantee a single snapshot across paginated requests. No automatic correction or persistent run history. Investigate discrepancies using the incident runbook.
