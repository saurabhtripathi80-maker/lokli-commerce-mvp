import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase service client for narrowly scoped platform operations.
 * Never import this module from browser code and never expose its key to VITE_.
 */
export function getSupabaseServiceClient(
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
