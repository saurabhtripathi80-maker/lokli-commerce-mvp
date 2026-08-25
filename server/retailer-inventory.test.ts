import { describe, expect, it } from "vitest";
import { applyInventorySale, filterLowStockRows, getInventoryStatus, isBelowReorderPoint, validateInventoryInput, validateReorderPoint } from "@shared/retailerInventory";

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

  it("filters sample inventory rows to low-stock rows only", () => {
    const rows = [{ stock: "In stock" as const, name: "A" }, { stock: "Low stock" as const, name: "B" }];
    expect(filterLowStockRows(rows, true).map(row => row.name)).toEqual(["B"]);
    expect(filterLowStockRows(rows, false)).toHaveLength(2);
  });

  it("deducts sold quantities from sample inventory and clamps at zero", () => {
    const rows = [{ id: "maggi-70g", current: 6, name: "2-Minute Noodles" }, { id: "tata-salt-1kg", current: 20, name: "Tata Salt" }];
    expect(applyInventorySale(rows, { "maggi-70g": 2, "tata-salt-1kg": 4 })).toEqual([{ id: "maggi-70g", current: 4, name: "2-Minute Noodles" }, { id: "tata-salt-1kg", current: 16, name: "Tata Salt" }]);
    expect(applyInventorySale(rows, { "maggi-70g": 99 })[0].current).toBe(0);
  });

  it("accepts whole-number reorder points and rejects invalid values", () => {
    expect(validateReorderPoint("18")).toBeNull();
    expect(validateReorderPoint("0")).toBeNull();
    expect(validateReorderPoint("2.5")).toBe("Reorder point must be a whole number of 0 or more.");
    expect(validateReorderPoint("-1")).toBe("Reorder point must be a whole number of 0 or more.");
  });
});
