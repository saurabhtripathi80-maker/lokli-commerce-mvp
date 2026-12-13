import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { createClient, type SupabaseClient, type User as SupabaseUser } from "@supabase/supabase-js";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";

const SUPABASE_TOKEN_HEADER = "x-lokli-supabase-token";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  // Legacy Manus/MySQL identity. Keep separate until each legacy router is migrated.
  user: User | null;
  // Verified Supabase identity and caller-scoped client for newly migrated routes.
  authUser: SupabaseUser | null;
  supabase: SupabaseClient | null;
};

async function authenticateSupabaseRequest(req: CreateExpressContextOptions["req"]): Promise<{
  authUser: SupabaseUser | null;
  supabase: SupabaseClient | null;
}> {
  const tokenHeader = req.headers[SUPABASE_TOKEN_HEADER];
  const token = Array.isArray(tokenHeader) ? tokenHeader[0] : tokenHeader;
  const url = process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim();
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim()
    || process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (typeof token !== "string" || !token.trim() || !url || !publishableKey) {
    return { authUser: null, supabase: null };
  }

  try {
    // The publishable key is safe for client use; the caller JWT is what
    // authenticates this request. Never use a service-role key here.
    const supabase = createClient(url, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    // getUser(token) verifies the JWT with Supabase Auth; do not trust decoded claims.
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) return { authUser: null, supabase: null };
    return { authUser: data.user, supabase };
  } catch (error) {
    console.warn("[Auth] Supabase request verification failed", error instanceof Error ? error.message : String(error));
    return { authUser: null, supabase: null };
  }
}

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  const [legacyResult, supabaseResult] = await Promise.allSettled([
    sdk.authenticateRequest(opts.req),
    authenticateSupabaseRequest(opts.req),
  ]);

  // Authentication is optional for public procedures. Each identity is
  // independently verified; a Supabase token never becomes a legacy user.
  const user = legacyResult.status === "fulfilled" ? legacyResult.value : null;
  const { authUser, supabase } = supabaseResult.status === "fulfilled"
    ? supabaseResult.value
    : { authUser: null, supabase: null };

  return {
    req: opts.req,
    res: opts.res,
    user,
    authUser,
    supabase,
  };
}
