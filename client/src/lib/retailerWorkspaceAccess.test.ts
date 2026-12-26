import { describe, expect, it } from "vitest";
import type { LokliAuthorizationContext } from "@/contexts/SupabaseAuthContext";
import { resolveRetailerWorkspaceAccess } from "./retailerWorkspaceAccess";

function authorization(overrides: Partial<LokliAuthorizationContext> = {}): LokliAuthorizationContext {
  return {
    userId: "user-1",
    email: "owner@example.test",
    profileExists: true,
    organizationMemberships: [{
      id: "org-member-1",
      organization_id: "org-1",
      role: "owner",
      status: "active",
      organization: [{ id: "org-1", name: "ABC MART", organization_type: "retailer", status: "pending" }],
    }],
    storeMemberships: [{
      id: "store-member-1",
      store_id: "store-1",
      organization_id: "org-1",
      role: "owner",
      status: "active",
      store: [{ id: "store-1", name: "ABC MART", status: "draft", locality: null, city: "Gorakhpur Sadar" }],
    }],
    ...overrides,
  };
}

describe("resolveRetailerWorkspaceAccess", () => {
  it("routes an eligible pending organisation and draft store directly to the full workspace", () => {
    const result = resolveRetailerWorkspaceAccess(authorization());
    expect(result.operationalStore?.store_id).toBe("store-1");
    expect(result.onboardingStore).toBeUndefined();
    expect(result.organizationAdmin).toBe(true);
  });

  it("allows operational access only for an active organisation and active store", () => {
    const context = authorization({
      organizationMemberships: [{
        id: "org-member-1",
        organization_id: "org-1",
        role: "owner",
        status: "active",
        organization: [{ id: "org-1", name: "ABC MART", organization_type: "retailer", status: "active" }],
      }],
      storeMemberships: [{
        id: "store-member-1",
        store_id: "store-1",
        organization_id: "org-1",
        role: "owner",
        status: "active",
        store: [{ id: "store-1", name: "ABC MART", status: "active", locality: null, city: "Gorakhpur Sadar" }],
      }],
    });
    const result = resolveRetailerWorkspaceAccess(context);
    expect(result.operationalStore?.store_id).toBe("store-1");
    expect(result.onboardingStore).toBeUndefined();
    expect(result.organizationAdmin).toBe(true);
  });

  it("does not grant onboarding to staff or suspended memberships", () => {
    const base = authorization();
    const staff = resolveRetailerWorkspaceAccess({
      ...base,
      organizationMemberships: base.organizationMemberships.map((membership) => ({ ...membership, role: "staff" })),
    });
    expect(staff.onboardingStore).toBeUndefined();

    const suspended = resolveRetailerWorkspaceAccess({
      ...base,
      storeMemberships: base.storeMemberships.map((membership) => ({ ...membership, status: "suspended" })),
    });
    expect(suspended.onboardingStore).toBeUndefined();
  });

  it("allows a draft store under an active retailer organisation to use the full workspace", () => {
    const base = authorization({
      organizationMemberships: [{
        id: "org-member-1",
        organization_id: "org-1",
        role: "owner",
        status: "active",
        organization: [{ id: "org-1", name: "ABC MART", organization_type: "retailer", status: "active" }],
      }],
    });
    const result = resolveRetailerWorkspaceAccess(base);
    expect(result.operationalStore?.store_id).toBe("store-1");
    expect(result.onboardingStore).toBeUndefined();
  });
});
