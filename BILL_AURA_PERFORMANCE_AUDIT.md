# BILL AURA — COMPLETE PERFORMANCE AUDIT REPORT

**Phase:** 1 (Audit Only — No Code or Schema Changes Made)  
**Date:** 2026-12-11  
**Database:** PostgreSQL 17.2 (`max_connections = 50`, `shared_buffers = 256MB`, `effective_cache_size = 4GB`, `work_mem = 5MB`)  
**Backend:** NestJS + Prisma 6.19.3  
**Frontend:** React + Vite + TanStack Query v5  

---

## 1. Executive Summary

The Bill Aura application has a solid architectural foundation: `PrismaService` uses a singleton `PrismaClient` with `$extends` for automatic `companyId` tenant isolation, `React.lazy` is used for all route-level code splitting, and TanStack Query is configured with `staleTime: 30_000` and `refetchOnWindowFocus: false`.

However, **live PostgreSQL diagnostics** reveal a **~115 ms network round-trip latency** per query to the remote database, which severely amplifies:
1. **Query Fan-Out:** `DashboardService.getSummary()` executes **~88+ database queries** per request (48 for the 12-month chart alone).
2. **N+1 Query Loops:** Sequential `for` and `while` loops awaiting `prisma.*` / `tx.*` calls in `invoices.service.ts`, `receipts.service.ts`, `purchases.service.ts`, `accounting-engine.service.ts`, and `hr-masters.service.ts`.
3. **Sequential Scans:** High `seq_scan` counts on `accounts` (58,061), `bank_accounts` (26,909), `cash_accounts` (15,447), `business_partners` (8,789), `journal_entries` (6,946), `invoices` (5,967), and `journal_lines` (5,328), driven by `ILIKE` (`mode: 'insensitive'`) searches and missing composite/partial indexes.
4. **Frontend Over-fetching & Un-debounced Search:** List views trigger API calls on every keystroke, and forms fetch `limit: 1000`–`2000` records without virtualization.

---

## 2. Prioritized Findings

### CRITICAL
| ID | Area | Finding | File / Location |
|---|---|---|---|
| C1 | Dashboard | `getSummary()` fires ~88+ queries per request (48 sequential-month aggregate queries + ~40 summary/list queries), risking `max_connections = 50` saturation. | `backend/src/dashboard/dashboard.service.ts` (L181–260) |
| C2 | Sales / Invoices | `getNextInvoiceNumber()` uses an unbounded `while (await this.prisma.invoice.findFirst(...))` polling loop (~115ms per iteration). | `backend/src/sales/invoices.service.ts` (L2705) |

### HIGH
| ID | Area | Finding | File / Location |
|---|---|---|---|
| H1 | Backend N+1 | `for` loops awaiting `prisma`/`tx` per item/allocation/journal line in `invoices.service.ts` (14+ loops), `receipts.service.ts` (7 loops), `purchases.service.ts` (6 loops), `purchase-payments.service.ts` (4 loops), `accounting-engine.service.ts` (3 loops). | `backend/src/sales/`, `backend/src/purchases/`, `backend/src/accounting/` |
| H2 | Database Scans | 58,061 sequential scans on `accounts`, 8,789 on `business_partners`, 6,946 on `journal_entries`, 5,967 on `invoices` due to `mode: 'insensitive'` (`ILIKE`) and missing composite/partial indexes. | `backend/prisma/schema.prisma`, `dashboard.service.ts` (L50–91) |
| H3 | Reports / Sequential | `generateDepartmentalReport()` executes 6 independent `findMany()` calls sequentially without `select` or `Promise.all()`. | `backend/src/reports/reports.service.ts` (L794–819) |
| H4 | Frontend Search | Un-debounced search inputs in `InvoicesList`, `CreditNotesList`, `QuotationsList`, `ReceiptsList`, `SalesOrdersList`, `JournalVouchersList`, and `LedgerInquiry` fire API requests on every keystroke. | `frontend/src/features/sales/`, `frontend/src/features/accounting/` |

### MEDIUM
| ID | Area | Finding | File / Location |
|---|---|---|---|
| M1 | Prisma Payloads | `findMany()` without `select` and with 3–4x nested `include`s in `receipts.service.ts` (L66, L1056), `other-incomes.service.ts` (L9), `bom.service.ts` (L13), `accounts.service.ts` (L1264, L1273), `payments.service.ts` (L41), `hr.service.ts` (L662, L798, L823). | `backend/src/` |
| M2 | Pagination | `OFFSET` (`skip`/`take`) pagination on `receipts.service.ts`, `goods-receipts.service.ts`, `purchase-orders.service.ts`, `hr.service.ts`. | `backend/src/` |
| M3 | Frontend Over-fetch | `LedgerInquiry` fetches `limit: 2000` without virtualization; `QuotationForm`, `ExpenseForm`, `ExpensesDashboard` fetch `limit: 1000`; `PaymentMadeForm` fetches `limit: 500`. | `frontend/src/features/` |
| M4 | Frontend Tenant Keys | `useQuery` keys omit `companyId` across audited features, relying solely on cache clearing during company switch. | `frontend/src/features/` |
| M5 | Frontend Waterfalls | `enabled:` chains in `QuotationDetails` (L165), `PurchaseOrderDetails` (L64, L74), `CapitalDashboard` (L126). | `frontend/src/features/` |

### LOW
| ID | Area | Finding | File / Location |
|---|---|---|---|
| L1 | HR Seeding | `hr-masters.service.ts` seeds default shifts/departments/designations in sequential `for` loops (L41, L76, L110, L128, L147, L170). | `backend/src/hr/hr-masters.service.ts` |
| L2 | Pagination Bug | `InventoryAdjustmentsList.tsx` hardcodes `params: { page: 1, limit: 100 }` ignoring `page` state (L97, L101). | `frontend/src/features/inventory/InventoryAdjustmentsList.tsx` |

---

## 3. Existing Optimizations to Preserve
- **`PrismaService` Singleton & Tenant Isolation (`backend/src/database/prisma.service.ts`):** Uses a single `PrismaClient` instance with `$extends` for automatic `companyId` scoping. Do NOT replace or add another `PrismaClient`.
- **Route-Level Code Splitting (`frontend/src/app/router.tsx`):** All routes are already lazy-loaded with `React.lazy` and `<Suspense>`.
- **TanStack Query Defaults (`frontend/src/core/query/queryClient.ts`):** `staleTime: 30_000`, `refetchOnWindowFocus: false`, `retry: 1` are well-tuned.
- **Debounced Search in `RecurringInvoicesList.tsx` (L28):** Good pattern to replicate across other list views.
