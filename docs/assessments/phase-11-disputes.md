# Phase 11 assessment — disputes and reconciliation

Objective: demonstrate an authorized refund workflow that preserves immutable double-entry records and reports reconciliation mismatches.

## Demonstration

Create and settle a synthetic ₹500 provider payment from a funded sender wallet. Verify both wallet balances. Open a dispute from the sender, then review it as finance administrator. Approve the full refund and refresh both wallets. Verify the original transaction remains POSTED, payment remains SETTLED, dispute becomes REFUNDED and the new ledger transaction links to the original with reversalOfId. Inspect matching debit and credit entries and audit events DISPUTE_OPENED, REFUND_POSTED and DISPUTE_REFUNDED. Repeat approval using the same decision/explanation; no additional reversal should be created. Decline a separate dispute and confirm balances do not change. Reserve funds in a recipient wallet and verify an unaffordable refund leaves the dispute OPEN.

Run internal reconciliation, then compare a supplied provider statement. Show a matching record and a changed amount or unknown payment ID. No automated balance repair should occur. Check role denial with a customer attempting staff APIs.

## Evidence checklist

Capture actual local screenshots under docs/evidence: phase-11-migration.png, phase-11-dispute-request.png, phase-11-review.png, phase-11-refund.png, phase-11-reversal.png, phase-11-rejected.png, phase-11-insufficient-funds.png, phase-11-reconciliation.png, phase-11-mismatch.png, phase-11-tests.png, phase-11-build.png and phase-11-github.png. Redact tokens, passwords and codes. Record actual test outputs, not expected results.

Scope: one full refund per settled simulated provider payment; no partial refunds, real provider connection, automatic external recovery, appeal or durable reconciliation run history. Review is restricted to finance and platform administrators. Internal reconciliation checks paginated snapshots; supplied statement comparison is not proof of provider completeness.
