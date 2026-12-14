import { getSupabaseServiceClient } from "./supabaseService";

/**
 * Compatibility wrapper for Company Admin code. Privileged operations remain
 * server-only; the shared client helper is never imported by browser code.
 */
export function getCompanyAdminServiceClient(
  env: NodeJS.ProcessEnv = process.env,
) {
  return getSupabaseServiceClient(env);
}
