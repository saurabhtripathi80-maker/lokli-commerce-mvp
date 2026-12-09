import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { platformMenus } from "./PlatformTopbar";

const roles = ["retailer", "customer", "supplier", "admin"] as const;

describe("LOKLI mobile module navigation", () => {
  it("provides navigation entries for all three workspaces and admin", () => {
    roles.forEach(role => {
      expect(platformMenus[role].length).toBeGreaterThanOrEqual(2);
      expect(platformMenus[role].every(item => item.href.startsWith("/"))).toBe(true);
      expect(platformMenus[role].every(item => item.label.length > 2)).toBe(true);
    });
  });

  it("keeps compact sidebar mode and responsive dropdown anchoring available", () => {
    const source = fs.readFileSync(new URL("./PlatformTopbar.tsx", import.meta.url), "utf8");
    expect(source).toContain("compact = false");
    expect(source).toContain("top-full mt-2");
    expect(source).toContain("!compact");
    expect(source).toContain('aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}');
    expect(source).toContain("Switch role");
    expect(source).toContain("shrink-0");
  });

  it("keeps core destinations available in the relevant workspaces", () => {
    expect(platformMenus.retailer.some(item => item.href === "/retailer/pos")).toBe(true);
    expect(platformMenus.customer.some(item => item.href === "/customer/orders")).toBe(true);
    expect(platformMenus.supplier.some(item => item.href === "/supplier#supplier-purchase-orders")).toBe(true);
    expect(platformMenus.admin.some(item => item.href === "/admin/controls")).toBe(true);
  });
});
