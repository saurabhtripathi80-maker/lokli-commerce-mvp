import { describe, expect, it } from "vitest";
import { comparePackOcr } from "./product-pack-ocr";

describe("comparePackOcr", () => {
  it("detects expected brand, product, pack, MRP and barcode text", () => {
    const result = comparePackOcr({
      text: "ACME GOLD ATTA 5 kg MRP Rs 245.00 8901234567890",
      brand: "Acme Gold",
      product: "Atta",
      pack: "5 kg",
      mrpRupees: 245,
      barcode: "8901234567890",
    });
    expect(result.checks.every(check => check.found)).toBe(true);
    expect(result.warnings).toHaveLength(0);
  });

  it("reports OCR misses as manual-review warnings, not a rejection", () => {
    const result = comparePackOcr({
      text: "Some unreadable pack text",
      brand: "Known Brand",
      product: "Premium Rice",
      pack: "1 kg",
      mrpRupees: 120,
      barcode: null,
    });
    expect(result.checks.every(check => !check.found)).toBe(true);
    expect(result.warnings).toHaveLength(4);
  });

  it("does not add a barcode check when none was submitted", () => {
    const result = comparePackOcr({
      text: "Brand Product 500 g MRP 50",
      brand: "Brand",
      product: "Product",
      pack: "500 g",
      mrpRupees: 50,
    });
    expect(result.checks.map(check => check.field)).not.toContain("barcode");
  });
  it("normalizes whitespace and punctuation before comparing pack text", () => {
    const result = comparePackOcr({
      text: "ACME   GOLD | ATTA  5 kg | MRP ₹1,245.00",
      brand: "Acme Gold",
      product: "Atta",
      pack: "5 kg",
      mrpRupees: 1245,
    });
    expect(result.checks.every(check => check.found)).toBe(true);
  });

  it("does not mistake a pack quantity for an MRP value", () => {
    const result = comparePackOcr({
      text: "Brand Product 500 g",
      brand: "Brand",
      product: "Product",
      pack: "500 g",
      mrpRupees: 500,
    });
    expect(result.checks.find(check => check.field === "mrp")?.found).toBe(false);
  });

  it("checks barcode digits without requiring OCR to preserve spaces", () => {
    const result = comparePackOcr({
      text: "Brand Product 500 g MRP 50 8 901234 567890",
      brand: "Brand",
      product: "Product",
      pack: "500 g",
      mrpRupees: 50,
      barcode: "8901234567890",
    });
    expect(result.checks.find(check => check.field === "barcode")?.found).toBe(true);
  });
});
