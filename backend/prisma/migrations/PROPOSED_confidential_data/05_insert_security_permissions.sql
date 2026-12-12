-- ============================================================================
-- NOT APPLIED — PROPOSED PERMISSION SEEDING (STEP 2A)
-- Verified against schema.prisma model RolePermission:
--   columns: id, roleId, resource, action, createdAt, updatedAt, deletedAt
--   unique:  @@unique([roleId, resource, action])
-- Idempotent: INSERT ... SELECT ... WHERE NOT EXISTS (running twice inserts 0 rows).
-- ============================================================================

-- Verification BEFORE:
-- SELECT resource, action, COUNT(*) FROM "role_permissions" GROUP BY 1, 2 ORDER BY 1, 2;

-- 1. Grant all sensitive-tier permissions to ADMIN and SUPER_ADMIN roles
INSERT INTO "role_permissions" ("id", "roleId", "resource", "action", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, r."id", p.resource, p.action, NOW(), NOW()
FROM "roles" r
CROSS JOIN (VALUES
  ('security', 'admin'),
  ('reports', 'compliance'),
  ('payroll', 'approve'),
  ('payroll', 'pay'),
  ('backups', 'manage'),
  ('users', 'manage'),
  ('roles', 'manage'),
  ('documents', 'cancel'),
  ('data', 'export')
) AS p(resource, action)
WHERE UPPER(r."name") IN ('ADMIN', 'SUPER_ADMIN')
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."roleId" = r."id" AND rp."resource" = p.resource AND rp."action" = p.action
  );

-- 2. Grant Accountant statutory + cancel/reverse + export permissions
INSERT INTO "role_permissions" ("id", "roleId", "resource", "action", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, r."id", p.resource, p.action, NOW(), NOW()
FROM "roles" r
CROSS JOIN (VALUES
  ('reports', 'compliance'),
  ('documents', 'cancel'),
  ('data', 'export')
) AS p(resource, action)
WHERE UPPER(r."name") = 'ACCOUNTANT'
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."roleId" = r."id" AND rp."resource" = p.resource AND rp."action" = p.action
  );

-- 3. Custom roles with reports:read also receive reports:compliance
INSERT INTO "role_permissions" ("id", "roleId", "resource", "action", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, rp_read."roleId", 'reports', 'compliance', NOW(), NOW()
FROM "role_permissions" rp_read
WHERE rp_read."resource" = 'reports' AND rp_read."action" = 'read'
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."roleId" = rp_read."roleId" AND rp."resource" = 'reports' AND rp."action" = 'compliance'
  );

-- Verification AFTER:
-- SELECT resource, action, COUNT(*) FROM "role_permissions" GROUP BY 1, 2 ORDER BY 1, 2;

-- ROLLBACK SQL:
-- DELETE FROM "role_permissions" WHERE ("resource", "action") IN (
--   ('security','admin'),('reports','compliance'),('payroll','approve'),
--   ('payroll','pay'),('backups','manage'),('users','manage'),
--   ('roles','manage'),('documents','cancel'),('data','export')
-- );
