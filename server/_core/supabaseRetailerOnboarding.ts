import type { SupabaseClient } from "@supabase/supabase-js";
import { TRPCError } from "@trpc/server";

type OnboardingScopeRow = {
  organization_id: string;
  organization_name: string;
  organization_role: "owner" | "admin";
  organization_status: "pending" | "active";
  store_id: string;
  store_name: string;
  store_role: string;
  store_status: "draft" | "active";
};

export type SupabaseRetailerOnboardingScope = {
  organizationId: string;
  organizationName: string;
  organizationRole: "owner" | "admin";
  organizationStatus: "pending" | "active";
  storeId: string;
  storeName: string;
  storeRole: string;
  storeStatus: "draft" | "active";
};

/** Setup directory only; it does not grant operational store permissions. */
export async function listSupabaseRetailerOnboardingScopes(
  supabase: SupabaseClient,
): Promise<SupabaseRetailerOnboardingScope[]> {
  const { data, error } = await supabase.rpc("get_lokli_retailer_onboarding_scopes_v1");
  if (error) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Unable to load retailer onboarding stores. Please retry.",
    });
  }
  if (!Array.isArray(data)) return [];

  return data.flatMap((value: unknown) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
    const row = value as Partial<OnboardingScopeRow>;
    const nonEmpty = (candidate: unknown): candidate is string =>
      typeof candidate === "string" && candidate.trim().length > 0;
    if (
      !nonEmpty(row.organization_id) ||
      !nonEmpty(row.organization_name) ||
      !nonEmpty(row.store_id) ||
      !nonEmpty(row.store_name) ||
      !nonEmpty(row.store_role) ||
      (row.organization_role !== "owner" && row.organization_role !== "admin") ||
      (row.organization_status !== "pending" && row.organization_status !== "active") ||
      (row.store_status !== "draft" && row.store_status !== "active")
    ) return [];
    return [{
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      organizationRole: row.organization_role,
      organizationStatus: row.organization_status,
      storeId: row.store_id,
      storeName: row.store_name,
      storeRole: row.store_role,
      storeStatus: row.store_status,
    }];
  });
}
