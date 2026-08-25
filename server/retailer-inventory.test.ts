import { describe, expect, it } from "vitest";
import { getInventoryStatus, isBelowReorderPoint, validateInventoryInput } from "@shared/retailerInventory";

describe("retailer add inventory", () => {
  it("marks stock at or below the reorder point as low stock", () => {
    expect(getInventoryStatus(12, 12)).toBe("Low stock");
    expect(getInventoryStatus(6, 12)).toBe("Low stock");
  });

  it("marks stock above the reorder point as in stock", () => {
    expect(getInventoryStatus(13, 12)).toBe("In stock");
  });

  it("identifies stock below the reorder point for visual alerts", () => {
    expect(isBelowReorderPoint(11, 12)).toBe(true);
    expect(isBelowReorderPoint(12, 12)).toBe(false);
  });

  it("rejects zero or negative purchase prices", () => {
    expect(validateInventoryInput({ purchasePrice: "0", sku: "SKU-9001", existingSkus: [] })).toBe("Purchase price must be greater than ₹0.");
    expect(validateInventoryInput({ purchasePrice: "-5", sku: "SKU-9001", existingSkus: [] })).toBe("Purchase price must be greater than ₹0.");
  });

  it("rejects duplicate SKUs without regard to case", () => {
    expect(validateInventoryInput({ purchasePrice: "205", sku: "sku-1040", existingSkus: ["SKU-1040"] })).toBe("That SKU already exists in this inventory list.");
    expect(validateInventoryInput({ purchasePrice: "205", sku: "SKU-9001", existingSkus: ["SKU-1040"] })).toBeNull();
  });
});
