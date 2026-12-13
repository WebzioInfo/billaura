-- ============================================================================
-- 06-secure-supabase.sql
-- Enables RLS on EVERY table in public with NO policies (deny-by-default for
-- anon/authenticated), and revokes direct table access from anon/authenticated.
--
-- IMPORTANT:
-- - The Billzio backend connects as the `postgres` role (which bypasses RLS).
-- - Supabase publishable/anon/service keys must NEVER be used by this app.
-- ============================================================================

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', r.tablename);
  END LOOP;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;

-- Verification query: must return 0 rows
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public' AND rowsecurity = false;
