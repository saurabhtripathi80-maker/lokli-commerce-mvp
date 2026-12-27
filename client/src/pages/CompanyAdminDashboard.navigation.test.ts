import { describe, expect, it } from "vitest";
import { companyAdminTabs } from "@/pages/CompanyAdminDashboard";

describe("Company Admin primary navigation", () => {
  it("combines dashboard and analytics into one destination without duplicate entries", () => {
    const overviewTabs = companyAdminTabs.filter((tab) => /dashboard|analytics/i.test(tab));
    expect(overviewTabs).toEqual(["Dashboard & Analytics"]);
    expect(new Set(companyAdminTabs).size).toBe(companyAdminTabs.length);
  });

  it("keeps Settings access and audit management in a single source of truth", async () => {
    const { readFileSync } = await import("node:fs");
    const dashboardSource = readFileSync(new URL("./CompanyAdminDashboard.tsx", import.meta.url), "utf8");
    expect(dashboardSource).toContain("<CompanyAdminStaffAccess");
    expect(dashboardSource).toContain("<CompanyAdminPlatformControls");
    expect(dashboardSource).not.toContain("Company access directory");
    expect(dashboardSource).not.toContain("Immutable activity trail");
    expect(dashboardSource).not.toContain('list_lokli_company_admin_audit_events');
  });
});
