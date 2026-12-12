-- ============================================================================
-- NOT APPLIED — PROPOSED PERMISSION SEEDING (STEP 2A / OPEN ITEM 1)
-- Verified against schema.prisma model RolePermission:
--   columns: id, roleId, resource, action, createdAt, updatedAt, deletedAt
--   unique:  @@unique([roleId, resource, action])
-- Note: gen_random_uuid() is built-in in PostgreSQL 13+ (no pgcrypto needed).
-- Idempotent: ON CONFLICT ("roleId", "resource", "action") DO NOTHING.
-- ============================================================================

CREATE TABLE IF NOT EXISTS "_security_permission_seed_log" (
  "permissionId" TEXT PRIMARY KEY,
  "seededAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Verification BEFORE (active + skipped soft-deleted rows):
-- SELECT resource, action, COUNT(*) FROM "role_permissions" WHERE "deletedAt" IS NULL GROUP BY 1, 2 ORDER BY 1, 2;
-- SELECT id, "roleId", resource, action, "deletedAt" FROM "role_permissions" WHERE "deletedAt" IS NOT NULL AND (resource, action) IN (('security','admin'),('reports','compliance'),('documents','cancel'));

-- 1. Grant all sensitive-tier permissions to ADMIN and SUPER_ADMIN roles
WITH inserted AS (
  INSERT INTO "role_permissions" ("id", "roleId", "resource", "action", "createdAt", "updatedAt")
  SELECT gen_random_uuid()::text, r."id", p.resource, p.action, NOW(), NOW()
  FROM "roles" r
  CROSS JOIN (VALUES
    ('security', 'admin'), ('reports', 'compliance'), ('payroll', 'approve'),
    ('payroll', 'pay'), ('backups', 'manage'), ('users', 'manage'),
    ('roles', 'manage'), ('documents', 'cancel'), ('data', 'export')
  ) AS p(resource, action)
  WHERE UPPER(r."name") IN ('ADMIN', 'SUPER_ADMIN')
    AND r."deletedAt" IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM "role_permissions" rp
      WHERE rp."roleId" = r."id" AND rp."resource" = p.resource AND rp."action" = p.action AND rp."deletedAt" IS NULL
    )
  ON CONFLICT ("roleId", "resource", "action") DO NOTHING
  RETURNING "id"
)
INSERT INTO "_security_permission_seed_log" ("permissionId") SELECT "id" FROM inserted ON CONFLICT DO NOTHING;

-- 2. Grant Accountant statutory + cancel/reverse + export permissions
WITH inserted AS (
  INSERT INTO "role_permissions" ("id", "roleId", "resource", "action", "createdAt", "updatedAt")
  SELECT gen_random_uuid()::text, r."id", p.resource, p.action, NOW(), NOW()
  FROM "roles" r
  CROSS JOIN (VALUES ('reports', 'compliance'), ('documents', 'cancel'), ('data', 'export')) AS p(resource, action)
  WHERE UPPER(r."name") = 'ACCOUNTANT'
    AND r."deletedAt" IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM "role_permissions" rp
      WHERE rp."roleId" = r."id" AND rp."resource" = p.resource AND rp."action" = p.action AND rp."deletedAt" IS NULL
    )
  ON CONFLICT ("roleId", "resource", "action") DO NOTHING
  RETURNING "id"
)
INSERT INTO "_security_permission_seed_log" ("permissionId") SELECT "id" FROM inserted ON CONFLICT DO NOTHING;

-- 3. Custom roles with reports:read also receive reports:compliance
WITH inserted AS (
  INSERT INTO "role_permissions" ("id", "roleId", "resource", "action", "createdAt", "updatedAt")
  SELECT gen_random_uuid()::text, rp_read."roleId", 'reports', 'compliance', NOW(), NOW()
  FROM "role_permissions" rp_read
  WHERE rp_read."resource" = 'reports' AND rp_read."action" = 'read' AND rp_read."deletedAt" IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM "role_permissions" rp
      WHERE rp."roleId" = rp_read."roleId" AND rp."resource" = 'reports' AND rp."action" = 'compliance' AND rp."deletedAt" IS NULL
    )
  ON CONFLICT ("roleId", "resource", "action") DO NOTHING
  RETURNING "id"
)
INSERT INTO "_security_permission_seed_log" ("permissionId") SELECT "id" FROM inserted ON CONFLICT DO NOTHING;

-- ROLLBACK SQL (deletes ONLY rows inserted by this script):
-- DELETE FROM "role_permissions" WHERE "id" IN (SELECT "permissionId" FROM "_security_permission_seed_log");
-- DROP TABLE IF EXISTS "_security_permission_seed_log";
