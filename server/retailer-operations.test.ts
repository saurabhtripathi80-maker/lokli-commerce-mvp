import { describe, expect, it } from "vitest";
import { platformMenus } from "../client/src/components/PlatformTopbar";
import { promotionTypes } from "../client/src/pages/RetailerPromotions";
import { reorderRows } from "../client/src/pages/RetailerReorder";

describe("LOKLI retailer operations", () => {
  it("exposes inventory, POS, reorder, and promotion destinations in the retailer menu", () => {
    const labels = platformMenus.retailer.map(item => item.label);
    expect(labels).toEqual(expect.arrayContaining(["Inventory", "POS / Billing", "Purchasing", "Offers", "Business insights", "Khata / Credit"]));
  });

  it("prioritizes low-stock rows and provides suggested reorder quantities", () => {
    const lowStock = reorderRows.filter(row => row.current <= row.reorderPoint);
    expect(lowStock.length).toBeGreaterThan(0);
    expect(lowStock.every(row => row.suggested > row.current)).toBe(true);
  });

  it("supports offers, discounts, retailer credit, festival, and coupon campaigns", () => {
    expect(promotionTypes.map(item => item.value)).toEqual(["offer", "discount", "credit", "festival", "coupon"]);
  });
});
