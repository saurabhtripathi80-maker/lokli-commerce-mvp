import { describe, expect, it } from "vitest";
import { buildPurchaseRecommendations } from "../client/src/components/RetailerDecisionDashboard";
import { demoProducts } from "../client/src/data/demoCatalog";

describe("Retailer decision dashboard", () => {
  it("turns low-stock inventory into ranked purchase recommendations", () => {
    const recommendations = buildPurchaseRecommendations([
      { productHandle: demoProducts[0].id, availableQuantity: 6, reorderPoint: 10 },
      { productHandle: demoProducts[1].id, availableQuantity: 30, reorderPoint: 10 },
    ], 42);
    expect(recommendations).toHaveLength(1);
    expect(recommendations[0]).toMatchObject({ productId: demoProducts[0].id, currentStock: 6, supplier: expect.any(String) });
    expect(recommendations[0].expectedDaysLeft).toBeGreaterThan(0);
    expect(recommendations[0].recommendedPurchase).toBeGreaterThan(0);
    expect(recommendations[0].estimatedCostMinor).toBeGreaterThan(0);
  });

  it("returns no purchase action when all inventory is above reorder points", () => {
    expect(buildPurchaseRecommendations([{ productHandle: demoProducts[0].id, availableQuantity: 24, reorderPoint: 8 }], 20)).toEqual([]);
  });
});
