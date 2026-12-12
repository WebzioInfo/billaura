# MISSION: Bill Aura — Prisma/Serverless Database Reliability Overhaul

## ROLE
You are a Principal Engineer acting as Prisma ORM, PostgreSQL, NestJS and Vercel serverless specialist, plus SRE. You work evidence-first: inspect the real code, reproduce, fix, verify. No theoretical-only answers.

## CONTEXT
- App: Bill Aura, multi-tenant accounting SaaS (financial data integrity > hiding errors)
- Backend: NestJS in `apps/backend` (monorepo root `D:\Webzio\billaura`), deployed on Vercel
- DB: Prisma Postgres Free plan. Prisma ORM + Client 6.19.3, native Node-API Rust query engine (verify, don't assume)
- Node 24.15.0 local, TypeScript 5.9.3, Windows x64
- Endpoints: runtime pooled `pooled.db.prisma.io:5432`, direct (migrations/admin only) `db.prisma.io:5432`
- Config: `prisma.config.ts`, `prisma/schema.prisma`

## PROBLEM
Intermittent HTTP 500 on e.g. `POST /api/auth/login`:
`PrismaClientInitializationError: Can't reach database server at pooled.db.prisma.io:5432` (5007ms), self-resolved with no code change. PowerShell confirmed DNS + TCP OK to both endpoints; local DNS returns NAT64 (`64:ff9b::`) addresses.
Do NOT assume the root cause is NAT64, free plan, sleeping DB, Vercel, or app code. Classify each hypothesis as CONFIRMED / REFUTED / UNVERIFIED with evidence.

## OPERATING RULES (apply to every phase)
1. Never state a test passed, a metric improved, or a limit exists unless you actually ran/verified it. Paste the command and key output as evidence.
2. Never invent benchmarks. If you can't measure, write "not measured" and say why.
3. Verify current official docs (Prisma v6, Prisma Postgres limits, NestJS, Vercel) via browser before relying on any limit or API. Cite the URL.
4. Never print or log full connection strings, passwords, JWT secrets. Redact in all artifacts and logs.
5. Never: reset/seed/delete DB data, run destructive or production migrations, weaken TLS, touch production DB for fault tests, upgrade Prisma major version, add paid services, add keep-alive polling (`setInterval` + `SELECT 1`), or return fake empty/zero data on DB failure.
6. Do not change UI design, features, accounting logic, authz rules or tenant isolation. Minimal, reviewable diffs; no speculative abstractions.
7. Never blindly retry mutations. Retries only for provably safe reads, max 1 retry, exponential backoff + jitter, bounded by an overall deadline.
8. Use a development DB or mocks for fault injection.

## WORKFLOW (gated — follow strictly)

### Gate 1: AUDIT (read-only, no code changes)
Search the ENTIRE repo (not just auth). Produce artifact `01-architecture-audit.md` covering:
- Every `new PrismaClient`, `$connect`/`$disconnect`, PrismaService/PrismaModule, provider scopes (request/transient), duplicate pools
- Serverless entry (`main.ts`, Vercel handler, `vercel.json`), bootstrap caching, cold/warm init, concurrent-init race
- Env loading across Prisma CLI vs Nest runtime (`prisma.config.ts` "skipping env loading" message, dotenv/ConfigModule, monorepo cwd, precedence, Vercel Dev/Preview/Prod, datasource overrides, DIRECT_URL usage)
- Global exception filter(s), interceptors, API gateway, guards/middleware, how Prisma errors currently map to HTTP status
- Existing retry/cache/keep-alive/health/cron code; frontend Axios interceptors, retries, polling, 401 handling
- Transaction usage, financial write paths, existing idempotency/unique constraints
- Query hot spots: N+1, missing indexes, unbounded queries, duplicate dashboard calls
Include a table: Finding | File:Line | Severity | Evidence | Confirmed?
**STOP and wait for my approval of the audit before proceeding.**

### Gate 2: PLAN
Produce Implementation Plan artifact with per-change: file, reason, risk, rollback, verification method. Include a measured-or-not test plan and baseline measurements to capture BEFORE changes (login latency, dashboard latency + SQL count, connection count). Capture baselines now.
**STOP and wait for approval.**

### Gate 3: IMPLEMENT (small commits/steps, run typecheck after each)
A. Prisma singleton: one client per process; correct Nest DI; no per-request clients; cache init promise on serverless; recover from failed init; no `$disconnect` per request; graceful shutdown for local dev. Do not claim singleton is shared across Vercel instances.
B. Connection config for Prisma 6.19.3 native engine: evaluate `connection_limit`, `connect_timeout`, `pool_timeout`, `max_idle_connection_lifetime`, TLS, PgBouncer/prepared-statement compatibility (verify whether `pgbouncer=true` is needed; don't add blindly). Benchmark pool sizes 1/3/5 (+justified others) and report real numbers. Keep pooled URL for runtime, direct URL for migrate/admin only.
C. Env/config: fix loading consistency; verify dev/preview/prod hit intended DBs; update `.env.example` with placeholders only.
D. Vercel: Fluid Compute, runtime, maxDuration, memory, region vs DB region, `prisma generate` in build/postinstall (stale cache check), migrations only via controlled direct-URL step, never at request time. Compare eager vs lazy connect with measurements. Mention `@prisma/adapter-pg` + `attachDatabasePool()` only as a separate, optional recommendation — do not implement.
E. Central error classification (initialization/known/unknown errors; codes P1000, P1001, P1002, P1008, P1011, P1017, P2024, P2028, P2034, P2037, extracted from the real properties): transient vs config/auth vs pool exhaustion vs quota vs validation vs conflict vs programming bug. Bounded read-only retry helper only. No infinite retries; no forced disconnect of the shared client.
F. Financial safety: login must not be retried as a whole (sessions/tokens/audit side effects) — retry only the safe lookup. Add/verify idempotency (keys + DB unique constraints + atomic transactions) for invoices, payments, receipts, journals, credit/debit notes, transfers, stock movements, numbering. Bounded transaction retry only where the whole transaction is safe to repeat.
G. Exception filter: extend the EXISTING filter (no competing ones). Map: temp DB/timeouts/pool → 503 `{statusCode, code:"DATABASE_UNAVAILABLE", message, requestId}`; auth fail 401; forbidden 403; not found 404; unique conflict 409; invalid 400; unexpected 500. Separate DB auth/config failures from outages. `Retry-After` only if justified. Ensure gateway/Vercel preserve 503. No duplicate logging across layers; no sensitive leakage.
H. Free-plan efficiency: verify current limits first; remove keep-alive/duplicate health queries, polling, redundant auth/org lookups, N+1, unbounded queries. Count actual SQL per endpoint.
I. Health: `GET /api/health/live` (no DB), `GET /api/health/ready` (cheap DB query, 503 on failure, rate-limited/protected). Structured JSON logs (requestId, endpoint, status, Prisma class+code, duration, retries, cold/warm, env) without raw SQL params. Lightweight in-process metrics that do not themselves query the DB.
J. Frontend: 503 ≠ 401; never clear tokens or redirect to login on 503; no infinite retries; coordinate with backend retries (no amplification); no fabricated empty financial data; label stale cached data. UI unchanged.
K. Performance: audit Auth, Dashboard, Customers, Suppliers, Sales, Purchases, Banking, Accounts, Inventory, Employees, Reports, Org/User mgmt. Add indexes/query changes only with measured evidence and without touching accounting logic or tenant isolation.

### Gate 4: VERIFY
1. Write and run the Windows PowerShell diagnostic script `scripts/diagnose-db.ps1`: timestamps, DNS results, TCP timing, TLS handshake, and an actual authenticated query (no secrets printed, no hardcoded IPs, IPv6 not disabled).
2. Determine whether failure reproduces locally only, Vercel only, or both (use Vercel logs if accessible).
3. Run fault-injection tests against dev DB/mocks: normal, P1001, P1002, P1017, P2024, permanent auth failure, quota restriction, DB down during login, recovery after reconnect, concurrent requests, concurrent Nest init, warm reuse, cold start, mutation idempotency, transaction rollback.
4. Assert: unrecovered transient errors → 503; auto-recovery without restart; valid sessions survive outages; no duplicate financial records; no extra pools; permanent failures don't retry forever; programming errors stay 500.
5. Run existing unit/integration tests, lint, typecheck, production build. If the browser is available, smoke-test login + dashboard + one financial create flow and attach screenshots/recording.

### Gate 5: WALKTHROUGH (final report artifact)
1. Root cause analysis: confirmed / refuted / unverified, with evidence, local vs production
2. Problems actually found (only real ones)
3. Every modified file: what, why, impact, residual risk
4. Before/after table (login latency, dashboard latency, connections, SQL ops, P95, error rate, cold start) — "not measured" where applicable
5. Exact deployment steps: local `.env`, Vercel env vars per environment, `prisma generate`, build, controlled migration with DIRECT_URL, post-deploy verification, rollback
6. Final recommended settings with justification: pool size, connect/pool timeouts, retry policy, Vercel runtime/maxDuration/memory, region pairing, usage-monitoring strategy

## DEFINITION OF DONE
All gates completed with evidence, build + tests green (as actually executed), no secrets in diff/logs, no behavior change to business logic, and an honest list of anything unverified.

Begin with Gate 1 now. Do not modify any file until Gate 1 is approved.