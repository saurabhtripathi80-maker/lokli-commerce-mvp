import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { SupabaseClient, AuthUser as SupabaseUser } from "@supabase/supabase-js";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";
import { authenticateSupabaseRequest } from "./supabase-auth";
import * as db from "../db";

export type CompanyAdminGrant = {
  userId: string;
  staffRole: string;
  permissions: string[];
};

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  // Legacy MySQL identity, verified either by the legacy session cookie or a private Supabase UUID link.
  user: User | null;
  // Verified Supabase identity and caller-scoped client for newly migrated routes.
  authUser: SupabaseUser | null;
  supabase: SupabaseClient | null;
  // Populated only by the private-registry Company Admin middleware.
  companyAdminGrant: CompanyAdminGrant | null;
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
    if (error) return legacyCookieUser;
    if (data === null || data === undefined) return legacyCookieUser;
    if (typeof data !== "object" || Array.isArray(data)) return legacyCookieUser;

    const legacyUserId = Number((data as Record<string, unknown>).legacy_user_id);
    if (!Number.isSafeInteger(legacyUserId) || legacyUserId <= 0) return null;

    // Once linked, the server-managed mapping is authoritative even if a
    // different legacy cookie happens to be present in the same browser.
    return (await db.getUserById(legacyUserId)) ?? null;
  } catch {
    // Preserve the independently verified legacy cookie while the bridge is
    // unavailable; only a successfully read mapping overrides that identity.
    return legacyCookieUser;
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
    companyAdminGrant: null,
  };
}
