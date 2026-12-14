import { describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({
  listRetailerOnboardingCandidates: vi.fn(),
  provisionRetailerMembership: vi.fn(),
  listCustomerAccountLinkCandidates: vi.fn(),
  provisionCustomerMembership: vi.fn(),
  requireCustomerRecord: vi.fn(),
  requireRetailerScope: vi.fn(),
  assertRetailCustomerAccess: vi.fn(),
  getCustomerLoyalty: vi.fn(),
  redeemCustomerPoints: vi.fn(),
  getDb: vi.fn(),
  makeRequest: vi.fn(),
}));

vi.mock("./_core/map", () => ({ makeRequest: mocks.makeRequest }));

vi.mock("./db", async importOriginal => {
  const actual = await importOriginal<typeof import("./db")>();
  return {
    ...actual,
    getDb: mocks.getDb,
  };
});

vi.mock("./_core/retailerOnboarding", () => ({
  listRetailerOnboardingCandidates: mocks.listRetailerOnboardingCandidates,
  provisionRetailerMembership: mocks.provisionRetailerMembership,
  listCustomerAccountLinkCandidates: mocks.listCustomerAccountLinkCandidates,
  provisionCustomerMembership: mocks.provisionCustomerMembership,
}));

vi.mock("./_core/retailerAccess", () => ({
  requireCustomerRecord: mocks.requireCustomerRecord,
  requireRetailerScope: mocks.requireRetailerScope,
  assertRetailCustomerAccess: mocks.assertRetailCustomerAccess,
}));

vi.mock("./loyalty", () => ({
  awardLoyaltyEvent: vi.fn(),
  getCustomerLoyalty: mocks.getCustomerLoyalty,
  redeemCustomerPoints: mocks.redeemCustomerPoints,
}));

import { platformRouter } from "./routers/platform";

const adminCtx = {
  user: { id: 1, openId: "admin-test", role: "admin", name: "Admin", email: "admin@test.local" },
} as TrpcContext;
const customerCtx = {
  user: { id: 22, openId: "customer-test", role: "user", name: "Customer", email: "customer@test.local" },
} as TrpcContext;

describe("platform onboarding and loyalty access", () => {
  it("rejects legacy-only sessions for the Supabase-backed address lookup", async () => {
    await expect(platformRouter.createCaller(customerCtx).addressSearch({ query: "Gorakhpur" }))
      .rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mocks.makeRequest).not.toHaveBeenCalled();
  });

  it("allows a verified Supabase-only participant to use address lookup", async () => {
    mocks.makeRequest.mockResolvedValue({
      results: [{
        place_id: "place-1",
        formatted_address: "Gorakhpur, Uttar Pradesh, India",
        geometry: { location: { lat: 26.7606, lng: 83.3732 } },
      }],
    });
    const caller = platformRouter.createCaller({
      user: null,
      authUser: { id: "supabase-customer-uuid" },
      supabase: {} as NonNullable<TrpcContext["supabase"]>,
    } as TrpcContext);

    await expect(caller.addressSearch({ query: "Gorakhpur" })).resolves.toEqual([{
      placeId: "place-1",
      label: "Gorakhpur, Uttar Pradesh, India",
      lat: 26.7606,
      lng: 83.3732,
    }]);
    expect(mocks.makeRequest).toHaveBeenCalledWith("/geocode/json", {
      address: "Gorakhpur",
      region: "in",
      language: "en",
    });
  });

  it("keeps retailer onboarding candidate lists admin-only", async () => {
    await expect(platformRouter.createCaller(customerCtx).adminRetailerOnboarding())
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("keeps retailer membership provisioning admin-only and records the acting admin", async () => {
    mocks.provisionRetailerMembership.mockResolvedValue({ provisioned: true, userId: 22, companyId: 30, storeId: 40 });
    const result = await platformRouter.createCaller(adminCtx).provisionRetailerMembership({
      userId: 22,
      companyId: 30,
      storeId: 40,
    });
    expect(result.provisioned).toBe(true);
    expect(mocks.provisionRetailerMembership).toHaveBeenCalledWith({
      userId: 22,
      companyId: 30,
      storeId: 40,
      actorUserId: 1,
    });
  });

  it("keeps customer account linking admin-only", async () => {
    await expect(platformRouter.createCaller(customerCtx).provisionCustomerMembership({
      userId: 22,
      customerId: 88,
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("derives the customer loyalty record from the authenticated account", async () => {
    mocks.requireCustomerRecord.mockResolvedValue({ customerId: 88, storeId: 40 });
    mocks.getCustomerLoyalty.mockResolvedValue({ points: 90, history: [], catalog: [], redemptions: [] });

    const result = await platformRouter.createCaller(customerCtx).customerLoyalty();

    expect(result.points).toBe(90);
    expect(mocks.requireCustomerRecord).toHaveBeenCalledWith(22);
    expect(mocks.getCustomerLoyalty).toHaveBeenCalledWith(88, 40);
  });

  it("does not accept a customer id when redeeming loyalty points", async () => {
    mocks.requireCustomerRecord.mockResolvedValue({ customerId: 88, storeId: 40 });
    mocks.redeemCustomerPoints.mockResolvedValue({ persisted: true, points: 65, redeemed: "Delivery credit" });

    const caller = platformRouter.createCaller(customerCtx);
    await expect(caller.redeemLoyalty({ itemId: 3 })).resolves.toMatchObject({ points: 65 });
    expect(mocks.redeemCustomerPoints).toHaveBeenCalledWith(88, 3, 40);
    await caller.redeemLoyalty({ customerId: 999, itemId: 3 } as never);
    expect(mocks.redeemCustomerPoints).toHaveBeenLastCalledWith(88, 3, 40);
  });

  it("scopes retailer loyalty rules to the authenticated store and its own customer", async () => {
    mocks.requireRetailerScope.mockResolvedValue({ companyId: 30, storeId: 40 });
    mocks.assertRetailCustomerAccess.mockResolvedValue(undefined);
    mocks.getDb.mockResolvedValue({ insert: () => ({ values: () => ({ onDuplicateKeyUpdate: vi.fn().mockResolvedValue(undefined) }) }) });

    const caller = platformRouter.createCaller({
      user: { id: 7, openId: "retailer-test", role: "user", name: "Retailer", email: "retailer@test.local" },
    } as TrpcContext);
    await caller.configurePartnerRule({
      beneficiaryId: 88,
      pointsPerOrder: 10,
      pointsPerRepayment: 20,
      creditThreshold: 500,
      creditLimitMinor: 100000,
    });

    expect(mocks.assertRetailCustomerAccess).toHaveBeenCalledWith(40, 88);
  });
});
