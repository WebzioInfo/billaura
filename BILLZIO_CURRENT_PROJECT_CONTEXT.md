# BILLZIO — CURRENT PROJECT CONTEXT

**Generated:** 2026-12-12  
**Scope:** Read-only discovery of the repository (`d:\Webzio\billaura\apps`). Live database queries were **not** executed; live DB state is noted where unverified.

---

## 1. Project Architecture & Tech Stack
- **Monorepo**: `backend/` (NestJS 11 + Prisma 7.10.1 + PostgreSQL) and `frontend/` (React 19 + TypeScript + Vite 8 + TanStack Query v5 + Zustand + Tailwind CSS + Axios).
- **Runtime**: Node.js `v24.15.0`, TypeScript `5.9.3`.
- **Database**: PostgreSQL (migrated from Prisma Postgres to Supabase; app connects via `@prisma/adapter-pg` + `pg.Pool` in `backend/src/database/prisma.service.ts` with `DB_POOL_MAX` default `3`, `min: 0`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 10000`).
- **Git Branch**: Currently `chore/supabase-switch` (user's new rule: `main` is the only working/development branch going forward).

---

## 2. Database Architecture & Migration Status
- **ORM Schema**: `backend/prisma/schema.prisma` defines **136 models** and **62 enums**.
- **Prisma Config**: `backend/prisma.config.ts` supplies `datasource.url` for Prisma 7.10.1 CLI.
- **Tenant Isolation**: `PrismaService` extends `PrismaClient` with `CompanyContext` (`AsyncLocalStorage`) to automatically scope reads/writes by `companyId` for non-global models.
- **Migration History Discrepancies**:
  - `20261207000000_phase2_safe_indexes`: Exists in production `_prisma_migrations` (per user report) but is missing from local `backend/prisma/migrations/` and Git history.
  - `20260803000000_reconcile_baseline`: Exists locally in `backend/prisma/migrations/` but not recorded in production `_prisma_migrations`.
  - `backend/prisma/migrations/PROPOSED_confidential_data/`: Contains 6 `NOT APPLIED` SQL scripts (`01`–`06`) + `MIGRATION_RUNBOOK.md`.
- **Supabase Security**: `scripts/db-migration/06-secure-supabase.sql` enables RLS on all `public` tables and revokes `anon`/`authenticated` access; backend connects as `postgres`.

---

## 3. Backend Module Inventory (`backend/src/`)
32 directories: `accounting`, `audit-logs`, `auth`, `backup`, `branches`, `commissions`, `common`, `config`, `crm`, `dashboard`, `database`, `documents`, `expenses`, `finance`, `health`, `hr`, `income`, `inventory`, `logging`, `mail`, `migration`, `platform`, `purchases`, `reports`, `roles`, `sales`, `security`, `settings`, `shared`, `storage`, `taxes`, `users`.

Key cross-cutting systems:
- **Security (`backend/src/security/`)**: `RoutePolicyGuard` (`CONFIDENTIAL_ENFORCEMENT=off|report|enforce`), `StepUpGuard`, `ConfidentialAccessGuard`, `ConfidentialRecordService`, `ConfidentialMaskingInterceptor`, `StripMaskedPlaceholderPipe`, `SecurityAuditLog` hash-chain.
- **Dashboard (`backend/src/dashboard/dashboard.service.ts`)**: `getSummary` uses `runSettledBatched` (max 4 concurrent queries per batch, `Promise.allSettled`, `withReadRetry`, 45s tenant-scoped TTL cache).
- **Accounting (`backend/src/accounting/`)**: `AccountingEngineService` (double-entry postings), `AccountsService` (Chart of Accounts with `@@index([companyId, deletedAt])`).

---

## 4. Frontend Feature Inventory (`frontend/src/features/`)
25 feature directories: `accounting`, `auth`, `banking`, `branches`, `common`, `crm`, `dashboard`, `departments`, `documents`, `expenses`, `hr`, `income`, `inventory`, `platform`, `public`, `purchases`, `reports`, `roles`, `sales`, `security`, `settings`, `taxes`, `theme`, `users`, `vendors`.

Key patterns:
- **API Client (`frontend/src/core/api/apiClient.ts`)**: Axios instance with JWT Bearer injection, `x-company-id` / `x-tenant-id` headers, and `401` token-refresh rotation.
- **Dashboard (`frontend/src/features/dashboard/ExecutiveDashboard.tsx`)**: Uses TanStack Query (`useQuery`) against `/dashboard/summary`.

---

## 5. Frontend ↔ Backend ↔ Database Mapping (Core Modules)
| Feature | Frontend | API | Backend Service | Database Tables | Status |
|---|---|---|---|---|---|
| Auth & Session | `features/auth/` | `/auth/*` | `AuthService` | `users`, `companies`, `login_history` | Implemented |
| Dashboard | `features/dashboard/` | `/dashboard/summary` | `DashboardService` | `invoices`, `receipts`, `expenses`, `purchases`, `accounts`, `business_partners` | Implemented |
| Sales & Invoices | `features/sales/` | `/sales/*` | `InvoicesService`, `ReceiptsService` | `invoices`, `invoice_items`, `receipts`, `receipt_allocations` | Implemented |
| Purchases & Bills | `features/purchases/` | `/purchases/*` | `PurchasesService`, `PurchasePaymentsService` | `purchases`, `purchase_items`, `transaction_payments` | Implemented |
| Expenses | `features/expenses/` | `/expenses/*` | `ExpensesService` | `expenses`, `expense_categories` | Implemented |
| Accounting & Ledger | `features/accounting/` | `/accounting/*` | `AccountsService`, `JournalEntriesService` | `accounts`, `journal_entries`, `journal_lines` | Implemented |
| Security & Confidential | `features/security/` | `/security/*` | `SecurityService`, `ConfidentialRecordService` | `confidential_access_grants`, `security_audit_logs` | Implemented (DB SQL `NOT APPLIED`) |
| Document Templates | `features/documents/` | `/settings/document-templates` | `DocumentTemplatesService` | `document_templates` | Implemented |

---

## 6. Known Risks & Unverified Areas
1. **Live Database**: Not queried directly in this read-only inspection; live table/index parity with `schema.prisma` is unverified from this session.
2. **Confidential Data SQL**: `PROPOSED_confidential_data/*.sql` is `NOT APPLIED` on production; `CONFIDENTIAL_ENFORCEMENT` must remain `off` until applied.
3. **Uncommitted/Branch State**: Currently on `chore/supabase-switch` with local Prisma 7.10.1 + `PrismaService` updates; needs to be consolidated to `main` per the `main`-only workflow rule.
