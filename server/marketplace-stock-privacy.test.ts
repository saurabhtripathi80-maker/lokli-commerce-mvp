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
});
