import { describe, expect, it } from "vitest";
import { rapidSearchTerms } from "../client/src/pages/CustomerHome";
import { customerCategories, customerPromos, demoProducts } from "../client/src/data/demoCatalog";

describe("LOKLI rapid-commerce customer discovery", () => {
  it("provides concise quick-search prompts for common essentials", () => {
    expect(rapidSearchTerms).toEqual(["Milk", "Bread", "Eggs", "Noodles", "Tea", "Biscuits"]);
  });

  it("exposes the requested local-commerce category taxonomy", () => {
    expect(customerCategories).toHaveLength(19);
    expect(customerCategories.map(category => category.name)).toContain("Dairy, Bread & Eggs");
    expect(customerCategories.map(category => category.name)).toContain("Pharma & Wellness");
    expect(customerCategories.map(category => category.name)).toContain("Pet Care");
  });

  it("keeps supplied promotional creatives connected to rapid-commerce destinations", () => {
    expect(customerPromos).toHaveLength(4);
    expect(customerPromos.map(promo => promo.image)).toEqual([
      "/manus-storage/grocery-essentials_ccdcacbc.jpg",
      "/manus-storage/baby-care_f40561f4.avif",
      "/manus-storage/pharmacy_675d1dc6.avif",
      "/manus-storage/pet-care_d4797e14.avif",
    ]);
  });

  it("keeps the local quick-add catalogue immediately searchable", () => {
    const searchResult = demoProducts.filter(product => `${product.name} ${product.brand} ${product.category}`.toLowerCase().includes("milk"));
    expect(searchResult.some(product => product.id === "amul-taaza")).toBe(true);
  });
});
