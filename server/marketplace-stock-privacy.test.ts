import { describe, expect, it } from "vitest";
import fs from "node:fs";

const marketplace = fs.readFileSync(
  new URL("../client/src/components/NativeMarketplaceSection.tsx", import.meta.url),
  "utf8",
);
const customerHighlights = fs.readFileSync(
  new URL("../client/src/components/CustomerHomeHighlights.tsx", import.meta.url),
  "utf8",
);

function readClientSourceFiles(directory: URL): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const entryUrl = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, directory);
    if (entry.isDirectory()) return readClientSourceFiles(entryUrl);
    if (/\.(?:ts|tsx|js|jsx)$/.test(entry.name)) {
      return [fs.readFileSync(entryUrl, "utf8")];
    }
    return [];
  });
}

const clientSourceFiles = readClientSourceFiles(new URL("../client/src/", import.meta.url));

describe("customer marketplace stock privacy", () => {
  it("does not request, display, or gate customer UI using exact inventory quantities", () => {
    expect(marketplace).not.toContain("available_quantity");
    expect(customerHighlights).not.toContain("available_quantity");
    expect(marketplace).not.toContain("Stock limit reached");
  });

  it("uses the public catalogue for discovery and the authoritative cart RPC for additions", () => {
    expect(marketplace).toContain('rpc("get_lokli_marketplace_store_catalog_v2"');
    expect(customerHighlights).toContain('rpc("get_lokli_marketplace_store_catalog_v2"');
    expect(marketplace).toContain('rpc("add_lokli_cart_item"');
  });

  it("has no direct customer-client callers of the legacy exact-stock catalogue RPC", () => {
    const legacyCallerPattern = /\.rpc\(\s*["']get_lokli_marketplace_store_catalog["']/;
    expect(clientSourceFiles.some(source => legacyCallerPattern.test(source))).toBe(false);
  });
});
