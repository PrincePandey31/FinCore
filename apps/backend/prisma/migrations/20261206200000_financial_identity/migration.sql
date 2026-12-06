BEGIN;
CREATE TYPE "IdentityRole" AS ENUM ('CUSTOMER','SUPPORT_AGENT','OPERATIONS_ANALYST','FINANCE_ADMIN','PLATFORM_ADMIN');
CREATE TYPE "MfaPurpose" AS ENUM ('LOGIN','REAUTH');
CREATE TABLE "IdentityUser" (
  "id" UUID PRIMARY KEY, "email" TEXT NOT NULL, "passwordHash" TEXT NOT NULL,
  "role" "IdentityRole" NOT NULL DEFAULT 'CUSTOMER', "customerId" UUID,
  "disabled" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IdentityUser_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT identity_role_customer CHECK (("role" = 'CUSTOMER') = ("customerId" IS NOT NULL)),
  CONSTRAINT identity_email_normalized CHECK ("email" = lower(btrim("email")) AND length("email") BETWEEN 3 AND 254),
  CONSTRAINT identity_password_format CHECK ("passwordHash" ~ '^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$')
);
CREATE UNIQUE INDEX "IdentityUser_email_key" ON "IdentityUser"("email");
CREATE UNIQUE INDEX "IdentityUser_customerId_key" ON "IdentityUser"("customerId");
CREATE TABLE "AuthSession" (
  "id" UUID PRIMARY KEY, "userId" UUID NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3), "reauthenticatedUntil" TIMESTAMP(3),
  CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "IdentityUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT session_expiry CHECK ("expiresAt" > "createdAt"),
  CONSTRAINT session_reauth_expiry CHECK ("reauthenticatedUntil" IS NULL OR "reauthenticatedUntil" <= "expiresAt")
);
CREATE INDEX "AuthSession_userId_revokedAt_idx" ON "AuthSession"("userId","revokedAt");
CREATE TABLE "RefreshCredential" (
  "id" UUID PRIMARY KEY, "sessionId" UUID NOT NULL, "tokenHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "usedAt" TIMESTAMP(3),
  CONSTRAINT "RefreshCredential_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AuthSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT refresh_hash_format CHECK ("tokenHash" ~ '^[0-9a-f]{64}$')
);
CREATE UNIQUE INDEX "RefreshCredential_tokenHash_key" ON "RefreshCredential"("tokenHash");
CREATE INDEX "RefreshCredential_sessionId_idx" ON "RefreshCredential"("sessionId");
CREATE TABLE "MfaChallenge" (
  "id" UUID PRIMARY KEY, "userId" UUID NOT NULL, "sessionId" UUID, "purpose" "MfaPurpose" NOT NULL,
  "codeHash" TEXT NOT NULL, "attempts" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL, "consumedAt" TIMESTAMP(3),
  CONSTRAINT "MfaChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "IdentityUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "MfaChallenge_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AuthSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT mfa_purpose_session CHECK (("purpose" = 'LOGIN') = ("sessionId" IS NULL)),
  CONSTRAINT mfa_attempts CHECK ("attempts" BETWEEN 0 AND 5),
  CONSTRAINT mfa_expiry CHECK ("expiresAt" > "createdAt"),
  CONSTRAINT mfa_hash CHECK ("codeHash" ~ '^[0-9a-f]{64}$')
);
CREATE INDEX "MfaChallenge_userId_expiresAt_idx" ON "MfaChallenge"("userId","expiresAt");
CREATE TABLE "TransferConfirmation" (
  "id" UUID PRIMARY KEY, "sessionId" UUID NOT NULL, "intentHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "expiresAt" TIMESTAMP(3) NOT NULL, "consumedAt" TIMESTAMP(3),
  CONSTRAINT "TransferConfirmation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AuthSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT confirmation_expiry CHECK ("expiresAt" > "createdAt"),
  CONSTRAINT confirmation_hash CHECK ("intentHash" ~ '^[0-9a-f]{64}$')
);
CREATE INDEX "TransferConfirmation_sessionId_expiresAt_idx" ON "TransferConfirmation"("sessionId","expiresAt");
CREATE TABLE "AuthRateBucket" (
  "key" TEXT PRIMARY KEY, "count" INTEGER NOT NULL DEFAULT 1, "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT auth_rate_positive CHECK ("count" > 0)
);
CREATE INDEX "AuthRateBucket_expiresAt_idx" ON "AuthRateBucket"("expiresAt");
COMMIT;
