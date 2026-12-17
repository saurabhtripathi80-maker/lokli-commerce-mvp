import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { SupabaseClient, AuthUser as SupabaseUser } from "@supabase/supabase-js";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";
import { authenticateSupabaseRequest } from "./supabase-auth";
import * as db from "../db";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  // Legacy MySQL identity, verified either by the legacy session cookie or a private Supabase UUID link.
  user: User | null;
  // Verified Supabase identity and caller-scoped client for newly migrated routes.
  authUser: SupabaseUser | null;
  supabase: SupabaseClient | null;
};

export async function resolveLegacyIdentity(
  legacyCookieUser: User | null,
  authUser: SupabaseUser | null,
  supabase: SupabaseClient | null,
): Promise<User | null> {
  if (!authUser) return legacyCookieUser;
  if (authUser.app_metadata?.lokli_identity_type === "company_staff" || !supabase) return null;

  try {
    const { data, error } = await supabase.rpc("get_lokli_legacy_identity_link");
    // A verified Supabase session must never inherit a separate legacy
    // cookie identity. If the server-managed link is unavailable or absent,
    // fail closed; the legacy cookie is used only when no Supabase user exists.
    if (error) return null;
    if (data === null || data === undefined) return null;
    if (typeof data !== "object" || Array.isArray(data)) return null;

    const legacyUserId = Number((data as Record<string, unknown>).legacy_user_id);
    if (!Number.isSafeInteger(legacyUserId) || legacyUserId <= 0) return null;

    // Once linked, the server-managed mapping is authoritative even if a
    // different legacy cookie happens to be present in the same browser.
    return (await db.getUserById(legacyUserId)) ?? null;
  } catch {
    // Do not fall back to a different identity when a Supabase session exists.
    return null;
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
  const legacyCookieUser = legacyResult.status === "fulfilled" ? legacyResult.value : null;
  const { authUser, supabase } = supabaseResult.status === "fulfilled"
    ? supabaseResult.value
    : { authUser: null, supabase: null };
  const user = await resolveLegacyIdentity(legacyCookieUser, authUser, supabase);

  return {
    req: opts.req,
    res: opts.res,
    user,
    authUser,
    supabase,
  };
}
