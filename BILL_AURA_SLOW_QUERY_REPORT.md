# BILL AURA — SLOW QUERY REPORT

**Phase:** 1 (Audit Only)  
**Database:** PostgreSQL 17.2  

---

## 1. Live `EXPLAIN (ANALYZE, BUFFERS)` Measurements

> **Note:** Network round-trip latency from the local environment to the PostgreSQL server was measured at **~114–124 ms per query**.

### Query 1: Accounts List (`companyId`, `deletedAt IS NULL`, `ORDER BY category`)
- **Origin:** `AccountsService` / Account list endpoints
- **SQL:**
  ```sql
  SELECT id, name, category, balance
  FROM accounts
  WHERE "companyId" = $1 AND "deletedAt" IS NULL
  ORDER BY category ASC
  LIMIT 50 OFFSET 0;
  ```
- **Plan:** `Limit -> Sort` (Planning: `2.259 ms`, Execution: `2.012 ms`, Round-trip: `124.19 ms`, Shared Hit: `5` blocks, Actual Rows: `24`).
- **Root Cause:** In-memory `Sort` node; no composite/partial index covering `("companyId", "category") WHERE "deletedAt" IS NULL`.

### Query 2: Accounts `ILIKE` Search (Dashboard `sumAccountBalance` / `paymentAccounts`)
- **Origin:** `DashboardService.sumAccountBalance()` (`backend/src/dashboard/dashboard.service.ts:50-65`) & `paymentAccounts()` (`L67-91`)
- **SQL Pattern:**
  ```sql
  SELECT balance FROM accounts
  WHERE "companyId" = $1 AND "isGroup" = false AND category = 'ASSET'
    AND (name ILIKE '%cash%' OR name ILIKE '%bank%' ...);
  ```
- **Plan:** `Seq Scan` on `accounts` (Planning: `0.988 ms`, Execution: `0.977 ms`, Round-trip: `117.70 ms`, Shared Hit: `5` blocks).
- **Root Cause:** `mode: 'insensitive'` (`ILIKE '%term%'`) with 12+ `OR` conditions forces sequential scans (`58,061` total `seq_scan`s recorded on `accounts` in `pg_stat_user_tables`).

### Query 3: Invoices List (`companyId`, `deletedAt IS NULL`, `ORDER BY date DESC`)
- **Origin:** `InvoicesService`
- **SQL:**
  ```sql
  SELECT id, "invoiceNo", status, "grandTotal", date
  FROM invoices
  WHERE "companyId" = $1 AND "deletedAt" IS NULL
  ORDER BY date DESC
  LIMIT 20 OFFSET 0;
  ```
- **Plan:** `Limit -> Sort` (Planning: `1.697 ms`, Execution: `0.384 ms`, Round-trip: `114.30 ms`, Shared Hit: `1` block).
- **Root Cause:** Missing composite/partial index on `("companyId", "date" DESC) WHERE "deletedAt" IS NULL`.

---

## 2. High-Frequency / High-Impact Application Query Patterns

1. **Dashboard 12-Month Chart Fan-Out (`backend/src/dashboard/dashboard.service.ts:182-217`):**
   - Executes **48 separate `aggregate()` queries** (12 months × 4 tables: `invoice`, `receipt`, `expense`, `transactionPayment`).
   - **Recommendation:** Replace with 4 single `DATE_TRUNC('month', date)` grouped SQL queries.
2. **Unbounded Invoice Number Polling (`backend/src/sales/invoices.service.ts:2705`):**
   - `while (await this.prisma.invoice.findFirst({ where: { companyId, invoiceNo: candidate } }))`
   - **Recommendation:** Query `MAX` or existing matching `invoiceNo`s in a single query, or use `DocumentSequence`.
3. **Sequential `findMany()` in Reports (`backend/src/reports/reports.service.ts:794-819`):**
   - 6 independent `findMany()` calls (`department`, `employee`, `expense`, `otherIncome`, `attendance`, `salarySlip`) executed sequentially without `select`.
   - **Recommendation:** Execute in `Promise.all()` with explicit `select` fields.
