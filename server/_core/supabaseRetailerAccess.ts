import type { SupabaseClient } from "@supabase/supabase-js";
import { TRPCError } from "@trpc/server";

type StoreScopeRow = {
  organization_id: string;
  organization_name: string;
  organization_role: "owner" | "admin" | "manager" | "staff" | "viewer" | null;
  store_id: string;
  store_name: string;
  store_role: string;
};

export type SupabaseRetailerScope = {
  organizationId: string;
  organizationName: string;
  organizationRole: StoreScopeRow["organization_role"];
  storeId: string;
  storeName: string;
  storeRole: string;
};

/**
 * Lists only active stores for which the verified caller has an active
 * store_memberships row under an active retailer organization.
 *
 * The caller-bound RPC intentionally returns directory metadata only.
 * It does not authorize store operations; those remain gated by the existing
 * store permission functions and RLS policies.
 */
export async function listSupabaseRetailerScopes(
  supabase: SupabaseClient,
): Promise<SupabaseRetailerScope[]> {
  const { data, error } = await supabase.rpc("get_lokli_retailer_store_scopes_v1");

  if (error) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Unable to verify retailer store access. Please retry.",
    });
  }

  // Treat an unexpected RPC payload as no access rather than allowing a
  // malformed response to crash the retailer workspace or leak partial scope.
  if (!Array.isArray(data)) return [];

  return data.flatMap((value: unknown) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
    const row = value as Partial<StoreScopeRow>;
    if (
      typeof row.organization_id !== "string" ||
      typeof row.organization_name !== "string" ||
      typeof row.store_id !== "string" ||
      typeof row.store_name !== "string" ||
      typeof row.store_role !== "string" ||
      (row.organization_role !== null &&
        row.organization_role !== undefined &&
        !["owner", "admin", "manager", "staff", "viewer"].includes(row.organization_role))
    ) return [];

    return [{
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      organizationRole: row.organization_role ?? null,
      storeId: row.store_id,
      storeName: row.store_name,
      storeRole: row.store_role,
    }];
  });
}

/** Requires an explicit store ID; a multi-store account is never silently scoped to its first store. */
export async function requireSupabaseRetailerScope(
  supabase: SupabaseClient,
  storeId: string,
): Promise<SupabaseRetailerScope> {
  const scopes = await listSupabaseRetailerScopes(supabase);
  const scope = scopes.find((candidate) => candidate.storeId === storeId);

  if (!scope) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You do not have active access to this retailer store.",
    });
  }

  return scope;
}
