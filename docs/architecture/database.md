# Database design

Phase 11/12 Prisma schema contains 22 application models, plus Prisma's migration tracking table. IDs are UUIDs for most financial/identity records; money is signed PostgreSQL bigint in paise. The diagrams show logical relationships, not every column or index. The authoritative definitions are `apps/backend/prisma/schema.prisma` and its six SQL migrations.

## Financial entities

```mermaid
erDiagram
  Customer ||--o{ Wallet : owns
  Customer ||--o{ Beneficiary : saves
  Wallet ||--o{ Beneficiary : references
  Wallet o|--o| LedgerAccount : associated
  LedgerAccount ||--o{ LedgerEntry : records
  LedgerTransaction ||--o{ LedgerEntry : contains
  LedgerTransaction o|--o| LedgerTransaction : reverses
  Wallet ||--o{ Hold : reserves
  LedgerTransaction ||--o| Settlement : settles
  Wallet ||--o{ Payment : source
  Wallet ||--o{ Payment : destination
  Hold ||--o| Payment : reserves
  LedgerTransaction o|--o| Payment : posts
  Payment ||--o{ PaymentEvent : receives
  Payment ||--o| Dispute : disputed
  LedgerTransaction o|--o| Dispute : refunds
  LedgerTransaction ||--o| RiskAssessment : assessed
  RiskAssessment ||--o| RiskAlert : flags
```

## Identity entities

```mermaid
erDiagram
  Customer o|--o| IdentityUser : linked
  IdentityUser ||--o{ AuthSession : starts
  IdentityUser ||--o{ MfaChallenge : receives
  AuthSession o|--o{ MfaChallenge : binds
  AuthSession ||--o{ RefreshCredential : rotates
  AuthSession ||--o{ TransferConfirmation : authorizes
```

AuditEvent, IdempotencyRecord, AuthRateBucket and InfrastructureProbe are independent tables. Actor and result references in audit/idempotency records are logical references, not enforced foreign keys. `Dispute.reviewedBy` is a UUID field, not a Prisma relation. A wallet's account is optional in the schema but wallet creation creates the account atomically; clearing accounts have no wallet. Posted transactions require balanced entries even though the ER relationship alone does not express that constraint.

## Model inventory

| Model | Purpose / important fields |
|---|---|
| InfrastructureProbe | `id`, `createdAt` |
| Customer | `id`, `email`, `name`, `createdAt` |
| Wallet | `id`, `customerId`, `currency`, `createdAt` |
| Beneficiary | `id`, `customerId`, `walletId`, `label` |
| LedgerAccount | `id`, `walletId`, `currency`, `kind` |
| LedgerTransaction | `id`, `reference`, `currency`, `state`, `createdAt`, `reversalOfId` |
| LedgerEntry | `id`, `transactionId`, `accountId`, `side`, `amountMinor`, `createdAt` |
| Hold | `id`, `walletId`, `amountMinor`, `state`, `createdAt` |
| Settlement | `id`, `transactionId`, `providerReference`, `state`, `createdAt` |
| AuditEvent | `id`, `actorRef`, `action`, `entityRef`, `createdAt` |
| IdempotencyRecord | `id`, `scope`, `key`, `requestHash`, `resultRef`, `createdAt` |
| IdentityUser | `id`, `email`, `passwordHash`, `role`, `customerId`, `disabled`, `createdAt` |
| AuthSession | `id`, `userId`, `createdAt`, `expiresAt`, `revokedAt`, `reauthenticatedUntil` |
| RefreshCredential | `id`, `sessionId`, `tokenHash`, `createdAt`, `usedAt` |
| MfaChallenge | `id`, `userId`, `sessionId`, `purpose`, `codeHash`, `attempts`, `createdAt`, `expiresAt`, `consumedAt` |
| TransferConfirmation | `id`, `sessionId`, `intentHash`, `createdAt`, `expiresAt`, `consumedAt` |
| AuthRateBucket | `key`, `count`, `expiresAt` |
| RiskAssessment | `id`, `transactionId`, `policyVersion`, `score`, `level`, `features`, `reasons`, `baselineReady`, `createdAt` |
| RiskAlert | `id`, `assessmentId`, `createdAt` |
| Payment | `id`, `intentId`, `sourceWalletId`, `destinationWalletId`, `holdId`, `currency`, `amountMinor`, `state`, `transactionId`, `createdAt`, `completedAt` |
| PaymentEvent | `id`, `paymentId`, `outcome`, `createdAt` |
| Dispute | `id`, `paymentId`, `amountMinor`, `reason`, `state`, `resolution`, `reviewedBy`, `refundTransactionId`, `createdAt`, `resolvedAt` |

## Invariants

- Every committed transaction is POSTED; draft creation, entry insertion and posting occur in one transaction. A deferred trigger prevents committed drafts.
- Positive amounts; valid accounts and currency; debit sum equals credit sum. Posted entries, accounts and audit history have database guards against mutation. Privileged database owners can still bypass controls; least-privilege roles remain a deployment requirement.
- One exact reversal per original transaction, with equal inverse entries. A refund links to that reversal, not a change to the original.
- Unique `(customerId,currency)` wallet, `(scope,key)` idempotency record, one hold per payment, one dispute per payment and unique provider event ID.
- Wallet locks are taken in stable UUID order by the online money writers. This is an application protocol, not a universal nonnegative balance constraint for arbitrary SQL. No manual financial writes.

## Migration history

| Migration | Purpose |
|---|---|
| 20261206094030_infrastructure | Probe table |
| 20261206180000_double_entry_ledger | Financial tables and invariants |
| 20261206200000_financial_identity | Identity and authorization |
| 20261206220000_risk_monitoring | Risk assessment and alerts |
| 20261207090000_payment_processing | Payments and provider events |
| 20261207110000_disputes_reconciliation | Disputes and reversal linkage |

Applied migrations are append-only source artifacts. New schema changes use new reviewed migrations, not edits to applied SQL.
