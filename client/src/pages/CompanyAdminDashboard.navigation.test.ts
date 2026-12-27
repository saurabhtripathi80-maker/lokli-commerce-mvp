import { describe, expect, it } from "vitest";
import { companyAdminTabs } from "@/pages/CompanyAdminDashboard";

describe("Company Admin primary navigation", () => {
  it("combines dashboard and analytics into one destination without duplicate entries", () => {
    const overviewTabs = companyAdminTabs.filter((tab) => /dashboard|analytics/i.test(tab));
    expect(overviewTabs).toEqual(["Dashboard & Analytics"]);
    expect(new Set(companyAdminTabs).size).toBe(companyAdminTabs.length);
  });
});
