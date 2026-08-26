import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { demoProducts, getBrandSkuBadges } from "../client/src/data/demoCatalog";
import { filterBrandDiscoveryProducts, sortBrandDiscoveryProducts } from "../client/src/pages/RetailerHub";

describe("Retailer Brand Discovery", () => {
  it("filters catalog SKUs by category, pack size, and search text", () => {
    const results = filterBrandDiscoveryProducts(demoProducts, "milk", "Dairy", "1L");
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe("Taaza Milk");
  });

  it("sorts matching SKUs by price in either direction without mutating input", () => {
    const source = demoProducts.slice(0, 3);
    const lowToHigh = sortBrandDiscoveryProducts(source, "price-low");
    const highToLow = sortBrandDiscoveryProducts(source, "price-high");
    expect(lowToHigh.map(item => item.price)).toEqual([...lowToHigh.map(item => item.price)].sort((a, b) => a - b));
    expect(highToLow.map(item => item.price)).toEqual([...highToLow.map(item => item.price)].sort((a, b) => b - a));
    expect(source.map(item => item.id)).toEqual(demoProducts.slice(0, 3).map(item => item.id));
  });

  it("labels curated bestseller and newly added SKUs", () => {
    expect(getBrandSkuBadges("mdh")).toContain("Bestseller");
    expect(getBrandSkuBadges("amul-butter")).toContain("Newly added");
  });

  it("renders bulk selection and accessible in-page preview affordances", () => {
    const source = fs.readFileSync(new URL("../client/src/pages/RetailerHub.tsx", import.meta.url), "utf8");
    expect(source).toContain("Search this brand’s SKUs");
    expect(source).toContain("Bulk add");
    expect(source).toContain("Select ${product.name}");
    expect(source).toContain("group-focus-within:block");
    expect(source).toContain("loading=\"lazy\"");
  });
});
