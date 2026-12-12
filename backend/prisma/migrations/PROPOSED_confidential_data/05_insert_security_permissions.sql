-- ============================================================================
-- NOT APPLIED — PROPOSED PERMISSION SEEDING (STEP 2A)
-- Purpose: Insert NEW security/confidentiality permissions and grant them to
--          equivalent existing roles so no existing user loses access.
-- ============================================================================

INSERT INTO "role_permissions" ("id", "roleId", "module", "action", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, r."id", 'security', 'admin', NOW(), NOW()
FROM "roles" r
WHERE UPPER(r."name") IN ('ADMIN', 'SUPER_ADMIN')
ON CONFLICT DO NOTHING;

INSERT INTO "role_permissions" ("id", "roleId", "module", "action", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, r."id", 'reports', 'compliance', NOW(), NOW()
FROM "roles" r
WHERE UPPER(r."name") IN ('ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT')
ON CONFLICT DO NOTHING;
