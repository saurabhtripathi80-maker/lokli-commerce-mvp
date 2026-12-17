import type { LokliAuthorizationContext, LokliStoreMembership } from "@/contexts/SupabaseAuthContext";

export type RetailerWorkspaceAccess = {
  operationalStore: LokliStoreMembership | undefined;
  onboardingStore: LokliStoreMembership | undefined;
  organizationAdmin: boolean;
};

/**
 * Only active retailer organisations and active stores may enter operational
 * workspaces. Draft stores are routed to onboarding for owner/admin setup.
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

  const operationalStore = storeMemberships.find((membership) =>
    membership.status === "active" &&
    activeRetailerOrganizationIds.has(membership.organization_id) &&
    membership.store.some((store) => store.status === "active"),
  );

  const onboardingStore = operationalStore ? undefined : storeMemberships.find((membership) =>
    membership.status === "active" &&
    setupEligibleOrganizationIds.has(membership.organization_id) &&
    ["owner", "admin", "manager"].includes(membership.role) &&
    membership.store.some((store) => store.status === "draft"),
  );

  const organizationAdmin = organizationMemberships.some((membership) =>
    membership.status === "active" &&
    ["owner", "admin"].includes(membership.role) &&
    membership.organization.some((organization) =>
      organization.organization_type === "retailer" &&
      organization.status === "active",
    ),
  );

  return { operationalStore, onboardingStore, organizationAdmin };
}
