# Scheduled Backup & Restore-Test Procedure

> **Important**: Vercel serverless functions have an ephemeral filesystem. Never store database backups on the serverless filesystem.

## 1. Scheduled `pg_dump` (GitHub Actions / Local Machine)
Use `DIRECT_URL` (Supabase Session Pooler on port `5432`, stored in GitHub Actions Secrets, never in the repo):

```bash
pg_dump "$DIRECT_URL" \
  --format=custom \
  --no-owner \
  --no-acl \
  --file="billaura_backup_$(date +%Y%m%d_%H%M%S).dump"
```

Upload the `.dump` artifact to encrypted object storage (S3 / R2 / Backblaze B2) with a 30-day retention lifecycle.

## 2. Restore-Test Checklist (Monthly)
1. Provision a disposable local Postgres 16 container (`docker compose -f docker-compose.test.yml up -d`).
2. Restore the latest `.dump`:
   ```bash
   pg_restore --no-owner --no-acl --dbname="$TEST_DATABASE_URL" billaura_backup_YYYYMMDD.dump
   ```
3. Verify row counts on `companies`, `invoices`, `journal_entries`, and `security_audit_logs`.
4. Run `npx --no-install prisma migrate status` against `$TEST_DATABASE_URL` to confirm schema parity.
5. Destroy the disposable container after verification.
