# Billzio (BillAura) — Full Audit Checklist

**Progress: 5/23**

## PHASE 0: BASELINE (measure only)
- [x] **0.1**: Measure git state, backend type-check, lint, full Jest totals, frontend type-check, lint, build sizes (largest chunks), backend build; request counts/timings & query counts per request on disposable DB; save as `docs/AUDIT_BASELINE.md`

## PHASE 1: TEST ENVIRONMENT AND DEMO DATA
- [x] **1.1**: `docker-compose.test.yml` + `scripts/test-env/` with DB guard + deterministic synthetic seed (Companies A & B, full accounting data) *(scaffolding created; awaiting `$env:TEST_DATABASE_URL`)*
- [x] **1.2**: Demo users per company (SUPER_ADMIN, ADMIN, ACCOUNTANT, STAFF, sales-only, purchases-only, reports-viewer, no-grants) + apply unapplied migrations to disposable DB (`prisma migrate diff --exit-code` empty) *(seed script ready; awaiting `$env:TEST_DATABASE_URL`)*
- [x] **1.3**: Auth helper logging in each demo user through real API and returning tokens/cookies

## PHASE 2: FIX EVERYTHING THAT FAILS
- [ ] **2.1**: Fix backend/frontend type-check, lint (separate behaviour-neutral commit), unit tests, and production builds
- [ ] **2.2**: Close all open items in `docs/CONFIDENTIAL_CHECKLIST.md` & audit-fix list (route policy permissions, hard-delete -> cancel/reverse, `validateTaxClassification`, audit rows in same tx, masking on all outputs, tenant-scoped storage, HttpOnly refresh cookie + tests, CORS root-domain, PWA shortcuts, goods-receipt, platform pages, schema readiness, Supabase SSL, pgbouncer-safe)
- [x] **2.3**: Platform routes always require `SUPER_ADMIN`; `CONFIDENTIAL_ENFORCEMENT` default off + prod startup warning + report-then-enforce rollout

## PHASE 3: API AUDIT PER ROLE (supertest/e2e against real app + disposable DB)
- [ ] **3.1**: Generate route inventory + expected role x route matrix
- [ ] **3.2**: Supertest matrix for every route x every role + `docs/API_ROLE_MATRIX.md`
- [ ] **3.3**: Functional check of each module's main flows (create, read, update, cancel/reverse, export, totals, confidentiality invariance, unclassified/reclassification, parallel numbering)
- [ ] **3.4**: Report and fix safe endpoint issues (errors, unused, undocumented, inconsistent shape, missing DTO validation)

## PHASE 4: FRONTEND COVERAGE AND ROLE UX
- [ ] **4.1**: Build `docs/API_FRONTEND_COVERAGE.md` and fix/remove mismatches with loading/error/empty/unauthorized states
- [ ] **4.2**: Playwright e2e (or Vitest + Testing Library + supertest if Playwright unavailable) per role

## PHASE 5: MOVE SAFE LOGIC TO THE FRONTEND TO CUT BACKEND/DB COST
- [ ] **5.1**: Shared pure calculation package/module (GST, totals, rounding, round-off) + golden-file tests + backend recalculation/rejection
- [ ] **5.2**: Replace display-only / redundant endpoints with local computation or cached data; batch related requests
- [ ] **5.3**: Document moved items with requests/queries saved per page load

## PHASE 6: PERFORMANCE, LATENCY AND COST
- [ ] **6.1**: Frontend bundle/loading optimizations (code splitting, lazy-load heavy libs, tree-shaking, compression, caching, PWA static-only, images, CLS)
- [ ] **6.2**: Data fetching optimizations (TanStack Query staleTime/gcTime, no refetch on focus for heavy screens, dedup, prefetch, idempotent retries, per-card states)
- [ ] **6.3**: Backend optimizations (dashboard batching <=4 concurrent, `Promise.allSettled`, `groupBy`/raw, column selection, no N+1, pagination, `count`, ETags, compression, short-TTL cache, single `PrismaClient`, bounded retries)
- [ ] **6.4**: Database optimizations (EXPLAIN-based `CREATE INDEX CONCURRENTLY` SQL + rollback, Supabase pooler settings, short transactions)
- [ ] **6.5**: Deployment cost & latency recommendations in `docs/PERFORMANCE_DECISIONS.md`
- [ ] **6.6**: Measure and report before/after targets (dashboard requests, list interactivity, API p95, JS bundle size, query counts)

## PHASE 7: FINAL VERIFICATION
- [ ] **7.1**: Run and paste all checks (type-check, lint, unit tests, builds, supertest matrix, e2e, route-guard coverage, invariant sensitivity proofs) and write final report
