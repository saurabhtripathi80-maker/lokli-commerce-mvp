import { describe, expect, it } from "vitest";
import { rapidSearchTerms } from "../client/src/pages/CustomerHome";
import { demoProducts } from "../client/src/data/demoCatalog";

describe("LOKLI rapid-commerce customer discovery", () => {
  it("provides concise quick-search prompts for common essentials", () => {
    expect(rapidSearchTerms).toEqual(["Milk", "Bread", "Eggs", "Noodles", "Tea", "Biscuits"]);
  });

  it("keeps the local quick-add catalogue immediately searchable", () => {
    const searchResult = demoProducts.filter(product => `${product.name} ${product.brand} ${product.category}`.toLowerCase().includes("milk"));
    expect(searchResult.some(product => product.id === "amul-taaza")).toBe(true);
  });
});
