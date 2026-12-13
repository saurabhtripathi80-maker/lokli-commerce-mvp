// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminHub from "@/pages/AdminHub";
import { buildUnavailableItemsWhatsAppUrl } from "@/components/SupabaseOrderManagement";
import { suggestLines } from "@/components/PurchaseInvoiceOCRIntake";

const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock("@/components/PlatformTopbar", () => ({ PlatformTopbar: () => createElement("div", { "data-testid": "admin-topbar" }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: toastSuccess }) }));
vi.mock("@/lib/trpc", () => ({ trpc: { platform: { addressSearch: { useQuery: () => ({ data: [] }) }, adminOrderOperations: { useQuery: () => ({ data: { customerOrders: [{ id: 11, orderReference: "LOK-ORD-11", customerName: "Test Customer", storeId: 3, storeName: "Rustampur Fresh Mart", city: "Gorakhpur", orderStatus: "placed", paymentMethod: "cod", paymentStatus: "pending", totalMinor: 12500, currencyCode: "INR", createdAt: new Date("2026-12-13T10:00:00Z") }], legacyOrders: [], purchaseOrders: [{ id: 21, purchaseOrderNumber: "LOKLI-PO-21", retailerCompanyId: 7, supplierCompanyId: 8, retailerName: "Sahu Grocery", supplierName: "Purvanchal Foods", status: "dispatched", confirmationStatus: "confirmed", totalMinor: 25000, currencyCode: "INR", expectedAt: new Date("2026-12-14T10:00:00Z"), createdAt: new Date("2026-12-13T09:00:00Z") }] }, isLoading: false, isError: false }) }, adminModuleHealth: { useQuery: () => ({ data: { databaseConfigured: true, checkedAt: new Date("2026-12-13T10:00:00Z") }, isLoading: false, isError: false, isSuccess: true }) }, adminRetailerOnboarding: { useQuery: () => ({ data: { pendingCompanies: [{ companyId: 7, companyName: "Sahu Grocery · Gorakhpur", city: "Gorakhpur", companyStatus: "pending", storeId: 9, storeName: "Sahu Grocery", storeStatus: "active" }], unassignedUsers: [] }, isLoading: false, isError: false, isSuccess: true }) }, adminCustomerAccountLinks: { useQuery: () => ({ data: [], isLoading: false, isError: false, isSuccess: true }) }, adminAuditLogs: { useQuery: () => ({ data: [{ id: 8820, actorUserId: 7, actorRole: "admin", actionType: "role.permission.changed", entityType: "platformProfile", entityId: "3", beforeState: null, afterState: null, metadata: JSON.stringify({ reason: "approved by admin" }), createdAt: new Date("2026-12-13T10:42:00Z") }], isLoading: false, isError: false, isSuccess: true }) }, saveAnalyticsExport: { useMutation: () => ({ mutate: vi.fn() }) }, adminControlTower: { useQuery: () => ({ data: { gmvMinor: 1250000, orderCount: 42, activeCustomers: 186, activeRetailers: 12, activeManufacturers: 4, activeDeliveryPartners: 6, cancellationRate: 0.04, averageOrderValueMinor: 29762, deliverySuccessRate: 0.91, platformRevenueMinor: 25000, outstandingSettlementsMinor: 0, newRegistrations: 8, activeStores: 14, availableProducts: 18, totalProducts: 22, openSupportTickets: 5, unreadNotifications: 3 } }) }, adminCatalog: { useQuery: () => ({ data: [{ skuId: 1, productHandle: "maggi-2-minute-noodles", canonicalTitle: "Maggi 2-Minute Noodles", brand: "Nestlé", category: "Instant Food", skuCode: "MAGGI-70G", barcode: "890123", packSize: "70g", mrpMinor: 1400, gstRate: 12, lifecycle: "active", merchandisingBadge: null }] }) }, adminLocalBrands: { useQuery: () => ({ data: [{ id: 1, name: "Purvanchal Foods", city: "Gorakhpur", companyType: "manufacturer", gstin: "09AA", status: "active", productCount: 3, verificationStatus: "GST verified", fssaiStatus: "Review required", story: "A local maker story.", storeAvailability: "Connected stores" }] }) }, adminSuppliers: { useQuery: () => ({ data: [{ id: 2, name: "Purvanchal Foods", city: "Gorakhpur", gstin: "09AA", status: "active", catalogItems: 3, linkedRetailers: 4 }] }) }, adminOffers: { useQuery: () => ({ data: [{ id: 1, title: "Staples weekend", offerType: "percentage", productHandle: "maggi-2-minute-noodles", discountValue: 10, minQuantity: 1, status: "active" }] }) }, adminAiSignalOutcomes: { useQuery: () => ({ data: [] }) } }, retailer: { offers: { useQuery: () => ({ data: [{ id: 1, title: "Staples weekend", offerType: "percentage", productHandle: "maggi-2-minute-noodles", discountValue: 10, minQuantity: 1, status: "active" }] }) } } } }));

