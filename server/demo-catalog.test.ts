import { describe, expect, it } from "vitest";
import { demoCategories, demoProducts } from "../client/src/data/demoCatalog";

describe("LOKLI customer demo catalogue", () => {
  it("provides 20 unique sample FMCG products and at least eight browsing categories", () => {
    expect(demoProducts).toHaveLength(20);
    expect(new Set(demoProducts.map(product => product.id)).size).toBe(20);
    expect(demoCategories.length).toBeGreaterThanOrEqual(8);
  });

  it("keeps all displayed prices at or below the explicitly marked sample MRP", () => {
    expect(demoProducts.every(product => product.price <= product.mrp)).toBe(true);
    expect(demoProducts.find(product => product.id === "maggi-70g")).toMatchObject({ mrp: 14, price: 12 });
    expect(demoProducts.find(product => product.id === "amul-butter")).toMatchObject({ mrp: 62, price: 58 });
  });
});
