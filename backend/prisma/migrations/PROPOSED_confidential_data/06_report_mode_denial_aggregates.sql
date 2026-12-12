-- ============================================================================
-- NOT APPLIED — PROPOSED REPORT-MODE DENIAL AGGREGATES (F6)
-- Purpose: Durable storage for CONFIDENTIAL_ENFORCEMENT=report would-be denials.
-- ============================================================================

CREATE TABLE IF NOT EXISTS "security_report_denials" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "route" TEXT NOT NULL,
  "roleName" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 1,
  "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "security_report_denials_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "security_report_denials_company_route_role_key"
  ON "security_report_denials"("companyId", "route", "roleName");

-- VERIFICATION SQL:
-- SELECT COUNT(*) FROM "security_report_denials";
--
-- ROLLBACK SQL:
-- DROP TABLE IF EXISTS "security_report_denials";
