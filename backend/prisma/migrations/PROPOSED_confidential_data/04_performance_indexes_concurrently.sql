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
