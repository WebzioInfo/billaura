# Migration Runbook — Confidential Data & Access Control (Phase A)

> **CRITICAL**: Do NOT run these scripts until a full `pg_dump` backup has been taken and verified.
> Always apply first to a **restored copy** of the backup, verify row counts and money-column checksums, and only then apply to production.

## Order of Execution (using `DIRECT_URL`)
1. `01_add_confidentiality_and_tax_classification.sql`
2. `02_add_security_tables.sql`
3. `03_security_audit_log_append_only_trigger.sql` *(optional if Prisma Postgres Free restricts triggers; hash-chain verification still works)*

## Prisma Migration History Consistency
- Manual SQL is the primary path for this release. After applying the SQL files, if you use Prisma Migrate history, baseline them with `npx prisma migrate resolve --applied <migration_name>` (or keep manual SQL as the sole path).
- **Schema Diff Check (must be empty)**:
  ```powershell
  npx prisma migrate diff --from-url "<RESTORED_COPY_DIRECT_URL>" --to-schema-datamodel prisma/schema.prisma --exit-code
  ```

## Post-Migration Verification
- Compare `SELECT relname, n_live_tup FROM pg_stat_user_tables ORDER BY relname;` against `row_counts_before.txt`.
- Run the NULL checks, per-classification/confidentiality counts, and money-column checksums (`SUM("grandTotal")`, `SUM("totalAmount")`) in `01_add_confidentiality_and_tax_classification.sql`.

## Rollback
- Each `.sql` file includes a commented `-- ROLLBACK SQL` section at the bottom.
- **WARNING**: Rolling back after new data has been written to `confidentialityLevel` or `taxClassification` will lose those values.
