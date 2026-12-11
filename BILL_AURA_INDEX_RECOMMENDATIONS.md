# BILL AURA — INDEX RECOMMENDATIONS

**Phase:** 1 (Audit Only — Do Not Create Indexes Yet)  
**Database:** PostgreSQL 17.2  

---

## 1. Existing State Summary
- `schema.prisma` currently defines **125 `@@index(...)` directives** across **130 models**.
- `pg_stat_user_tables` shows high sequential scan counts on:
  - `accounts`: 58,061 seq scans (165 live rows)
  - `bank_accounts`: 26,909 seq scans (9 live rows)
  - `cash_accounts`: 15,447 seq scans (9 live rows)
  - `business_partners`: 8,789 seq scans (270 live rows)
  - `expense_categories`: 6,999 seq scans (77 live rows)
  - `journal_entries`: 6,946 seq scans (2,603 live rows)
  - `invoices`: 5,967 seq scans (296 live rows)
  - `journal_lines`: 5,328 seq scans (5,208 live rows)

---

## 2. Recommended Indexes (Prioritized)

> **Note on Partial vs. Composite Indexes:** For soft-deleted tables (`deletedAt IS NULL`), partial indexes (`WHERE "deletedAt" IS NULL`) are smaller and faster than full composite indexes including `"deletedAt"`. Since Prisma `schema.prisma` does not natively support `WHERE` clauses in `@@index` in all versions, partial indexes should be applied via custom SQL migrations using `CREATE INDEX CONCURRENTLY IF NOT EXISTS`.

| # | Table | Index Name | SQL Definition | Queries Improved | Type | Impact / Risk |
|---|---|---|---|---|---|---|
| 1 | `accounts` | `accounts_active_company_category_idx` | `CREATE INDEX CONCURRENTLY IF NOT EXISTS "accounts_active_company_category_idx" ON public.accounts ("companyId", "category") WHERE "deletedAt" IS NULL;` | Account lists, Chart of Accounts | Partial | High read / Low write |
| 2 | `invoices` | `invoices_active_company_date_idx` | `CREATE INDEX CONCURRENTLY IF NOT EXISTS "invoices_active_company_date_idx" ON public.invoices ("companyId", "date" DESC) WHERE "deletedAt" IS NULL;` | Invoice list, Dashboard summary | Partial | High read / Low write |
| 3 | `journal_entries` | `journal_entries_active_company_date_idx` | `CREATE INDEX CONCURRENTLY IF NOT EXISTS "journal_entries_active_company_date_idx" ON public.journal_entries ("companyId", "date" DESC) WHERE "deletedAt" IS NULL;` | Journal Vouchers list, Ledger | Partial | High read / Low write |
| 4 | `expenses` | `expenses_active_company_date_idx` | `CREATE INDEX CONCURRENTLY IF NOT EXISTS "expenses_active_company_date_idx" ON public.expenses ("companyId", "date" DESC) WHERE "deletedAt" IS NULL;` | Expenses list, Dashboard summary | Partial | High read / Low write |
| 5 | `business_partners` | `business_partners_active_company_type_name_idx` | `CREATE INDEX CONCURRENTLY IF NOT EXISTS "business_partners_active_company_type_name_idx" ON public.business_partners ("companyId", "bpType", "name" ASC) WHERE "deletedAt" IS NULL;` | Customer/Vendor lists | Partial | High read / Low write |
| 6 | `bank_transactions` | `bank_transactions_active_company_date_idx` | `CREATE INDEX CONCURRENTLY IF NOT EXISTS "bank_transactions_active_company_date_idx" ON public.bank_transactions ("companyId", "date" DESC) WHERE "deletedAt" IS NULL;` | Banking transactions list | Partial | Medium-High read / Low write |
| 7 | `accounts` | `accounts_name_trgm_idx` | `CREATE INDEX CONCURRENTLY IF NOT EXISTS "accounts_name_trgm_idx" ON public.accounts USING gin ("name" gin_trgm_ops);` (requires `pg_trgm`) | `ILIKE '%term%'` searches on `accounts` | GIN Trigram | Medium read / Medium write |
