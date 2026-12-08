import { describe, expect, it } from "vitest";
import { normalizeIndianPackSize } from "./pack-normalization";

describe("Indian pack size normalization", () => {
  it.each([
    ["1 kg", 1000, "g"],
    ["500 g", 500, "g"],
    ["1 litre", 1000, "ml"],
    ["750 ml", 750, "ml"],
    ["1 dozen", 12, "piece"],
    ["2 pair", 4, "piece"],
    ["pack of 6", 6, "piece"],
    ["10 tablets", 10, "tablet"],
    ["2 x 500 g", 1000, "g"],
    ["6 × 200 ml", 1200, "ml"],
  ])("normalizes %s", (label, quantity, unit) => {
    expect(normalizeIndianPackSize(label)).toMatchObject({ quantity, unit });
  });

  it("returns null for ambiguous or unsupported pack labels", () => {
    expect(normalizeIndianPackSize("family pack")).toBeNull();
    expect(normalizeIndianPackSize("")).toBeNull();
    expect(normalizeIndianPackSize("0 kg")).toBeNull();
  });
});
