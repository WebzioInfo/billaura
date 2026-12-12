-- ============================================================================
-- 01-inspect-source.sql (READ-ONLY)
-- Run against SRC_URL: psql $env:SRC_URL -f scripts/db-migration/01-inspect-source.sql
--
-- NOTES:
-- - If any user tables/objects live outside the `public` schema, update
--   02-dump.ps1 and 03-restore.ps1 to include those schemas explicitly.
-- - If `bytea` columns or large objects (`pg_largeobject_metadata`) exist,
--   verify they are included in the custom-format dump (`--blobs` is default).
-- ============================================================================

SELECT version() AS server_version;
SELECT pg_size_pretty(pg_database_size(current_database())) AS database_size;

SELECT schema_name FROM information_schema.schemata
WHERE schema_name NOT LIKE 'pg_%' AND schema_name <> 'information_schema'
ORDER BY schema_name;

SELECT extname, extversion FROM pg_extension ORDER BY extname;

SELECT schemaname, relname AS table_name, n_live_tup AS row_estimate
FROM pg_stat_user_tables
ORDER BY schemaname, relname;

SELECT n.nspname AS schema, t.typname AS enum_name, e.enumlabel AS enum_value
FROM pg_type t
JOIN pg_enum e ON t.oid = e.enumtypid
JOIN pg_namespace n ON n.oid = t.typnamespace
ORDER BY n.nspname, t.typname, e.enumsortorder;

SELECT table_schema, table_name FROM information_schema.views
WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
ORDER BY table_schema, table_name;

SELECT n.nspname AS schema, p.proname AS function_name
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY n.nspname, p.proname;

SELECT event_object_schema, event_object_table, trigger_name, event_manipulation
FROM information_schema.triggers
ORDER BY event_object_schema, event_object_table, trigger_name;

SELECT sequence_schema, sequence_name FROM information_schema.sequences ORDER BY sequence_schema, sequence_name;

SELECT count(*) AS large_object_count FROM pg_largeobject_metadata;

SELECT table_schema, table_name, column_name
FROM information_schema.columns
WHERE data_type = 'bytea' AND table_schema NOT IN ('pg_catalog', 'information_schema');

SELECT conrelid::regclass AS table_name, conname AS constraint_name, contype
FROM pg_constraint
WHERE connamespace = 'public'::regnamespace
ORDER BY 1, 2;

SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY tablename, indexname;
