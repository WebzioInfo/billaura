-- ============================================================================
-- NOT APPLIED — PROPOSED ADDITIVE MIGRATION (PHASE A - STEP 1)
-- Purpose: Add ConfidentialityLevel and TaxClassification enums and columns
--          to existing commercial/accounting tables with safe defaults.
-- Zero Data Loss: No existing column is dropped, renamed, or narrowed.
-- ============================================================================

DO $$ BEGIN
  CREATE TYPE "ConfidentialityLevel" AS ENUM ('NONE', 'RESTRICTED', 'CONFIDENTIAL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "TaxClassification" AS ENUM ('UNCLASSIFIED', 'GST_TAXABLE', 'GST_EXEMPT', 'NIL_RATED', 'ZERO_RATED', 'NON_GST', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "business_partners"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE';

ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE';

ALTER TABLE "invoices"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "taxClassification" "TaxClassification" NOT NULL DEFAULT 'UNCLASSIFIED';

ALTER TABLE "purchases"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "taxClassification" "TaxClassification" NOT NULL DEFAULT 'UNCLASSIFIED';

ALTER TABLE "expenses"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "taxClassification" "TaxClassification" NOT NULL DEFAULT 'UNCLASSIFIED';

ALTER TABLE "journal_entries"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE';

-- ============================================================================
-- VERIFICATION QUERIES (compare against row_counts_before.txt)
-- ============================================================================
-- 1. Row counts & money-column checksums:
-- SELECT COUNT(*) AS invoice_count, COALESCE(SUM("grandTotal"), 0) AS invoice_sum FROM "invoices";
-- SELECT COUNT(*) AS purchase_count, COALESCE(SUM("grandTotal"), 0) AS purchase_sum FROM "purchases";
-- SELECT COUNT(*) AS expense_count, COALESCE(SUM("totalAmount"), 0) AS expense_sum FROM "expenses";
--
-- 2. NULL checks on new columns (must all be 0):
-- SELECT COUNT(*) FROM "invoices" WHERE "confidentialityLevel" IS NULL OR "taxClassification" IS NULL;
-- SELECT COUNT(*) FROM "purchases" WHERE "confidentialityLevel" IS NULL OR "taxClassification" IS NULL;
-- SELECT COUNT(*) FROM "expenses" WHERE "confidentialityLevel" IS NULL OR "taxClassification" IS NULL;
--
-- 3. Counts per classification & confidentiality value:
-- SELECT "taxClassification", "confidentialityLevel", COUNT(*) FROM "invoices" GROUP BY 1, 2;
-- SELECT "taxClassification", "confidentialityLevel", COUNT(*) FROM "purchases" GROUP BY 1, 2;
-- SELECT "taxClassification", "confidentialityLevel", COUNT(*) FROM "expenses" GROUP BY 1, 2;

-- ============================================================================
-- ROLLBACK SQL
-- WARNING: Running rollback AFTER new records have been created with
--          non-default confidentialityLevel or taxClassification will
--          permanently lose those column values.
-- ============================================================================
-- ALTER TABLE "journal_entries" DROP COLUMN IF EXISTS "confidentialityLevel";
-- ALTER TABLE "expenses" DROP COLUMN IF EXISTS "taxClassification", DROP COLUMN IF EXISTS "confidentialityLevel";
-- ALTER TABLE "purchases" DROP COLUMN IF EXISTS "taxClassification", DROP COLUMN IF EXISTS "confidentialityLevel";
-- ALTER TABLE "invoices" DROP COLUMN IF EXISTS "taxClassification", DROP COLUMN IF EXISTS "confidentialityLevel";
-- ALTER TABLE "products" DROP COLUMN IF EXISTS "confidentialityLevel";
-- ALTER TABLE "business_partners" DROP COLUMN IF EXISTS "confidentialityLevel";
-- DROP TYPE IF EXISTS "TaxClassification";
-- DROP TYPE IF EXISTS "ConfidentialityLevel";
