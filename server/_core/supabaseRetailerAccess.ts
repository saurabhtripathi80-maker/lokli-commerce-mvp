import type { SupabaseClient } from "@supabase/supabase-js";
import { TRPCError } from "@trpc/server";

type OrganizationMembershipRow = {
  organization_id: string;
  role: "owner" | "admin" | "manager" | "staff" | "viewer";
};

type StoreMembershipRow = {
  store_id: string;
  organization_id: string;
  role: "owner" | "admin" | "manager" | "cashier" | "stock_manager" | "viewer";
};

type OrganizationRow = {
  id: string;
  name: string;
  organization_type: string;
  status: string;
};

type StoreRow = {
  id: string;
  organization_id: string;
  name: string;
  status: string;
};

export type SupabaseRetailerScope = {
  organizationId: string;
  organizationName: string | null;
  organizationRole: OrganizationMembershipRow["role"] | null;
  storeId: string;
  storeName: string;
  storeRole: StoreMembershipRow["role"] | null;
};

/**
 * Resolves active retailer organization and store memberships for the verified
 * Supabase user. All reads use the caller-scoped client; PostgreSQL RLS remains
 * the final authorization boundary. Store-only users receive only stores
 * explicitly returned by their own active store membership.
 */
export async function listSupabaseRetailerScopes(
  supabase: SupabaseClient,
  userId: string,
): Promise<SupabaseRetailerScope[]> {
  const [organizationMembershipResult, storeMembershipResult] = await Promise.all([
    supabase
      .from("organization_memberships")
      .select("organization_id, role")
      .eq("user_id", userId)
      .eq("status", "active"),
    supabase
      .from("store_memberships")
      .select("store_id, organization_id, role")
      .eq("user_id", userId)
      .eq("status", "active"),
  ]);

  if (organizationMembershipResult.error || storeMembershipResult.error) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Unable to verify retailer membership. Please retry.",
    });
  }

  const organizationMemberships =
    (organizationMembershipResult.data ?? []) as OrganizationMembershipRow[];
  const storeMemberships = (storeMembershipResult.data ?? []) as StoreMembershipRow[];

  const organizationIds = Array.from(new Set(
    organizationMemberships.map((membership) => membership.organization_id),
  ));
  const storeIds = Array.from(new Set(
    storeMemberships.map((membership) => membership.store_id),
  ));

  const [organizationResult, organizationStoreResult, directStoreResult] = await Promise.all([
    organizationIds.length
      ? supabase
          .from("organizations")
          .select("id, name, organization_type, status")
          .in("id", organizationIds)
          .eq("organization_type", "retailer")
          .eq("status", "active")
      : Promise.resolve({ data: [], error: null }),
    organizationIds.length
      ? supabase
          .from("stores")
          .select("id, organization_id, name, status")
          .in("organization_id", organizationIds)
          .eq("status", "active")
      : Promise.resolve({ data: [], error: null }),
    storeIds.length
      ? supabase
          .from("stores")
          .select("id, organization_id, name, status")
          .in("id", storeIds)
          .eq("status", "active")
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (organizationResult.error || organizationStoreResult.error || directStoreResult.error) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Unable to verify retailer store access. Please retry.",
    });
  }

  const organizations = (organizationResult.data ?? []) as OrganizationRow[];
  const organizationById = new Map(organizations.map((organization) => [organization.id, organization]));
  const organizationRoleById = new Map(
    organizationMemberships.map((membership) => [membership.organization_id, membership.role]),
  );
  const storeRoleById = new Map(
    storeMemberships.map((membership) => [membership.store_id, membership]),
  );

  const storesById = new Map<string, StoreRow>();
  for (const store of [
    ...((organizationStoreResult.data ?? []) as StoreRow[]),
    ...((directStoreResult.data ?? []) as StoreRow[]),
  ]) {
    if (store.status === "active") storesById.set(store.id, store);
  }

  return Array.from(storesById.values()).flatMap((store) => {
    const organization = organizationById.get(store.organization_id);
    const organizationRole = organizationRoleById.get(store.organization_id) ?? null;
    const directMembership = storeRoleById.get(store.id);
    const hasDirectMembership =
      directMembership?.organization_id === store.organization_id;

    // For an organization-level membership, organization metadata must be
    // visible and identify an active retailer. Store-only membership does not
    // need organization metadata, which its current RLS policy intentionally hides.
    if (organizationRole && (!organization || organization.organization_type !== "retailer" || organization.status !== "active")) {
      return [];
    }

    if (!organizationRole && !hasDirectMembership) return [];

    return [{
      organizationId: store.organization_id,
      organizationName: organization?.name ?? null,
      organizationRole,
      storeId: store.id,
      storeName: store.name,
      storeRole: hasDirectMembership ? directMembership.role : null,
    }];
  });
}

/** Requires an explicit store ID; a multi-store account is never silently scoped to its first store. */
export async function requireSupabaseRetailerScope(
  supabase: SupabaseClient,
  userId: string,
  storeId: string,
): Promise<SupabaseRetailerScope> {
  const scopes = await listSupabaseRetailerScopes(supabase, userId);
  const scope = scopes.find((candidate) => candidate.storeId === storeId);

  if (!scope) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You do not have active access to this retailer store.",
    });
  }

  return scope;
}
