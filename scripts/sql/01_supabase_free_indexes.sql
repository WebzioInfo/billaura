-- UNAPPLIED MIGRATION / INDEX PROPOSALS FOR SUPABASE FREE PLAN
-- STATUS: HEURISTIC, UNVERIFIED (EXPLAIN ANALYZE BUFFERS not yet run on live DB).
-- Location: scripts/sql/ (outside prisma/migrations and any auto-applied folder).
-- Apply ONLY after taking a backup and testing on a restored copy.
-- Run with DIRECT_URL (session pooler / port 5432), NEVER inside a transaction block.

-- 1. Invoices
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_invoices_company_deleted_date
  ON "invoices" ("companyId", "deletedAt", "date" DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_invoices_company_status_date
  ON "invoices" ("companyId", "status", "date" DESC)
  WHERE "deletedAt" IS NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_invoices_company_partner
  ON "invoices" ("companyId", "businessPartnerId")
  WHERE "deletedAt" IS NULL;

-- 2. Purchases
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_purchases_company_deleted_date
  ON "purchases" ("companyId", "deletedAt", "date" DESC);

-- 3. Expenses
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_expenses_company_deleted_date
  ON "expenses" ("companyId", "deletedAt", "date" DESC);

-- 4. Journal Entries
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_journal_entries_company_date
  ON "journal_entries" ("companyId", "date" DESC);

-- 5. Receipts
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_receipts_company_deleted_date
  ON "receipts" ("companyId", "deletedAt", "date" DESC);

-- 6. Business Partners & Products (for async type-ahead search)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_partners_company_deleted_name
  ON "business_partners" ("companyId", "deletedAt", "name");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_company_deleted_name
  ON "products" ("companyId", "deletedAt", "name");

-- ROLLBACK:
-- DROP INDEX CONCURRENTLY IF EXISTS idx_invoices_company_deleted_date;
-- DROP INDEX CONCURRENTLY IF EXISTS idx_invoices_company_status_date;
-- DROP INDEX CONCURRENTLY IF EXISTS idx_invoices_company_partner;
-- DROP INDEX CONCURRENTLY IF EXISTS idx_purchases_company_deleted_date;
-- DROP INDEX CONCURRENTLY IF EXISTS idx_expenses_company_deleted_date;
-- DROP INDEX CONCURRENTLY IF EXISTS idx_journal_entries_company_date;
-- DROP INDEX CONCURRENTLY IF EXISTS idx_receipts_company_deleted_date;
-- DROP INDEX CONCURRENTLY IF EXISTS idx_partners_company_deleted_name;
-- DROP INDEX CONCURRENTLY IF EXISTS idx_products_company_deleted_name;
