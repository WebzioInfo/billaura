-- ============================================================================
-- 04-verify.sql (READ-ONLY)
-- Run against BOTH SRC_URL and DST_URL and diff the outputs.
-- ============================================================================

-- 1. Exact row count per table in public
SELECT tablename, (xpath('/row/cnt/text()', xml_table))[1]::text::int AS row_count
FROM (
  SELECT tablename, query_to_xml(format('SELECT count(*) AS cnt FROM public.%I', tablename), false, true, '') AS xml_table
  FROM pg_tables
  WHERE schemaname = 'public'
) t
ORDER BY tablename;

-- 2. Money & ledger checksums (overall + per companyId)
SELECT 'invoices_overall' AS check_name, COALESCE(SUM("grandTotal"), 0)::numeric(18,2) AS total FROM public.invoices WHERE "deletedAt" IS NULL
UNION ALL
SELECT 'receipts_overall', COALESCE(SUM("amount"), 0)::numeric(18,2) FROM public.receipts WHERE "deletedAt" IS NULL
UNION ALL
SELECT 'expenses_overall', COALESCE(SUM("totalAmount"), 0)::numeric(18,2) FROM public.expenses WHERE "deletedAt" IS NULL
UNION ALL
SELECT 'purchases_overall', COALESCE(SUM("grandTotal"), 0)::numeric(18,2) FROM public.purchases WHERE "deletedAt" IS NULL
UNION ALL
SELECT 'tx_payments_overall', COALESCE(SUM("amount"), 0)::numeric(18,2) FROM public.transaction_payments WHERE "deletedAt" IS NULL
UNION ALL
SELECT 'journal_debit_overall', COALESCE(SUM("debit"), 0)::numeric(18,2) FROM public.journal_lines
UNION ALL
SELECT 'journal_credit_overall', COALESCE(SUM("credit"), 0)::numeric(18,2) FROM public.journal_lines;

SELECT "companyId", COALESCE(SUM("grandTotal"), 0)::numeric(18,2) AS invoices_total
FROM public.invoices WHERE "deletedAt" IS NULL GROUP BY "companyId" ORDER BY "companyId";

-- 3. Soft-deleted row counts
SELECT 'invoices_deleted' AS table_name, count(*) AS deleted_count FROM public.invoices WHERE "deletedAt" IS NOT NULL
UNION ALL SELECT 'receipts_deleted', count(*) FROM public.receipts WHERE "deletedAt" IS NOT NULL
UNION ALL SELECT 'expenses_deleted', count(*) FROM public.expenses WHERE "deletedAt" IS NOT NULL
UNION ALL SELECT 'purchases_deleted', count(*) FROM public.purchases WHERE "deletedAt" IS NOT NULL;

-- 4. Enums, indexes, constraints, sequences
SELECT t.typname, e.enumlabel FROM pg_type t JOIN pg_enum e ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' ORDER BY 1, e.enumsortorder;
SELECT tablename, indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1, 2;
SELECT sequence_name FROM information_schema.sequences WHERE sequence_schema = 'public' ORDER BY 1;
