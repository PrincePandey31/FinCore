# Phase 4 — Assessment 04: Financial identity and authorization

## Scope

JWT sessions with opaque rotating refresh credentials, scrypt password hashes, simulated MFA, server-side roles and ownership, password/MFA step-up, and one-time transfer intent confirmations. Source schema preserves all Phase 3 entities and adds IdentityUser, AuthSession, RefreshCredential, MfaChallenge, TransferConfirmation, AuthRateBucket. Database migration adds foreign keys, uniqueness and check constraints; audit uses the existing append-only AuditEvent table.

## Design decisions

Access JWT expires after five minutes; current user/session checked on each protected request. Refresh credentials are stored only as hashes; row locks serialize rotation, logout and confirmation consumption. Replayed refresh commits revocation before returning 401. Failed MFA attempts also commit before returning 401. Registration never grants staff roles or claims a pre-existing profile. Operations audit access is limited to operations analyst and platform admin; wallet access requires exact customer ownership. A confirmation binds a canonical transfer intent to a specific session, with expiry and atomic consumption. The Phase 6 transfer transaction must use the consumption helper before posting and implement balance and concurrency controls. No financial funds are moved here.

## Evidence to collect (actual results only)

- Successful Prisma validation, 3 migrations applied, 6 new tables.
- API status for registration, login challenge, MFA completion, protected me, refresh/replay, ownership denial, staff audit, reauthentication and confirmation.
- 5 unit and 10 identity integration tests; 22 prior backend tests; build and dependency audit.
- Redact credentials, OTPs, tokens, secret keys and database URL in all screenshots. Save evidence under docs/evidence; link commit and PR.

## Limitations

MFA is simulation, not a real second factor: OTP is returned to local caller only when explicitly enabled, API binds to loopback and production startup refuses simulation. No real funds, email verification, account recovery, wallet creation APIs, frontend login or production deployment. Local CLI may provision synthetic roles and empty wallets for demonstration. Full role-specific operations, payment authorization and infrastructure hardening are future work. Tests must be run on learner's environment before marking assessment complete.
