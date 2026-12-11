-- Prevent API roles from truncating application tables.
-- RLS does not apply to TRUNCATE, so this privilege must remain owner/service-only.
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- Keep future tables created by the migration owner protected as well.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE TRUNCATE ON TABLES FROM PUBLIC, anon, authenticated;
