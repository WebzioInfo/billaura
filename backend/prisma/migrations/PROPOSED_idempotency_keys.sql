-- ============================================================================
-- NOT APPLIED — PROPOSED IDEMPOTENCY KEYS TABLE FOR USER APPROVAL
-- Rollback: DROP TABLE IF EXISTS "public"."idempotency_keys";
-- ============================================================================

CREATE TABLE IF NOT EXISTS "public"."idempotency_keys" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "path" TEXT NOT NULL,
  "statusCode" INTEGER NOT NULL,
  "responseBody" JSONB NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "idempotency_keys_companyId_key_key"
ON "public"."idempotency_keys" ("companyId", "key");

CREATE INDEX IF NOT EXISTS "idempotency_keys_expiresAt_idx"
ON "public"."idempotency_keys" ("expiresAt");
