# Migration Runbook — Confidential Data & Access Control (Phase A)

> **CRITICAL**: Do NOT run these scripts until a full `pg_dump` backup has been taken and verified.
> Always apply first to a **restored copy** of the backup, verify row counts and money-column checksums, and only then apply to production.

## Order of Execution (using `DIRECT_URL`)
1. `01_add_confidentiality_and_tax_classification.sql`
2. `02_add_security_tables.sql`
3. `03_security_audit_log_append_only_trigger.sql` *(optional if Prisma Postgres Free restricts triggers; hash-chain verification still works)*

## Pre-Checks
- Confirm `billzio_backup_YYYY-MM-DD.dump` and `row_counts_before.txt` exist.
- Restore backup to a staging/copy database and run steps 1–3 there first.

## Post-Migration Verification
- Compare `SELECT relname, n_live_tup FROM pg_stat_user_tables ORDER BY relname;` against `row_counts_before.txt`.
- Verify `SUM("grandTotal")` on `invoices` and `purchases` and `SUM("totalAmount")` on `expenses` are unchanged.

## Rollback
- Each `.sql` file includes a commented `-- ROLLBACK SQL` section at the bottom.
