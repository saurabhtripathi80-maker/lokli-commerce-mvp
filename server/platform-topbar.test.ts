import { describe, expect, it } from "vitest";
import { platformMenus } from "../client/src/components/PlatformTopbar";

const roles = ["retailer", "customer", "admin"] as const;

describe("LOKLI mobile module navigation", () => {
  it("provides usable role-specific destinations for every active workspace", () => {
    roles.forEach(role => {
      expect(platformMenus[role].length).toBeGreaterThanOrEqual(2);
      expect(platformMenus[role].every(item => item.href.startsWith("/"))).toBe(true);
      expect(platformMenus[role].every(item => item.label.length > 2)).toBe(true);
    });
  });

  it("keeps the current customer, retailer, and platform-admin destinations available", () => {
    expect(platformMenus.retailer.some(item => item.href === "/retailer/suppliers")).toBe(true);
    expect(platformMenus.customer.some(item => item.href === "/customer")).toBe(true);
    expect(platformMenus.admin.some(item => item.href === "/admin/controls")).toBe(true);
    expect(platformMenus.admin.map(item => item.href)).toEqual(
      expect.arrayContaining(["/retailer/suppliers", "/retailer", "/customer"])
    );
  });
});