afterEach(() => cleanup());

describe("Admin cross-workspace order operations", () => {
  it("shows customer store orders and supplier purchase orders from backend records", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Orders" }));
    expect(screen.getByText("Orders across Lokli")).toBeTruthy();
    expect(screen.getByText("LOK-ORD-11 · Test Customer")).toBeTruthy();
    expect(screen.getByText(/Rustampur Fresh Mart/)).toBeTruthy();
    expect(screen.getByText(/Gorakhpur/)).toBeTruthy();
    expect(screen.getByText("LOKLI-PO-21")).toBeTruthy();
    expect(screen.getByText("Sahu Grocery → Purvanchal Foods")).toBeTruthy();
  });
});

describe("Admin Control Tower commerce surfaces", () => {
  it("renders persisted KPIs and navigates to catalog, promotions, and Local Brands", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    expect(screen.getByText("See the network before the network sees the problem.")).toBeTruthy();
    expect(screen.getByText("₹12,500")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Catalog" }));
    expect(screen.getByText("One product identity. Many governed variants.")).toBeTruthy();
    expect(screen.getByText("Maggi 2-Minute Noodles")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Promotions" }));
    expect(screen.getByText("Make every offer explain itself.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Local Brands" }));
    expect(screen.getByText("Turn verified makers into a commerce network.")).toBeTruthy();
    expect(screen.getByText("Purvanchal Foods")).toBeTruthy();
  });
});

describe("Admin control center", () => {
  it("opens supplier operations and role-specific analytics workspaces", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Suppliers" }));
    expect(screen.getByText("Keep supply partners in the loop.")).toBeTruthy();
    expect(screen.getByText("Purvanchal Foods")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Role analytics" }));
    expect(screen.getByText("Every role gets the numbers it can act on.")).toBeTruthy();
    expect(screen.getByText("Customer")).toBeTruthy();
    expect(screen.getByText("Delivery")).toBeTruthy();
  });

  it("separates Manufacturer, Retailer, and Customer profile controls", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Manage profiles" }));
    expect(screen.getByText("Review real supplier, retailer and customer records.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retailer" }));
    expect(screen.getByText("Sahu Grocery · Gorakhpur")).toBeTruthy();
    expect(screen.queryByText("Purvanchal Foods Pvt Ltd")).toBeNull();
  });

  it("opens disputes and returns, support, and backup controls", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Disputes & returns" }));
    expect(screen.getByText("Customer and business exceptions")).toBeTruthy();
    expect(screen.getByText("RET-778")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Support & backup" }));
    expect(screen.getByText("Backup and recovery")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Run backup" }));
    expect(screen.getByText("Backup completed · just now")).toBeTruthy();
    expect(toastSuccess).toHaveBeenCalledWith("Encrypted backup completed.");
  });
});

