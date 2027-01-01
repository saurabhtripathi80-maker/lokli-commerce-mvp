import type { LokliAuthorizationContext, LokliStoreMembership } from "@/contexts/SupabaseAuthContext";

export type RetailerWorkspaceAccess = {
  operationalStore: LokliStoreMembership | undefined;
  onboardingStore: LokliStoreMembership | undefined;
  organizationAdmin: boolean;
};

/**
 * Authenticated retailer owners/admins can use the complete workspace while
 * their organisation/store is pending or draft. Database RPCs remain the
 * authority for each operation; suspended memberships, organisations and
 * stores are never admitted here.
 */
export function resolveRetailerWorkspaceAccess(
  authorization: LokliAuthorizationContext | null | undefined,
): RetailerWorkspaceAccess {
  const organizationMemberships = authorization?.organizationMemberships ?? [];
  const storeMemberships = authorization?.storeMemberships ?? [];

  const activeRetailerOrganizationIds = new Set(
    organizationMemberships
      .filter((membership) =>
        membership.status === "active" &&
        membership.organization.some((organization) =>
          organization.organization_type === "retailer" &&
          organization.status === "active",
        ),
      )
      .map((membership) => membership.organization_id),
  );

  const setupEligibleOrganizationIds = new Set(
    organizationMemberships
      .filter((membership) =>
        membership.status === "active" &&
        ["owner", "admin"].includes(membership.role) &&
        membership.organization.some((organization) =>
          organization.organization_type === "retailer" &&
          ["pending", "active"].includes(organization.status),
        ),
      )
      .map((membership) => membership.organization_id),
  );

  const operationalStore = storeMemberships.find((membership) => {
    if (membership.status !== "active") return false;
    const storeIsUsable = membership.store.some((store) =>
      ["draft", "active"].includes(store.status),
    );
    if (!storeIsUsable) return false;
    return activeRetailerOrganizationIds.has(membership.organization_id) ||
      setupEligibleOrganizationIds.has(membership.organization_id);
  });

  // Kept for compatibility with callers that distinguish setup routes. The
  // activation-free flow intentionally sends eligible setup stores directly
  // into the normal operational workspace.
  const onboardingStore = undefined;

  const organizationAdmin = organizationMemberships.some((membership) =>
    membership.status === "active" &&
    ["owner", "admin"].includes(membership.role) &&
    membership.organization.some((organization) =>
      organization.organization_type === "retailer" &&
      ["pending", "active"].includes(organization.status),
    ),
  );

  return { operationalStore, onboardingStore, organizationAdmin };
}
