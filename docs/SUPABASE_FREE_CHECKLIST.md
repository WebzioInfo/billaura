# Billzio (BillAura) — Supabase Free Plan Optimisation Checklist

**Progress: 3/24**

## PRE-REQUISITE: DOCS & PLAN VERIFICATION
- [x] **0.1**: Verify current Supabase Free Plan, Prisma 6, Vercel, and TanStack Query limits/settings against official docs; save `docs/SUPABASE_FREE_PLAN.md`

## STEP 1: REPRODUCE AND MEASURE
- [ ] **1.1**: Add large synthetic dataset option to `scripts/test-env/seed-synthetic.ts` (50k invoices, 200k lines, 100k ledger rows, 20k products, 20k customers across 2 companies) *(590a49b: `seed-large-synthetic.ts` created; NOT RUN — Docker/local Postgres not installed & `TEST_DATABASE_URL` not set)*
- [ ] **1.2**: Measure list/report/export/lookup endpoints (rows, bytes, queries, duration, peak connections) and save `docs/AUDIT_DATA_VOLUME.md`

## STEP 2: STOP UNBOUNDED FETCHING (backend)
- [x] **2.1**: Shared pagination mechanism (default 25, max 100, reject >100 with 400; offset for small tables, keyset/cursor with id tiebreaker for large append-heavy tables; count only `where`)
- [ ] **2.2**: Replace unbounded lists with paginated/filtered/sorted queries; dropdowns -> async search (max 20-50)
- [ ] **2.3**: `select` only needed columns in lists; no heavy blobs/deep includes; add test/linter for heavy fields
- [ ] **2.4**: Reports & exports: require date range, DB-side aggregation, stream/chunk/background-job large exports; prove statutory report values unchanged
- [ ] **2.5**: Dashboard: lightweight aggregates, batched <=2-4, `Promise.allSettled` with flagged failures, short TTL cache keyed by `companyId` + permission set
- [ ] **2.6**: Response size & query-count budget tests + compression + ETag/Cache-Control for safe GETs

## STEP 3: CONNECTION AND TIMEOUT SAFETY (Supabase free plan, serverless)
- [x] **3.1**: Inspect `PrismaService`; configure small per-instance pool (1-3, env-configurable), timeouts, single `PrismaClient`, transaction pooler (`pgbouncer=true`) + `DIRECT_URL` *(f48c5ab + 0b2de5d: `prisma.service.spec.ts` 4/4 passing)*
- [ ] **3.2**: Short transactions (<5s), `SET LOCAL statement_timeout`, server-side per-request timeout (503/504), no session-level locks/SET
- [ ] **3.3**: Concurrency limiter/semaphore per request & company; bounded read-only retries with exponential backoff + jitter on P1001/P1002/P2024
- [ ] **3.4**: Remove/neutralise DB polling (`backup_jobs` interval, `SELECT 1` keep-alives); cheap cacheable health checks
- [ ] **3.5**: Schema-readiness & pool-pressure log (counts only) + 503 error mapping with retry hint & correlation id

## STEP 4: FRONTEND (reduce what we ask for and what we hold)
- [ ] **4.1**: Server-side pagination / cursor infinite scroll + virtualised rows, capped page size, debounced search (300-500ms) + `AbortController`
- [ ] **4.2**: Async searchable selects (customers, vendors, products, accounts; max 20-50 results)
- [ ] **4.3**: TanStack Query tuning (`staleTime`/`gcTime`, no `refetchOnWindowFocus` on heavy screens, dedup, `keepPreviousData`, next-page prefetch, idempotent GET retries, per-card UI, no polling)
- [ ] **4.4**: Lazy-load heavy tabs/libs (`xlsx`, `recharts`, `react-pdf`); local live totals/GST preview from shared module
- [ ] **4.5**: Frontend tests (pagination, stale request cancellation, async select, loading/error/empty states)

## STEP 5: DATABASE SIZE AND COST DISCIPLINE
- [ ] **5.1**: Table/column size report & growth per 1,000 invoices; object storage migration plan (unapplied SQL/scripts) for DB blobs
- [ ] **5.2**: Retention proposals (unapplied scripts with dry-run) for audit logs, `SecurityAuditLog`, report denials, `backup_jobs`, sessions/OTPs, soft-deleted rows
- [ ] **5.3**: `EXPLAIN (ANALYZE, BUFFERS)` composite index proposals as unapplied `CREATE INDEX CONCURRENTLY` SQL with rollback
- [ ] **5.4**: Scheduled `pg_dump` backup procedure & restore-test checklist (no serverless filesystem backups)
- [ ] **5.5**: Egress audit & optimisation (compression, trimmed payloads, Cloudinary/static assets)

## STEP 6: VERIFICATION
- [ ] **6.1**: Run and paste all checks (type-check, lint, tests, builds, before/after large-DB metrics, statutory/permission invariance, budget tests, concurrency test) + final report
