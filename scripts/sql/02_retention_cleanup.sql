-- UNAPPLIED RETENTION CLEANUP SCRIPT (DRY-RUN BY DEFAULT)
-- Replace ROLLBACK with COMMIT only after verifying row counts.
-- Note: SecurityAuditLog is NEVER truncated/deleted here to preserve the verifiable hash chain.

BEGIN;

-- 1. Completed/failed backup_jobs older than 30 days
SELECT COUNT(*) AS backup_jobs_to_delete
FROM "backup_jobs"
WHERE "createdAt" < NOW() - INTERVAL '30 days'
  AND "status" IN ('COMPLETED', 'FAILED');

DELETE FROM "backup_jobs"
WHERE "createdAt" < NOW() - INTERVAL '30 days'
  AND "status" IN ('COMPLETED', 'FAILED');

-- 2. Expired verification_attempts older than 14 days
SELECT COUNT(*) AS verification_attempts_to_delete
FROM "verification_attempts"
WHERE "createdAt" < NOW() - INTERVAL '14 days';

DELETE FROM "verification_attempts"
WHERE "createdAt" < NOW() - INTERVAL '14 days';

-- 3. Security report denials older than 90 days
SELECT COUNT(*) AS report_denials_to_delete
FROM "security_report_denials"
WHERE "createdAt" < NOW() - INTERVAL '90 days';

DELETE FROM "security_report_denials"
WHERE "createdAt" < NOW() - INTERVAL '90 days';

ROLLBACK;
