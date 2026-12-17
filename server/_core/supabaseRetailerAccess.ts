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
  organizationName: string;
  organizationRole: OrganizationMembershipRow["role"] | null;
  storeId: string;
  storeName: string;
  storeRole: StoreMembershipRow["role"] | null;
};

/**
 * Resolves only active retailer memberships and active stores for the verified
 * Supabase user. All reads use the caller-scoped client, so database RLS remains
 * the final authorization boundary. No email or legacy numeric identity is used.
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

  const organizationIds = [...new Set([
    ...organizationMemberships.map((membership) => membership.organization_id),
    ...storeMemberships.map((membership) => membership.organization_id),
  ])];

  if (organizationIds.length === 0) return [];

  const { data: organizationData, error: organizationError } = await supabase
    .from("organizations")
    .select("id, name, organization_type, status")
    .in("id", organizationIds)
    .eq("organization_type", "retailer")
    .eq("status", "active");

  if (organizationError) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Unable to verify retailer organization. Please retry.",
    });
  }

  const organizations = (organizationData ?? []) as OrganizationRow[];
  const activeOrganizationIds = new Set(organizations.map((organization) => organization.id));
  if (activeOrganizationIds.size === 0) return [];

  const activeOrganizationMemberships = organizationMemberships.filter(
    (membership) => activeOrganizationIds.has(membership.organization_id),
  );
  const activeStoreMemberships = storeMemberships.filter(
    (membership) => activeOrganizationIds.has(membership.organization_id),
  );
  const organizationRoleById = new Map(
    activeOrganizationMemberships.map((membership) => [membership.organization_id, membership.role]),
  );
  const storeRoleById = new Map(
    activeStoreMemberships.map((membership) => [membership.store_id, membership.role]),
  );

  // RLS limits this query to stores visible to this caller. We still verify
  // membership in application code before returning any scope.
  const { data: storeData, error: storeError } = await supabase
    .from("stores")
    .select("id, organization_id, name, status")
    .in("organization_id", [...activeOrganizationIds])
    .eq("status", "active");

  if (storeError) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Unable to verify retailer store access. Please retry.",
    });
  }

  const organizationById = new Map(organizations.map((organization) => [organization.id, organization]));
  const stores = (storeData ?? []) as StoreRow[];

  return stores.flatMap((store) => {
    const organization = organizationById.get(store.organization_id);
    const organizationRole = organizationRoleById.get(store.organization_id) ?? null;
    const storeRole = storeRoleById.get(store.id) ?? null;

    if (!organization || store.status !== "active" || (!organizationRole && !storeRole)) {
      return [];
    }

    return [{
      organizationId: organization.id,
      organizationName: organization.name,
      organizationRole,
      storeId: store.id,
      storeName: store.name,
      storeRole,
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
