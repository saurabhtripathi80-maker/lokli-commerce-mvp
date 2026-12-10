import { describe, expect, it } from "vitest";
import { isValidGtin } from "./gtin";

describe("GS1 GTIN validation", () => {
  it("accepts a valid GTIN-13 check digit", () => {
    expect(isValidGtin("5012345670003")).toBe(true);
  });

  it("rejects an incorrect check digit", () => {
    expect(isValidGtin("5012345670004")).toBe(false);
  });

  it("rejects unsupported lengths and non-numeric input", () => {
    expect(isValidGtin("1234567")).toBe(false);
    expect(isValidGtin("X5012345670003")).toBe(false);
  });

  it("allows readable spaces and hyphens without changing the GTIN", () => {
    expect(isValidGtin("5012 3456 7000-3")).toBe(true);
  });
});
