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

  it("uses supplier lead time and rounds replenishment up to MOQ", () => {
    const [recommendation] = buildPurchaseRecommendations([{ productHandle: demoProducts[0].id, availableQuantity: 6, reorderPoint: 10, supplierCompanyId: 17, supplierName: "Gorakhpur Wholesale Hub", supplierMoq: 24, supplierLeadTimeDays: 4 }], 42);
    expect(recommendation).toMatchObject({ supplier: "Gorakhpur Wholesale Hub", supplierCompanyId: 17, supplierMoq: 24, supplierLeadTimeDays: 4 });
    expect(recommendation.recommendedPurchase % 24).toBe(0);
    expect(recommendation.reason).toContain("4-day supplier lead time");
  });

  it("returns no purchase action when all inventory is above reorder points", () => {
    expect(buildPurchaseRecommendations([{ productHandle: demoProducts[0].id, availableQuantity: 24, reorderPoint: 8 }], 20)).toEqual([]);
  });
});
