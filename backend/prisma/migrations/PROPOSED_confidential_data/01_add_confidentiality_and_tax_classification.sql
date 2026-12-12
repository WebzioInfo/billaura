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
  CREATE TYPE "TaxClassification" AS ENUM ('GST_TAXABLE', 'GST_EXEMPT', 'NIL_RATED', 'ZERO_RATED', 'NON_GST', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "business_partners"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE';

ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE';

ALTER TABLE "invoices"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "taxClassification" "TaxClassification" NOT NULL DEFAULT 'GST_TAXABLE';

ALTER TABLE "purchases"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "taxClassification" "TaxClassification" NOT NULL DEFAULT 'GST_TAXABLE';

ALTER TABLE "expenses"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "taxClassification" "TaxClassification" NOT NULL DEFAULT 'GST_TAXABLE';

ALTER TABLE "journal_entries"
  ADD COLUMN IF NOT EXISTS "confidentialityLevel" "ConfidentialityLevel" NOT NULL DEFAULT 'NONE';

-- ============================================================================
-- IDEMPOTENT BACKFILL (derived ONLY from existing GST data; never from payment method)
-- ============================================================================
UPDATE "invoices"
SET "taxClassification" = 'NON_GST'
WHERE "taxClassification" = 'GST_TAXABLE'
  AND COALESCE("cgstAmount", 0) = 0
  AND COALESCE("sgstAmount", 0) = 0
  AND COALESCE("igstAmount", 0) = 0
  AND "invoiceType"::text = 'BILL_OF_SUPPLY';

-- ============================================================================
-- VERIFICATION QUERIES (compare against row_counts_before.txt)
-- ============================================================================
-- SELECT COUNT(*) AS invoice_count, COALESCE(SUM("grandTotal"), 0) AS invoice_sum FROM "invoices";
-- SELECT COUNT(*) AS purchase_count, COALESCE(SUM("grandTotal"), 0) AS purchase_sum FROM "purchases";
-- SELECT COUNT(*) AS expense_count, COALESCE(SUM("totalAmount"), 0) AS expense_sum FROM "expenses";

-- ============================================================================
-- ROLLBACK SQL (run only if reverting Phase A)
-- ============================================================================
-- ALTER TABLE "journal_entries" DROP COLUMN IF EXISTS "confidentialityLevel";
-- ALTER TABLE "expenses" DROP COLUMN IF EXISTS "taxClassification", DROP COLUMN IF EXISTS "confidentialityLevel";
-- ALTER TABLE "purchases" DROP COLUMN IF EXISTS "taxClassification", DROP COLUMN IF EXISTS "confidentialityLevel";
-- ALTER TABLE "invoices" DROP COLUMN IF EXISTS "taxClassification", DROP COLUMN IF EXISTS "confidentialityLevel";
-- ALTER TABLE "products" DROP COLUMN IF EXISTS "confidentialityLevel";
-- ALTER TABLE "business_partners" DROP COLUMN IF EXISTS "confidentialityLevel";
-- DROP TYPE IF EXISTS "TaxClassification";
-- DROP TYPE IF EXISTS "ConfidentialityLevel";
