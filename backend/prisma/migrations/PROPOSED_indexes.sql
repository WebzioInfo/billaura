-- ============================================================================
-- NOT APPLIED — PROPOSED NON-DESTRUCTIVE INDEX MIGRATION FOR USER APPROVAL
-- Run manually against staging/production during a maintenance window.
-- Rollback: DROP INDEX CONCURRENTLY IF EXISTS <index_name>;
-- ============================================================================

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_accounts_companyid_deletedat_category
ON "public"."accounts" ("companyId", "deletedAt", "category");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_business_partners_company_bptype_deleted
ON "public"."business_partners" ("companyId", "bpType", "deletedAt");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_expenses_company_deleted_date_desc
ON "public"."expenses" ("companyId", "deletedAt", "date" DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_receipt_allocations_invoiceId
ON "public"."receipt_allocations" ("invoiceId");
