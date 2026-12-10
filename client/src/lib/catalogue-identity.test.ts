import { describe, expect, it } from "vitest";
import {
  extractProductVariantTokens,
  normalizeCatalogueText,
  rankCatalogueCandidates,
  scoreCatalogueCandidate,
  suggestCatalogueCategoryNames,
} from "./catalogue-identity";

describe("Indian catalogue identity matching", () => {
  it("normalizes case, punctuation and spacing without changing semantic words", () => {
    expect(normalizeCatalogueText("  Aashirvaad Atta — 1 KG ")).toBe("aashirvaad atta 1 kg");
  });

  it("prioritizes exact barcode identity", () => {
    expect(scoreCatalogueCandidate(
      { title: "Different title", brand: "Other", pack: "1 kg", barcode: "5012345670003" },
      { title: "Aashirvaad Atta", brand: "ITC", pack: "5 kg", barcode: "5012345670003" },
    ).score).toBe(100);
  });

  it("scores exact brand, title and pack as a strong possible duplicate", () => {
    const result = scoreCatalogueCandidate(
      { title: "Aashirvaad Atta", brand: "Aashirvaad", pack: "5 kg" },
      { title: "Aashirvaad Atta", brand: "Aashirvaad", pack: "5 kg" },
    );
    expect(result.score).toBe(95);
    expect(result.reasons).toContain("Pack label matches");
  });

  it("does not treat a different flavour or variant as a duplicate", () => {
    const result = scoreCatalogueCandidate(
      { title: "Instant Noodles Masala", brand: "Example", pack: "70 g" },
      { title: "Instant Noodles Tomato", brand: "Example", pack: "70 g" },
    );
    expect(result.score).toBeLessThan(50);
    expect(result.reasons).toContain("Variant/flavour differs — do not merge");
    expect(extractProductVariantTokens("Noodles Masala 70 g")).not.toEqual(extractProductVariantTokens("Noodles Tomato 70 g"));
  });

  it("ranks candidates but leaves fuzzy matches as suggestions only", () => {
    const ranked = rankCatalogueCandidates(
      { title: "Aashirvaad Atta", brand: "Aashirvaad", pack: "5 kg" },
      [
        { title: "Aashirvaad Atta", brand: "Aashirvaad", pack: "5 kg", id: "exact" },
        { title: "Wheat Flour", brand: "Other", pack: "1 kg", id: "unrelated" },
      ],
    );
    expect(ranked.map((x) => x.id)).toEqual(["exact"]);
  });

  it("suggests categories only when a known category label exists", () => {
    expect(suggestCatalogueCategoryNames("Aashirvaad Atta 5 kg", ["Atta, Flour & Grains", "Dairy & Eggs"]))
      .toEqual(["Atta, Flour & Grains"]);
    expect(suggestCatalogueCategoryNames("Unknown item", ["Dairy & Eggs"])).toEqual([]);
  });
});