describe("Admin governance and delivery controls", () => {
  it("renders recorded audit events and filters them by action", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Policies & audit" }));
    expect(screen.getByText("Recorded sensitive actions")).toBeTruthy();
    await user.selectOptions(screen.getByLabelText("Audit action filter"), "role.permission.changed");
    expect(screen.getAllByText("role.permission.changed").length).toBeGreaterThan(1);
    expect(screen.getByText("Target: platformProfile · 3")).toBeTruthy();
    await user.click(screen.getByText("View recorded metadata"));
    expect(screen.getByText(/approved by admin/)).toBeTruthy();
  });

  it("refreshes delivery status and escalates a delayed SLA", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Delivery partners" }));
    expect(screen.getByText("Delayed")).toBeTruthy();
    const escalationButtons = screen.getAllByRole("button", { name: "Escalate" });
    await user.click(escalationButtons[escalationButtons.length - 1]);
    expect(screen.getByRole("button", { name: "Escalated" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Refresh status" }));
    expect(toastSuccess).toHaveBeenCalledWith("Delivery partner statuses refreshed.");
  });
});

describe("Admin section coverage", () => {
  it("provides the governance, SLA, delivery, audit, and support sections", async () => {
    render(createElement(AdminHub));
    for (const section of ["Approvals", "Operations & SLA", "Delivery partners", "Policies & audit", "Support & backup", "Admin settings"]) {
      expect(screen.getByRole("button", { name: section })).toBeTruthy();
    }
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Admin settings" }));
    await user.click(screen.getByRole("button", { name: "Save permissions" }));
    expect(screen.getByRole("button", { name: "Permissions saved" })).toBeTruthy();
  });
});


describe("Analytics and Customer map controls", () => {
  it("switches interactive platform analytics periods and exposes the growth chart", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Platform analytics" }));
    expect(screen.getByText("Revenue and user growth.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "90d" }));
    expect(screen.getByRole("img", { name: "User growth chart" })).toBeTruthy();
    expect((screen.getByLabelText("Analytics start date") as HTMLInputElement).value).toBe("2026-05-28");
    vi.stubGlobal("URL", { createObjectURL: () => "blob:test", revokeObjectURL: vi.fn() });
    toastSuccess.mockClear();
    await user.click(screen.getByRole("button", { name: "Download chart data" }));
    expect(toastSuccess).toHaveBeenCalledWith("Chart data downloaded.");
  });


});

describe("Retailer unavailable-item WhatsApp handoff", () => {
  it("creates a reviewable India WhatsApp link only for valid customer numbers and unavailable lines", () => {
    const url = buildUnavailableItemsWhatsAppUrl("98765 43210", "LK-1001", [
      { product_title_snapshot: "Aashirvaad Atta 5kg", unavailable_quantity: 1, quantity_unit_snapshot: "pack" },
      { product_title_snapshot: "Milk 1L", unavailable_quantity: 0, quantity_unit_snapshot: "bottle" },
    ]);
    expect(url).not.toBeNull();
    expect(url!).toContain("https://wa.me/919876543210?text=");
    expect(buildUnavailableItemsWhatsAppUrl("09876543210", "LK-1001", [
      { product_title_snapshot: "Milk 1L", unavailable_quantity: 1, quantity_unit_snapshot: "bottle" },
    ])).toContain("https://wa.me/919876543210?text=");
    expect(decodeURIComponent(url ?? "")).toContain("Aashirvaad Atta 5kg");
    expect(decodeURIComponent(url ?? "")).toContain("available items deliver");
    expect(buildUnavailableItemsWhatsAppUrl("not-a-number", "LK-1001", [
      { product_title_snapshot: "Milk 1L", unavailable_quantity: 1, quantity_unit_snapshot: "bottle" },
    ])).toBeNull();
    expect(buildUnavailableItemsWhatsAppUrl("9876543210", "LK-1001", [
      { product_title_snapshot: "Milk 1L", unavailable_quantity: 0, quantity_unit_snapshot: "bottle" },
    ])).toBeNull();
  });
});


describe("Purchase invoice OCR line parser", () => {
  it("splits invoice rows and parses quantity, unit rate, and GST despite normal whitespace", () => {
    const catalogue = [{
      id: "sku-1", sku_code: "MAGGI-70G", barcode: null, pack_size_label: "70g",
      quantity_unit: "pack", product_id: "product-1", title: "Maggi Noodles", brand_name: "Maggi",
    }];
    const rows = suggestLines("Page 1\nMaggi Noodles 2 12.50 5% 1.25", catalogue);
    expect(rows).toHaveLength(1);
    expect(rows[0].sku_id).toBe("sku-1");
    expect(rows[0].quantity).toBe("2");
    expect(rows[0].unit_rate_rupees).toBe("12.50");
    expect(rows[0].gst_rate).toBe("5");
  });
});
