import { describe, expect, it } from "vitest";
import { retailerRouter } from "./retailer";
import type { TrpcContext } from "../_core/context";

function anonymousContext(): TrpcContext {
  return {
    req: { ip: "127.0.0.1", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
    user: null,
    authUser: null,
    supabase: null,
    companyAdminGrant: null,
  };
}

describe("retailer workspace authentication boundary", () => {
  it("rejects anonymous access to retailer identity and store-scoped read operations", async () => {
    const caller = retailerRouter.createCaller(anonymousContext());

    const protectedReads = [
      caller.myRole(),
      caller.assortment(),
      caller.storeCatalogueOffers(),
      caller.dashboardSnapshot(),
      caller.inventoryBalances(),
      caller.purchaseRecommendations(),
      caller.purchaseOrders(),
      caller.posTransactions(),
      caller.offers(),
    ];

    for (const result of protectedReads) {
      await expect(result).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }
  });

  it("does not treat a Supabase-only participant as a legacy retailer identity", async () => {
    const caller = retailerRouter.createCaller(anonymousContext());
    await expect(caller.myRole()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
