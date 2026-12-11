# BILL AURA — OPTIMIZATION ROADMAP

**Phase:** 1 (Audit Only — Pending Approval for Phase 2)

---

## Recommended Implementation Order

### Batch 1: Dashboard & Critical Bottlenecks (Highest Impact, Low Risk)
1. **Collapse 48-query chart loop in `DashboardService.getSummary()`** into 4 `DATE_TRUNC('month', date)` grouped SQL queries.
2. **Fix `getNextInvoiceNumber()`** in `invoices.service.ts` (replace `while` polling loop with single-query lookup).
3. **Parallelize `ReportsService.generateDepartmentalReport()`** and `ReceiptsService.getSummary()` using `Promise.all()` + explicit `select`.

### Batch 2: Database Indexes (High Impact, Low Risk)
1. Apply partial indexes via `CREATE INDEX CONCURRENTLY IF NOT EXISTS` for `accounts`, `invoices`, `journal_entries`, `expenses`, `business_partners`, and `bank_transactions` (`WHERE "deletedAt" IS NULL`).
2. Verify each index with `EXPLAIN (ANALYZE, BUFFERS)`.

### Batch 3: N+1 Loop Elimination & `select` Optimization (High Impact, Medium Effort)
1. Batch-fetch lookups and use `createMany` / `updateMany` in `invoices.service.ts`, `receipts.service.ts`, `purchases.service.ts`, `purchase-payments.service.ts`, and `accounting-engine.service.ts`.
2. Add explicit `select` clauses to `findMany()` calls in `receipts.service.ts`, `other-incomes.service.ts`, `bom.service.ts`, `accounts.service.ts`, `payments.service.ts`, and `hr.service.ts`.

### Batch 4: Frontend Debouncing, Pagination & Tenant Keys (Medium-High Impact, Low Risk)
1. Add `useDebounce` to search inputs in `InvoicesList`, `CreditNotesList`, `QuotationsList`, `ReceiptsList`, `SalesOrdersList`, `JournalVouchersList`, and `LedgerInquiry`.
2. Fix `InventoryAdjustmentsList` hardcoded `page: 1` and reduce `limit: 1000`–`2000` over-fetching.
3. Add `companyId` to TanStack `queryKey`s.
