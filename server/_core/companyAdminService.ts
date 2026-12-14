import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Privileged Company Admin operations only. This client must never be imported
 * by browser code or used for ordinary participant requests.
 */
export function getCompanyAdminServiceClient(
  env: NodeJS.ProcessEnv = process.env,
): SupabaseClient | null {
  const url = env.SUPABASE_URL?.trim() || env.VITE_SUPABASE_URL?.trim();
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) return null;

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
