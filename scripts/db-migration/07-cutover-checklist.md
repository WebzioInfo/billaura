# Cutover Checklist (Prisma Postgres -> Supabase)

1. **Freeze writes**: Enable maintenance window / pause background jobs.
2. **Fresh empty Supabase DB**: Confirm `public` schema has 0 tables.
3. **Set env vars**:
   - `$env:SRC_URL` = Prisma Postgres direct URL
   - `$env:DST_URL` = Supabase **Session Pooler** (port `5432`)
   - `$env:DST_APP_URL` = Supabase **Transaction Pooler** (port `6543`, `?pgbouncer=true&connection_limit=5&pool_timeout=30&connect_timeout=30`)
4. **Run migration scripts**:
   - `.\scripts\db-migration\00-preflight.ps1`
   - `.\scripts\db-migration\02-dump.ps1 -WorkDir <workDir>`
   - `.\scripts\db-migration\03-restore.ps1 -DumpFile <workDir>\billzio_source.dump -WorkDir <workDir>`
   - `.\scripts\db-migration\04-verify.ps1 -WorkDir <workDir>` (must PASS)
   - `psql $env:DST_URL -f scripts\db-migration\06-secure-supabase.sql`
   - `.\scripts\db-migration\05-schema-check.ps1`
5. **Apply confidential-data SQL** (`01_*.sql`, `02_*.sql`) to Supabase only after verification passes.
6. **Switch `DATABASE_URL` / `DIRECT_URL`** (local first, then Vercel) and redeploy.
7. **Smoke tests**: Login, create invoice, record receipt, dashboard, report, PDF export.
8. **Keep Prisma Postgres untouched** for at least **7 days** after cutover.
