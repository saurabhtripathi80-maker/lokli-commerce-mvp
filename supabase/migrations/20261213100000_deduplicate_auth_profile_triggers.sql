-- Remove the pre-auth-foundation profile trigger.
-- The canonical Supabase Auth handler is installed by
-- 20261205000100_supabase_auth_foundation.sql and already creates the profile
-- with full_name/name fallback plus the safe customer/active defaults.
-- Keeping both triggers makes the legacy handler win first and silently skip
-- the canonical handler through ON CONFLICT DO NOTHING.
drop trigger if exists on_auth_user_created on auth.users;
