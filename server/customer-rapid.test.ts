import { describe, expect, it } from "vitest";
import { customerSearchMatch, customerSearchSuggestions, getCustomerQuickReorderProducts, getNearbyStoreOffers, rapidSearchTerms, storeRegions } from "../client/src/pages/CustomerHome";
import { brandDirectory, demoProducts } from "../client/src/data/demoCatalog";

describe("LOKLI rapid-commerce customer discovery", () => {
  it("provides concise quick-search prompts for common essentials", () => {
    expect(rapidSearchTerms).toEqual(["Milk", "Bread", "Eggs", "Noodles", "Tea", "Biscuits"]);
  });

  it("returns product autosuggestions only after a meaningful query", () => {
    expect(customerSearchSuggestions("m").length).toBe(0);
    expect(customerSearchSuggestions("milk").some(product => product.id === "amul-taaza")).toBe(true);
    expect(customerSearchSuggestions("salt")[0]?.name).toContain("Salt");
  });

  it("exposes brand profiles with quality context and purchase-ready products", () => {
    expect(brandDirectory).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "MSME", qualityStandard: expect.stringContaining("FSSAI") }),
      expect.objectContaining({ type: "Emerging" }),
      expect.objectContaining({ type: "Neutral" }),
    ]));
    expect(brandDirectory.every(brand => brand.productIds.length > 0)).toBe(true);
  });

  it("matches pack sizes, Hinglish aliases, and common spelling variations", () => {
    const atta = demoProducts.find(product => product.id === "aashirvaad-atta")!;
    const milk = demoProducts.find(product => product.id === "amul-taaza")!;
    expect(customerSearchMatch(atta, "5 kg atta")).toBe(true);
    expect(customerSearchMatch(atta, "ashirwad aata")).toBe(true);
    expect(customerSearchMatch(milk, "doodh")).toBe(true);
  });

  it("builds a private Quick Reorder list from favorites and recent views", () => {
    const products = getCustomerQuickReorderProducts(["maggi-70g", "amul-taaza"], ["maggi-70g", "aashirvaad-atta", "missing-product"]);
    expect(products.map(product => product.id)).toEqual(["maggi-70g", "amul-taaza", "aashirvaad-atta"]);
    expect(getCustomerQuickReorderProducts([], [])).toEqual([]);
  });

  it("exposes local-first region filters for store and maker discovery", () => {
    expect(storeRegions).toEqual(["All local", "Gorakhpur", "Lucknow", "Varanasi", "UP", "Bihar"]);
  });

  it("compares nearby store offers and identifies the best value", () => {
    const offers = getNearbyStoreOffers("surf-matic-2kg", 349);
    expect(offers).toHaveLength(3);
    expect(offers.find(offer => offer.price === Math.min(...offers.filter(item => item.stock !== "Unavailable").map(item => item.price)))?.storeName).toBe("Sharma General Store");
    expect(offers.find(offer => offer.stock === "Unavailable")?.storeName).toBe("Fresh Basket Local");
  });

  it("keeps the local quick-add catalogue immediately searchable", () => {
    const searchResult = demoProducts.filter(product => `${product.name} ${product.brand} ${product.category}`.toLowerCase().includes("milk"));
    expect(searchResult.some(product => product.id === "amul-taaza")).toBe(true);
  });
});
