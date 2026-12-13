# Supabase Free Plan, Prisma 6, Vercel & TanStack Query — Verified Limits & Settings

All limits below were verified against current official documentation (2026-12-13). All thresholds in application code are configurable via environment variables rather than hardcoded.

## 1. Supabase Free Plan
- **Database Size**: **500 MB** per project (new projects start with ~40–60 MB for default Postgres catalogs/extensions).
- **Egress**: **5 GB** uncached egress + **5 GB** cached egress (Storage CDN) per billing cycle.
- **Connections**:
  - Direct Postgres connections: **60 max** (Nano compute).
  - Supavisor Connection Pooler: **200 max** (Transaction mode on port `6543`).
- **Inactivity**: Free projects pause after **7 days** of inactivity.
- **Active Projects**: Up to **2** active free projects per organization.

## 2. Prisma 6 + PgBouncer (Serverless)
- **Transaction Pooler (`DATABASE_URL`)**: Port `6543` with `?pgbouncer=true&connection_limit=1&pool_timeout=10` (configurable via env, default `1–3` per serverless instance).
- **Direct / Session Pooler (`DIRECT_URL`)**: Port `5432` (used only by Prisma CLI / migrations, never by serverless runtime).
- **Session State**: PgBouncer transaction mode does not persist session state. Never use session-level `SET` or advisory locks (`pg_advisory_lock`); use `SET LOCAL statement_timeout` inside transactions.
- **Singleton**: Reuse a single global `PrismaClient` instance across warm serverless invocations.

## 3. Vercel Hobby (Free) Plan
- **Max Duration**: Up to **300 seconds** (with Fluid Compute), though API responses should target `< 2s` p95 and fail fast on DB/pool timeouts.
- **Memory & Compute**: 360 GB-hrs provisioned memory, 4 CPU-hrs active CPU time, 1,000,000 function invocations/month.
- **Regions**: Single region on Hobby (default `iad1`); align Vercel function region with Supabase region (e.g. `bom1` / Mumbai `ap-south-1` for India) to minimize round-trip latency.

## 4. TanStack Query v5
- **`staleTime`**: Default `0`; set longer `staleTime` for static/lookup data and short `staleTime` for transactional lists.
- **`gcTime`** (renamed from `cacheTime` in v5): Default 5 minutes.
- **`placeholderData: keepPreviousData`**: Replaces `keepPreviousData: true` for smooth pagination without layout shift.
- **`refetchOnWindowFocus`**: Disable (`false`) on heavy list/report/dashboard screens to prevent unnecessary DB queries.
