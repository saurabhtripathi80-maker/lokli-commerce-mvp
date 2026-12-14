import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { SupabaseClient, User as SupabaseUser } from "@supabase/supabase-js";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";
import { authenticateSupabaseRequest } from "./supabase-auth";

export type CompanyAdminGrant = {
  userId: string;
  staffRole: string;
  permissions: string[];
};

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  // Legacy Manus/MySQL identity. Keep separate until each legacy router is migrated.
  user: User | null;
  // Verified Supabase identity and caller-scoped client for newly migrated routes.
  authUser: SupabaseUser | null;
  supabase: SupabaseClient | null;
  // Populated only by the private-registry Company Admin middleware.
  companyAdminGrant: CompanyAdminGrant | null;
};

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
    companyAdminGrant: null,
  };
}
