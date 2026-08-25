import { describe, expect, it } from "vitest";
import { platformMenus } from "../client/src/components/PlatformTopbar";

const roles = ["manufacturer", "retailer", "customer", "admin"] as const;

describe("LOKLI mobile module navigation", () => {
  it("provides usable role-specific destinations for every module", () => {
    roles.forEach(role => {
      expect(platformMenus[role].length).toBeGreaterThanOrEqual(2);
      expect(platformMenus[role].every(item => item.href.startsWith("/"))).toBe(true);
      expect(platformMenus[role].every(item => item.label.length > 2)).toBe(true);
    });
  });

  it("keeps the core destinations available in the relevant menus", () => {
    expect(platformMenus.manufacturer.some(item => item.href === "/manufacturer/ai-forecasts")).toBe(true);
    expect(platformMenus.customer.some(item => item.href === "/shop")).toBe(true);
    expect(platformMenus.admin.some(item => item.href === "/admin/controls")).toBe(true);
    expect(platformMenus.admin.map(item => item.href)).toEqual(expect.arrayContaining(["/manufacturer", "/retailer", "/customer"]));
  });
});
