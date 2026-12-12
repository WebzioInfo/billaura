-- ============================================================================
-- NOT APPLIED — PROPOSED ADDITIVE MIGRATION (PHASE A - STEP 2)
-- Purpose: Create company-scoped security, step-up verification, and
--          hash-chained SecurityAuditLog tables.
-- ============================================================================

CREATE TABLE IF NOT EXISTS "security_policies" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "requiredActions" JSONB NOT NULL DEFAULT '[]',
  "maxFailedAttempts" INTEGER NOT NULL DEFAULT 5,
  "lockoutMinutes" INTEGER NOT NULL DEFAULT 15,
  "stepUpTtlSeconds" INTEGER NOT NULL DEFAULT 300,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "security_policies_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "security_policies_companyId_key" ON "security_policies"("companyId");
CREATE INDEX IF NOT EXISTS "security_policies_companyId_idx" ON "security_policies"("companyId");

CREATE TABLE IF NOT EXISTS "user_verification_secrets" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "secretHash" TEXT NOT NULL,
  "algorithm" TEXT NOT NULL DEFAULT 'bcrypt',
  "failedCount" INTEGER NOT NULL DEFAULT 0,
  "lockedUntil" TIMESTAMP(3),
  "rotatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_verification_secrets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "user_verification_secrets_companyId_userId_key" ON "user_verification_secrets"("companyId", "userId");
CREATE INDEX IF NOT EXISTS "user_verification_secrets_companyId_idx" ON "user_verification_secrets"("companyId");

CREATE TABLE IF NOT EXISTS "verification_attempts" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "userId" TEXT,
  "actionScope" TEXT NOT NULL,
  "success" BOOLEAN NOT NULL,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "verification_attempts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "verification_attempts_companyId_createdAt_idx" ON "verification_attempts"("companyId", "createdAt");
CREATE INDEX IF NOT EXISTS "verification_attempts_companyId_userId_createdAt_idx" ON "verification_attempts"("companyId", "userId", "createdAt");

CREATE TABLE IF NOT EXISTS "security_audit_logs" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "seq" INTEGER NOT NULL,
  "userId" TEXT,
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT,
  "previousValues" JSONB,
  "newValues" JSONB,
  "verificationStatus" TEXT NOT NULL DEFAULT 'NONE',
  "reason" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "prevHash" TEXT,
  "rowHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "security_audit_logs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "security_audit_logs_companyId_seq_key" ON "security_audit_logs"("companyId", "seq");
CREATE INDEX IF NOT EXISTS "security_audit_logs_companyId_createdAt_idx" ON "security_audit_logs"("companyId", "createdAt");
CREATE INDEX IF NOT EXISTS "security_audit_logs_companyId_entityType_entityId_idx" ON "security_audit_logs"("companyId", "entityType", "entityId");

CREATE TABLE IF NOT EXISTS "confidential_access_grants" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "roleId" TEXT,
  "userId" TEXT,
  "maxLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE',
  "fieldGroups" JSONB NOT NULL DEFAULT '[]',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "confidential_access_grants_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "confidential_access_grants_companyId_roleId_idx" ON "confidential_access_grants"("companyId", "roleId");
CREATE INDEX IF NOT EXISTS "confidential_access_grants_companyId_userId_idx" ON "confidential_access_grants"("companyId", "userId");

-- ============================================================================
-- ROLLBACK SQL
-- ============================================================================
-- DROP TABLE IF EXISTS "confidential_access_grants";
-- DROP TABLE IF EXISTS "security_audit_logs";
-- DROP TABLE IF EXISTS "verification_attempts";
-- DROP TABLE IF EXISTS "user_verification_secrets";
-- DROP TABLE IF EXISTS "security_policies";
