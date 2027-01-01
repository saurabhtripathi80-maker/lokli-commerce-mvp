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
  it("orders the business network before KPI and Promotions", () => {
    expect(companyAdminTabs.slice(0, 8)).toEqual([
      "Dashboard & Analytics",
      "Product Management",
      "Manufacturer Management",
      "Supplier Management",
      "Retailers Management",
      "Customer Management",
      "KPI",
      "Promotions",
    ]);
  });

  it("connects dashboard KPIs and customer segment View actions to live records", async () => {
    const { readFileSync } = await import("node:fs");
    const dashboardSource = readFileSync(new URL("../components/CompanyAdminAnalytics.tsx", import.meta.url), "utf8");
    const workspaceSource = readFileSync(new URL("../components/CompanyAdminWorkspaceSections.tsx", import.meta.url), "utf8");
    expect(dashboardSource).toContain("onNavigate(item.destination)");
    expect(workspaceSource).toContain("get_lokli_company_admin_customer_directory");
    expect(workspaceSource).toContain("View customers");
    expect(workspaceSource).toContain("View active buyers");
    expect(workspaceSource).toContain("View repeat buyers");
  });

  it("provides working product and supplier edit flows and a single-page retailer workspace", async () => {
    const { readFileSync } = await import("node:fs");
    const productSource = readFileSync(new URL("../components/CompanyAdminOperations.tsx", import.meta.url), "utf8");
    const supplierSource = readFileSync(new URL("../components/CompanyAdminSupplierManagement.tsx", import.meta.url), "utf8");
    const retailerSource = readFileSync(new URL("../components/CompanyAdminStoreManagement.tsx", import.meta.url), "utf8");
    expect(productSource).toContain("admin_update_lokli_product_details");
    expect(productSource).toContain("View details");
    expect(productSource).toContain("Edit product");
    expect(supplierSource).toContain("admin_update_lokli_supplier_details");
    expect(supplierSource).toContain("startSupplierEdit(row)");
    expect(supplierSource).toContain("Edit supplier business record");
    expect(retailerSource).toContain("showOnboarding");
    expect(retailerSource).not.toContain('if (view === "onboarding") return');
  });

  it("exposes territory and product search plus a guided Admin supplier onboarding flow", async () => {
    const { readFileSync } = await import("node:fs");
    const supplierSource = readFileSync(new URL("../components/CompanyAdminSupplierManagement.tsx", import.meta.url), "utf8");
    const onboardingSource = readFileSync(new URL("../components/CompanyAdminSupplierAccounts.tsx", import.meta.url), "utf8");
    const workspaceSections = readFileSync(new URL("../components/CompanyAdminWorkspaceSections.tsx", import.meta.url), "utf8");
    expect(workspaceSections).toContain('tab === "Supplier Management"');
    expect(workspaceSections).not.toContain('tab === "Suppliers Management"');
    expect(workspaceSections).toContain('tab === "Customer Management"');
    expect(workspaceSections).toContain("function CompanyAdminCustomerManagement");
    expect(workspaceSections).toContain("MANUFACTURER SEGMENT DASHBOARD");
    expect(workspaceSections).toContain("snapshot={snapshot}");
    expect(supplierSource).toContain("SUPPLIER SEGMENT DASHBOARD");
    const retailerSource = readFileSync(new URL("../components/CompanyAdminStoreManagement.tsx", import.meta.url), "utf8");
    expect(retailerSource).toContain("RETAILER SEGMENT DASHBOARD");
    expect(workspaceSections).toContain("CUSTOMER SEGMENT DASHBOARD");
    expect(workspaceSections).toContain("Total customer accounts on Lokli");
    expect(supplierSource).toContain("p_area:");
    expect(supplierSource).toContain("p_state:");
    expect(supplierSource).toContain("p_product:");
    expect(supplierSource).toContain("Supplier product coverage");
    expect(onboardingSource).toContain("Login ID and password");
    expect(onboardingSource).toContain("Continue to Step 2");
    expect(onboardingSource).toContain("Save supplier & credentials");
    expect(onboardingSource).toContain("Business address");
    expect(onboardingSource).toContain("requireManualLoginId: true");
    const supplierAccountService = readFileSync(new URL("../../../supabase/functions/lokli-supplier-test-accounts/index.ts", import.meta.url), "utf8");
    expect(supplierAccountService).toContain("body.organizationType === \"manufacturer\"");
    expect(supplierAccountService).toContain("business_type: businessType");

  });

});