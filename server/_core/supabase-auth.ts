import { createClient, type SupabaseClient, type AuthUser as SupabaseUser } from "@supabase/supabase-js";
import type { Request } from "express";

const SUPABASE_TOKEN_HEADER = "x-lokli-supabase-token";

export type SupabaseRequestAuth = {
  authUser: SupabaseUser | null;
  supabase: SupabaseClient | null;
};

/**
 * Verify the caller JWT with Supabase Auth and return a caller-scoped client.
 * The publishable key identifies the project; the caller token enforces RLS.
 * Never use a service-role key for request-scoped access.
 */
export async function authenticateSupabaseRequest(
  req: Pick<Request, "headers">,
  env: NodeJS.ProcessEnv = process.env,
): Promise<SupabaseRequestAuth> {
  const tokenHeader = req.headers[SUPABASE_TOKEN_HEADER];
  const token = Array.isArray(tokenHeader) ? tokenHeader[0] : tokenHeader;
  const url = env.SUPABASE_URL?.trim() || env.VITE_SUPABASE_URL?.trim();
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY?.trim()
    || env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (typeof token !== "string" || !token.trim() || !url || !publishableKey) {
    return { authUser: null, supabase: null };
  }

  try {
    const supabase = createClient(url, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    // Verify the caller token against Supabase Auth's user endpoint.
    // This avoids relying on a generated auth-client method type that is
    // inconsistent in the Vercel build's resolved Supabase declarations.
    const userResponse = await fetch(new URL("/auth/v1/user", url), {
      method: "GET",
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
    if (!userResponse.ok) return { authUser: null, supabase: null };
    const authUser = (await userResponse.json()) as SupabaseUser;
    if (!authUser?.id) return { authUser: null, supabase: null };
    return { authUser, supabase };
  } catch (error) {
    console.warn("[Auth] Supabase request verification failed", error instanceof Error ? error.message : String(error));
    return { authUser: null, supabase: null };
  }
}
