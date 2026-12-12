-- ============================================================================
-- NOT APPLIED — PROPOSED PERFORMANCE INDEXES (CONCURRENTLY)
-- Run outside a transaction block using DIRECT_URL.
-- ============================================================================

CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_invoices_company_tax_class"
  ON "invoices" ("companyId", "taxClassification")
  WHERE "taxClassification" = 'UNCLASSIFIED';

CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_purchases_company_tax_class"
  ON "purchases" ("companyId", "taxClassification")
  WHERE "taxClassification" = 'UNCLASSIFIED';

CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_expenses_company_tax_class"
  ON "expenses" ("companyId", "taxClassification")
  WHERE "taxClassification" = 'UNCLASSIFIED';

CREATE INDEX CONCURRENTLY IF NOT EXISTS "accounts_companyId_deletedAt_idx"
  ON "accounts" ("companyId", "deletedAt");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "document_templates_companyId_docType_idx"
  ON "document_templates" ("companyId", "docType");

-- Rollback (NOT APPLIED):
-- DROP INDEX CONCURRENTLY IF EXISTS "accounts_companyId_deletedAt_idx";
-- DROP INDEX CONCURRENTLY IF EXISTS "document_templates_companyId_docType_idx";
