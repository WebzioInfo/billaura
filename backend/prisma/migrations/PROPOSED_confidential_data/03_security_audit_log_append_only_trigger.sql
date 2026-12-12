-- ============================================================================
-- NOT APPLIED — PROPOSED APPEND-ONLY TRIGGER (PHASE A - STEP 3)
-- Purpose: Enforce append-only semantics on security_audit_logs at DB level.
-- Privileges required: Table owner or SUPERUSER / CREATE TRIGGER privilege.
-- Fallback (if Prisma Postgres Free restricts triggers):
--   Application-level hash-chain verification endpoint (GET /security/audit-logs/verify)
--   detects any out-of-band UPDATE or DELETE via (companyId, seq) + prevHash/rowHash.
-- ============================================================================

CREATE OR REPLACE FUNCTION prevent_security_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'security_audit_logs is append-only; % is not permitted', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_security_audit_logs_no_update ON "security_audit_logs";
CREATE TRIGGER trg_security_audit_logs_no_update
  BEFORE UPDATE ON "security_audit_logs"
  FOR EACH ROW EXECUTE FUNCTION prevent_security_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_security_audit_logs_no_delete ON "security_audit_logs";
CREATE TRIGGER trg_security_audit_logs_no_delete
  BEFORE DELETE ON "security_audit_logs"
  FOR EACH ROW EXECUTE FUNCTION prevent_security_audit_log_mutation();

-- ============================================================================
-- ROLLBACK SQL
-- ============================================================================
-- DROP TRIGGER IF EXISTS trg_security_audit_logs_no_delete ON "security_audit_logs";
-- DROP TRIGGER IF EXISTS trg_security_audit_logs_no_update ON "security_audit_logs";
-- DROP FUNCTION IF EXISTS prevent_security_audit_log_mutation();
