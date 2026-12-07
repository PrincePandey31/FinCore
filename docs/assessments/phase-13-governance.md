# Phase 13 — Documentation, security and governance

## Objective and approach

Document the financial architecture, API and operational boundaries in a form that another developer can use. This package is based on the actual archived Phase 1–12 source and the original learner project brief. It contains no runtime source, dependency, migration or test-runner changes. It does not overwrite earlier assessment documents.

## Evidence available so far

The user-supplied Phase 12 Quick output confirms 37 Vitest, 31 native backend, 28 frontend and 61 Python tests passed (157 total); pip check reported no broken requirements. The initial PowerShell runner incorrectly reported FAIL; a later summary showed only production-build failing. That supports other groups being marked PASS in that run, but does not independently verify every integration test count. The user reported backend literal-type and frontend BigInt compiler errors, followed by a frontend tsconfig parse error. Final successful build after the encoding correction has not been supplied. Planned total: 251 tests, not a verified passing count. No new test execution is claimed in this documentation phase.

## Demonstration checklist

- Show README, architecture and ER diagram; explain trust boundaries and integer paise.
- Import the OpenAPI and Postman files, run a read-only request and a synthetic authenticated payment workflow; verify body and response contracts against live server.
- Demonstrate customer/finance role separation and one exact reversal; explain statement comparison limitations.
- Run Phase 12 Full mode with audit and record actual summary and failures, if any.
- Perform scratch restore drill and controlled dependency incident; preserve actual elapsed times and verification, not the template alone.
- Review known gaps: notification integration, export, production MFA, CI and deployment.

Acceptance for this documentation upgrade: files installed, links checked, diagrams render in GitHub, JSON files import, documentation matches local source and commands are reproducible. Full FinCore acceptance also requires successful runtime tests and the remaining assessment evidence.

## Source baseline

Reviewed archived source: Phase 1 workspace/README; Phase 2 Compose/app; Phase 3 ledger migrations; Phase 4 identity crypto and service; Phase 5 wallet service/validation; Phase 6 transfer; Phase 7 calculators and proxy; Phase 8 risk; Phase 9 frontend; Phase 10 provider/payment; Phase 11 schema/dispute/reconciliation; Phase 12 test scripts and guard. Local edits after package installation are not independently available. See [assessment mapping](assessment-map.md), [evidence index](../evidence/README.md) and [release policy](../governance/release-policy.md).
