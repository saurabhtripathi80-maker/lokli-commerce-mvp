import { describe, expect, it } from "vitest";
import type { LokliAuthorizationContext } from "@/contexts/SupabaseAuthContext";
import { resolveRetailerWorkspaceAccess } from "@/lib/retailerWorkspaceAccess";

function authorization({
  organizationType = "retailer",
  organizationStatus = "pending",
  organizationRole = "owner",
  organizationMembershipStatus = "active",
  storeStatus = "draft",
  storeMembershipStatus = "active",
  storeRole = "owner",
}: {
  organizationType?: "retailer" | "supplier" | "brand";
  organizationStatus?: "pending" | "active" | "suspended";
  organizationRole?: "owner" | "admin" | "manager" | "staff" | "viewer";
  organizationMembershipStatus?: "invited" | "active" | "suspended";
  storeStatus?: "draft" | "active" | "suspended";
  storeMembershipStatus?: "invited" | "active" | "suspended";
  storeRole?: "owner" | "admin" | "manager" | "cashier" | "stock_manager" | "viewer";
} = {}): LokliAuthorizationContext {
  return {
    userId: "user-1",
    email: "retailer@example.test",
    profileExists: true,
    organizationMemberships: [{
      id: "org-membership-1",
      organization_id: "org-1",
      role: organizationRole,
      status: organizationMembershipStatus,
      organization: [{
        id: "org-1",
        name: "ABC MART",
        organization_type: organizationType,
        status: organizationStatus,
      }],
    }],
    storeMemberships: [{
      id: "store-membership-1",
      store_id: "store-1",
      organization_id: "org-1",
      role: storeRole,
      status: storeMembershipStatus,
      store: [{
        id: "store-1",
        name: "ABC MART",
        status: storeStatus,
        locality: "Gomti Nagar",
        city: "Lucknow",
      }],
    }],
  };
}

describe("activation-free retailer workspace access", () => {
  it("routes an eligible pending organisation and draft store directly to operations", () => {
    const result = resolveRetailerWorkspaceAccess(authorization());
    expect(result.operationalStore?.store_id).toBe("store-1");
    expect(result.onboardingStore).toBeUndefined();
    expect(result.organizationAdmin).toBe(true);
  });

  it("keeps active retailer stores available", () => {
    const result = resolveRetailerWorkspaceAccess(authorization({
      organizationStatus: "active",
      storeStatus: "active",
      organizationRole: "manager",
      storeRole: "manager",
    }));
    expect(result.operationalStore?.store_id).toBe("store-1");
  });

  it("does not admit suspended stores or memberships", () => {
    expect(resolveRetailerWorkspaceAccess(authorization({ storeStatus: "suspended" })).operationalStore).toBeUndefined();
    expect(resolveRetailerWorkspaceAccess(authorization({ storeMembershipStatus: "suspended" })).operationalStore).toBeUndefined();
  });

  it("does not admit pending supplier organisations as retailer workspaces", () => {
    expect(resolveRetailerWorkspaceAccess(authorization({ organizationType: "supplier" })).operationalStore).toBeUndefined();
  });

  it("does not admit a pending organisation without owner/admin setup authority", () => {
    expect(resolveRetailerWorkspaceAccess(authorization({
      organizationRole: "manager",
      storeRole: "manager",
    })).operationalStore).toBeUndefined();
  });
});
