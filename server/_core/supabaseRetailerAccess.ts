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

  // An unexpected RPC shape must never create a partial or implicit identity.
  if (!Array.isArray(data)) return [];

  const organizationRoles = ["owner", "admin", "manager", "staff", "viewer"] as const;
  return data.flatMap((value: unknown) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
    const row = value as Partial<StoreScopeRow>;
    const nonEmpty = (candidate: unknown): candidate is string =>
      typeof candidate === "string" && candidate.trim().length > 0;

    if (
      !nonEmpty(row.organization_id) ||
      !nonEmpty(row.organization_name) ||
      !nonEmpty(row.store_id) ||
      !nonEmpty(row.store_name) ||
      !nonEmpty(row.store_role) ||
      !(row.organization_role === null ||
        (typeof row.organization_role === "string" &&
          (organizationRoles as readonly string[]).includes(row.organization_role)))
    ) return [];

    return [{
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      organizationRole: row.organization_role,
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
