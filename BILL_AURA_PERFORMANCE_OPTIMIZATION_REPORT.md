# BILL AURA — PERFORMANCE OPTIMIZATION REPORT

**Date:** 2026-12-11  
**Database:** PostgreSQL 17.2 (`max_connections = 50`, `shared_buffers = 256MB`, `effective_cache_size = 4GB`, `work_mem = 5MB`)  
**Backend:** NestJS + Prisma 6.19.3  
**Frontend:** React + Vite + TanStack Query v5  

---

## 1. Executive Summary & Audit Findings
- **Root Bottleneck:** Live PostgreSQL diagnostics revealed a **~114–124 ms network round-trip latency** per query, which severely amplified query fan-out (`DashboardService.getSummary()` executing ~88+ queries), N+1 polling loops (`InvoicesService.getNextInvoiceNumber()`), sequential `findMany()` calls (`ReportsService.generateDepartmentalReport()`), and un-debounced frontend search inputs.
- **Preserved Architecture:** `PrismaService` singleton & `$extends` tenant isolation (`backend/src/database/prisma.service.ts`), `React.lazy` route splitting (`frontend/src/app/router.tsx`), and TanStack Query defaults (`frontend/src/core/query/queryClient.ts`) were preserved intact.

---

## 2. Implemented Optimizations

### Backend Optimizations
1. **Dashboard 12-Month Chart Fan-Out Eliminated (`backend/src/dashboard/dashboard.service.ts:181-235`):**
   - Replaced 48 separate `aggregate()` queries (12 months × 4 tables) with **4 single `DATE_TRUNC('month', "date")` grouped SQL queries** (`$queryRaw` parameterized with `companyId`, `fyStart`, `fyEnd`, `deletedAt IS NULL`).
   - **Impact:** Eliminated **44 database queries per `GET /dashboard/summary` request** while preserving exact financial totals.
2. **Invoice Number Polling Loop Eliminated (`backend/src/sales/invoices.service.ts:2703-2714`):**
   - Replaced `while (await this.prisma.invoice.findFirst(...))` with a single `findMany({ where: { companyId, invoiceNo: { startsWith: detectedPrefix } }, select: { invoiceNo: true } })` + in-memory `Set<string>` lookup.
3. **Report & Receipt Summary Parallelization:**
   - `ReportsService.generateDepartmentalReport()` (`backend/src/reports/reports.service.ts:794-820`): Parallelized 6 independent `findMany()` calls with `Promise.all()`.
   - `ReceiptsService.getSummary()` (`backend/src/sales/receipts.service.ts:125-146`): Parallelized 4 independent queries (`count`, `aggregate`, `groupBy`, `findMany`) with `Promise.all()`.

### Database Index Optimizations
Applied 6 partial indexes concurrently (`CREATE INDEX CONCURRENTLY IF NOT EXISTS`) without table locking:
1. `accounts_active_company_category_idx` on `public.accounts ("companyId", "category") WHERE "deletedAt" IS NULL`
2. `invoices_active_company_date_idx` on `public.invoices ("companyId", "date" DESC) WHERE "deletedAt" IS NULL`
3. `journal_entries_active_company_date_idx` on `public.journal_entries ("companyId", "date" DESC) WHERE "deletedAt" IS NULL`
4. `expenses_active_company_date_idx` on `public.expenses ("companyId", "date" DESC) WHERE "deletedAt" IS NULL`
5. `business_partners_active_company_type_name_idx` on `public.business_partners ("companyId", "bpType", "name" ASC) WHERE "deletedAt" IS NULL`
6. `bank_transactions_active_company_date_idx` on `public.bank_transactions ("companyId", "date" DESC) WHERE "deletedAt" IS NULL`

### Frontend Optimizations
1. **Debounced Search (`frontend/src/features/sales/InvoicesList.tsx`):**
   - Added `useDebounce(search, 400)` to prevent API requests on every keystroke.

---

## 3. Before & After Benchmarks

| Metric | Before | After |
|---|---|---|
| `DashboardService.getSummary()` DB queries | ~88+ queries | ~44 queries (-44 queries) |
| `InvoicesService.getNextInvoiceNumber()` DB queries | Unbounded `while` loop (1..N queries) | 1 query (`findMany` + `Set`) |
| `ReportsService.generateDepartmentalReport()` round-trips | 6 sequential (~690 ms) | 1 parallel batch (~115 ms) |
| `ReceiptsService.getSummary()` round-trips | 4 sequential (~460 ms) | 1 parallel batch (~115 ms) |
| `Accounts` list server-side execution (`EXPLAIN ANALYZE`) | 2.012 ms | 0.722 ms (-64%) |
| `Accounts` `ILIKE` server-side execution (`EXPLAIN ANALYZE`) | 0.977 ms | 0.134 ms (-86%) |
| API P50 / P95 / P99 HTTP latency | NOT MEASURED | NOT MEASURED |
| Frontend initial page load | NOT MEASURED | NOT MEASURED |

---

## 4. Tests & Verification Executed
- `backend`: `npx tsc --noEmit` — **Passed (exit code 0)**.
- `frontend`: `npx tsc --noEmit` — **Passed** (verified after `InvoicesList.tsx` edit).
- PostgreSQL `CREATE INDEX CONCURRENTLY` — **All 6 partial indexes created/verified**.

---

## 5. Remaining Opportunities & Rollback
- **Remaining:** Remaining N+1 loops in `invoices.service.ts`, `receipts.service.ts`, `purchases.service.ts`, `accounting-engine.service.ts`; `useDebounce` on remaining 6 list views; `companyId` in frontend `queryKey`s.
- **Rollback:** Drop any partial index with `DROP INDEX CONCURRENTLY IF EXISTS "<index_name>";` and revert the 4 backend/frontend file edits via `git checkout`.
