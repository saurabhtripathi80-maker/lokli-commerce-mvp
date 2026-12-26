import { describe, expect, it } from "vitest";
import fs from "node:fs";

const marketplace = fs.readFileSync(
  new URL("../client/src/components/NativeMarketplaceSection.tsx", import.meta.url),
  "utf8",
);
const customerCheckout = fs.readFileSync(
  new URL("../client/src/components/CustomerCheckout.tsx", import.meta.url),
  "utf8",
);
const customerHighlights = fs.readFileSync(
  new URL("../client/src/components/CustomerHomeHighlights.tsx", import.meta.url),
  "utf8",
);

function readSourceFiles(directory: URL, includeTests = true): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const entryUrl = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, directory);
    if (entry.isDirectory()) return readSourceFiles(entryUrl, includeTests);
    if (!/\.(?:ts|tsx|js|jsx)$/.test(entry.name)) return [];
    if (!includeTests && /\.(?:test|spec)\./.test(entry.name)) return [];
    return [fs.readFileSync(entryUrl, "utf8")];
  });
}

const clientSourceFiles = readSourceFiles(new URL("../client/src/", import.meta.url));
const backendProductionSourceFiles = [
  ...readSourceFiles(new URL("./", import.meta.url), false),
  ...readSourceFiles(new URL("../supabase/functions/", import.meta.url), false),
];

describe("customer marketplace stock privacy", () => {
  it("does not request, display, or gate customer UI using exact inventory quantities", () => {
    expect(marketplace).not.toContain("available_quantity");
    expect(customerHighlights).not.toContain("available_quantity");
    expect(marketplace).not.toContain("Stock limit reached");
  });

  it("uses the public catalogue for discovery and the authoritative cart RPC for additions", () => {
    expect(marketplace).toMatch(/rpc\("(?:get_lokli_marketplace_store_catalog_v2|get_lokli_customer_all_retailer_products_v1)"/);
    expect(customerHighlights).toContain('rpc("get_lokli_marketplace_store_catalog_v2"');
    expect(marketplace).toContain('rpc("add_lokli_cart_item"');
  });

  it("lets customers choose a quantity before adding and keeps a persistent cart shortcut", () => {
    expect(marketplace).toContain("Choose quantity");
    expect(marketplace).toContain("Add selected quantity to cart");
    expect(marketplace).toContain("p_quantity: quantity");
    expect(marketplace).toContain("fixed bottom-5 right-5");
    expect(marketplace).toContain("Open cart with");
  });

  it("shows detailed cart pricing and does not pretend UPI is enabled without a gateway", () => {
    expect(customerCheckout).toContain("mrp_paise");
    expect(customerCheckout).toContain("You save");
    expect(customerCheckout).toContain("UPI / Online payment");
    expect(customerCheckout).toContain("Secure gateway order creation");
    expect(customerCheckout).toContain('p_payment_method: "cod"');
  });

  it("has no direct customer-client callers of the legacy exact-stock catalogue RPC", () => {
    const legacyCallerPattern = /\.rpc\(\s*["']get_lokli_marketplace_store_catalog["']/;
    expect(clientSourceFiles.some(source => legacyCallerPattern.test(source))).toBe(false);
  });

  it("has no legacy exact-stock catalogue RPC references in backend or Edge Function production source", () => {
    expect(
      backendProductionSourceFiles.some(source => source.includes("get_lokli_marketplace_store_catalog")),
    ).toBe(false);
  });
});
