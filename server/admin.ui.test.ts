// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CompanyCentralAdmin from "@/pages/CompanyCentralAdmin";
import { buildUnavailableItemsWhatsAppUrl } from "@/components/SupabaseOrderManagement";
import { suggestLines } from "@/components/PurchaseInvoiceOCRIntake";

const authState = vi.hoisted(() => ({ configured: true, loading: false, user: null as { id: string } | null }));
vi.mock("@/contexts/SupabaseAuthContext", () => ({
  useSupabaseAuth: () => ({ ...authState }),
}));
vi.mock("@/components/LokliMark", () => ({ LokliMark: () => createElement("div", null, "Lokli") }));
vi.mock("@/lib/trpc", () => {
  const query = () => ({
    data: null,
    isLoading: false,
    error: authState.user ? new Error("Company Admin access is not granted.") : null,
    refetch: vi.fn(),
  });
  return {
    trpc: {
      companyAdmin: {
        access: { useQuery: query },
        kpiTargets: { useQuery: query },
        kpiActuals: { useQuery: query },
        staff: { useQuery: query },
        auditEvents: { useQuery: query },
        disputes: { useQuery: query },
        disputeMessages: { useQuery: query },
        saveKpiTarget: { useMutation: () => ({ isPending: false, mutate: vi.fn() }) },
        updateDispute: { useMutation: () => ({ isPending: false, mutate: vi.fn() }) },
        addDisputeMessage: { useMutation: () => ({ isPending: false, mutate: vi.fn() }) },
        bootstrapFirstSuperAdmin: { useMutation: () => ({ isPending: false, mutate: vi.fn() }) },
        grantStaff: { useMutation: () => ({ isPending: false, mutate: vi.fn() }) },
        revokeStaff: { useMutation: () => ({ isPending: false, mutate: vi.fn() }) },
      },
      useUtils: () => ({ companyAdmin: {
        kpiTargets: { invalidate: vi.fn() },
        kpiActuals: { invalidate: vi.fn() },
        staff: { invalidate: vi.fn() },
        auditEvents: { invalidate: vi.fn() },
        disputes: { invalidate: vi.fn() },
        disputeMessages: { invalidate: vi.fn() },
      } }),
    },
  };
});

afterEach(() => {
  cleanup();
  authState.configured = true;
  authState.loading = false;
  authState.user = null;
});

describe("Lokli Company Central Admin access boundary", () => {
  it("keeps company access closed for a signed-out visitor and offers Supabase sign-in", () => {
    render(createElement(CompanyCentralAdmin));
    expect(screen.getByRole("heading", { name: "Central Admin" })).toBeTruthy();
    expect(screen.getByText(/Sign-in alone does not grant Company Admin permissions/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in to Lokli" })).toBeTruthy();
  });

  it("does not treat an ordinary signed-in Supabase account as a company Admin", () => {
    authState.user = { id: "ordinary-customer-uuid" };
    render(createElement(CompanyCentralAdmin));
     expect(screen.getByText(/First-time company setup/)).toBeTruthy();
    expect(screen.getByDisplayValue("admin@lokli.com")).toBeTruthy();
    expect(screen.getByLabelText(/Set password/)).toBeTruthy();
    expect(screen.queryByText(/This account is not registered in Lokli/)).toBeNull();
  });

  it("explains when Supabase is not configured", () => {
    authState.configured = false;
    render(createElement(CompanyCentralAdmin));
     expect(screen.getByText("Company Admin requires the configured Supabase authentication service.")).toBeTruthy();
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
