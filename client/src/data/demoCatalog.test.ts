import { describe, expect, it } from "vitest";
import { demoCategories, demoProducts } from "./demoCatalog";

describe("LOKLI demo FMCG catalogue", () => {
  it("contains the required 20 distinct sample products", () => {
    expect(demoProducts).toHaveLength(20);
    expect(new Set(demoProducts.map(product => product.id)).size).toBe(20);
  });

  it("keeps sample prices below MRP and provides a browsable category structure", () => {
    expect(demoCategories.length).toBeGreaterThanOrEqual(8);
    expect(demoProducts.every(product => product.price <= product.mrp)).toBe(true);
    expect(demoProducts.find(product => product.id === "maggi-70g")).toMatchObject({ mrp: 14, price: 12, pack: "70g" });
    expect(demoProducts.find(product => product.id === "amul-butter")).toMatchObject({ mrp: 62, price: 58, pack: "100g" });
  });
});
