import type { SupabaseClient } from "@supabase/supabase-js";
import { TRPCError } from "@trpc/server";

type OrganizationMembershipRow = {
  organization_id: string;
  role: "owner" | "admin" | "manager" | "staff" | "viewer";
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
  organizationRole: OrganizationMembershipRow["role"];
  storeId: string;
  storeName: string;
};

/**
 * Resolves active retailer organization memberships to active stores.
 * Reads use the caller-scoped client, leaving PostgreSQL RLS as the final
 * authorization boundary. No email or legacy numeric identity is used.
 *
 * Store-only memberships are deliberately not accepted yet: the current
 * organizations SELECT policy does not expose organization metadata to a
 * store-only member. That policy needs a separately reviewed, least-privilege
 * change before store-only staff can be safely resolved here.
 */
export async function listSupabaseRetailerScopes(
  supabase: SupabaseClient,
  userId: string,
): Promise<SupabaseRetailerScope[]> {
  const { data: membershipData, error: membershipError } = await supabase
    .from("organization_memberships")
    .select("organization_id, role")
    .eq("user_id", userId)
    .eq("status", "active");

  if (membershipError) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Unable to verify retailer membership. Please retry.",
    });
  }

  const memberships = (membershipData ?? []) as OrganizationMembershipRow[];
  if (memberships.length === 0) return [];

  const organizationIds = Array.from(new Set(memberships.map((membership) => membership.organization_id)));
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
  const organizationById = new Map(organizations.map((organization) => [organization.id, organization]));
  if (organizationById.size === 0) return [];

  const roleByOrganizationId = new Map(
    memberships.map((membership) => [membership.organization_id, membership.role]),
  );

  // RLS restricts this result to stores the authenticated caller may read.
  const { data: storeData, error: storeError } = await supabase
    .from("stores")
    .select("id, organization_id, name, status")
    .in("organization_id", Array.from(organizationById.keys()))
    .eq("status", "active");

  if (storeError) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Unable to verify retailer store access. Please retry.",
    });
  }

  return ((storeData ?? []) as StoreRow[]).flatMap((store) => {
    const organization = organizationById.get(store.organization_id);
    const organizationRole = roleByOrganizationId.get(store.organization_id);
    if (!organization || !organizationRole || store.status !== "active") return [];

    return [{
      organizationId: organization.id,
      organizationName: organization.name,
      organizationRole,
      storeId: store.id,
      storeName: store.name,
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
