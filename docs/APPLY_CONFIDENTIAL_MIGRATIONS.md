# Applying confidential-data migrations to the Supabase test copy

This procedure changes only the supplied **Supabase test copy**. Production remains on its current database. Do not deploy confidential-data code, and especially do not enable `CONFIDENTIAL_ENFORCEMENT=enforce`, until production has the same columns, enum types, and security tables.

The script applies only migrations `01_add_confidentiality_and_tax_classification.sql` and `02_add_security_tables.sql`. It does not apply the append-only trigger unless `-IncludeTrigger` is explicitly supplied after separate review.

## Run in order

Open PowerShell from the repository root. The script requires PostgreSQL client tools (`psql`, `pg_dump`, and `pg_restore`) on `PATH`, a Supabase **session pooler** URL on port `5432`, and the local Prisma CLI pinned to `6.19.3`.

```powershell
# 1. Enter the test-copy Session Pooler URL without echoing it.
#    Use a placeholder-shaped URL only: postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres
$env:DST_URL = Read-Host -Prompt 'Supabase TEST COPY Session Pooler URL (port 5432)' -MaskInput

# 2. Review the exact plan. This does not create files or connect to the database.
.\scripts\db-migration\09-apply-confidential-migrations.ps1 -WhatIf

# 3. Run the guarded migration. Type the exact printed project host when asked.
.\scripts\db-migration\09-apply-confidential-migrations.ps1

# Optional: only after independently reviewing 03_security_audit_log_append_only_trigger.sql
# .\scripts\db-migration\09-apply-confidential-migrations.ps1 -IncludeTrigger

# 4. Restart the backend after the script reports FINAL SUMMARY: PASS.
cd backend
npx nest start

# 5. In another PowerShell window, verify readiness and authenticated application behavior.
Invoke-RestMethod http://localhost:4000/api/health/ready
Invoke-WebRequest http://localhost:4000/api/health/live
```

`/api/health/ready` reports a clear not-ready error if any required confidential-data column, table, or enum is missing. It is expected to return HTTP 503 until the migration is fully applied.

## Script safeguards

- Refuses legacy `db.prisma.io` and `pooled.db.prisma.io` hosts.
- Refuses port `6543`; only the Supabase session pooler on port `5432` is accepted.
- Requires the exact target host to be typed interactively.
- Takes a custom-format, public-schema safety backup before applying SQL and validates it with `pg_restore --list`.
- Captures exact row counts, deterministic primary-key-ordered fingerprints over original columns, money totals overall and per company, and soft-delete counts before and after.
- Applies migrations `01` then `02`, repeats them to prove idempotency, and fails if original data snapshots differ.
- Verifies all required structure and requires an empty Prisma schema diff with `npx --no-install prisma` version `6.19.3`.
- Redacts database URLs and credentials from console output and logs.

If certificate validation blocks only the final Prisma diff, add the project-approved SSL options to the **runtime `DST_URL` for that command only**; do not commit the URL or any credential-bearing option.

## Rollback — do not run casually

The script never deletes rows. If a rollback is necessary, restore the generated safety backup only into an **empty replacement database**. Do not restore over an active database.

```powershell
# Set DST_URL again with Read-Host -MaskInput if this is a new shell.
$env:DST_URL = Read-Host -Prompt 'EMPTY replacement database Session Pooler URL' -MaskInput

# Replace the placeholder with the printed backup path from the successful script summary.
pg_restore --dbname=$env:DST_URL --schema=public --no-owner --no-privileges "<OUTSIDE_REPO_WORKDIR>\safety_backup_public.dump"
```

After rollback, restart the backend and re-check `/api/health/ready`. It should report not-ready until the confidential-data migration is applied again.
