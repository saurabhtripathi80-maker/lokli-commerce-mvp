import { describe, expect, it } from "vitest";
import { getInventoryStatus } from "@shared/retailerInventory";

describe("retailer add inventory", () => {
  it("marks stock at or below the reorder point as low stock", () => {
    expect(getInventoryStatus(12, 12)).toBe("Low stock");
    expect(getInventoryStatus(6, 12)).toBe("Low stock");
  });

  it("marks stock above the reorder point as in stock", () => {
    expect(getInventoryStatus(13, 12)).toBe("In stock");
  });
});
