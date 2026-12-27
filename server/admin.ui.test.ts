// @vitest-environment jsdom
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CompanyCentralAdmin from "@/pages/CompanyCentralAdmin";
import CompanyAdminOperations from "@/components/CompanyAdminOperations";
import CompanyAdminStoreManagement from "@/components/CompanyAdminStoreManagement";
import { buildUnavailableItemsWhatsAppUrl } from "@/components/SupabaseOrderManagement";
import { suggestLines } from "@/components/PurchaseInvoiceOCRIntake";

const supabaseMocks = vi.hoisted(() => ({
  configured: true,
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/contexts/SupabaseAuthContext", () => ({
  useSupabaseAuth: () => ({ user: null, loading: false }),
}));

vi.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: () => supabaseMocks.configured,
  getSupabaseClient: () => ({
    auth: {
      signUp: supabaseMocks.signUp,
      signInWithPassword: supabaseMocks.signInWithPassword,
    },
    rpc: supabaseMocks.rpc,
    from: vi.fn(() => {
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        order: vi.fn(() => Promise.resolve({ data: [], error: null })),
      };
      return query;
    }),
  }),
}));
vi.mock("wouter", () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));
vi.mock("@/components/LokliMark", () => ({ LokliMark: () => createElement("div", null, "Lokli") }));

afterEach(() => {
  cleanup();
  supabaseMocks.configured = true;
  supabaseMocks.signUp.mockReset();
  supabaseMocks.signInWithPassword.mockReset();
  supabaseMocks.rpc.mockReset();
});

describe("Lokli Company Admin password test signup", () => {
  it("shows only Email, Password and Confirm Password for signup", () => {
    render(createElement(CompanyCentralAdmin));
    expect(screen.getByRole("heading", { name: "Admin account signup" })).toBeTruthy();
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
    expect(screen.getByLabelText("Confirm Password")).toBeTruthy();
    expect(screen.queryByLabelText("Owner full name")).toBeNull();
    expect(screen.queryByLabelText("Owner email")).toBeNull();
    expect(screen.queryByLabelText(/OTP|verification code/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Create Admin account" })).toBeTruthy();
  });

  it("creates an Admin auth account with the dev-only signup intent and no profile fields", async () => {
    supabaseMocks.signUp.mockResolvedValue({ data: { session: null, user: { id: "test-user" } }, error: null });
    render(createElement(CompanyCentralAdmin));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "admin@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password-123" } });
    fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "test-password-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Admin account" }));

    expect(await screen.findByText(/Admin account created/)).toBeTruthy();
    expect(supabaseMocks.signUp).toHaveBeenCalledWith({
      email: "admin@example.com",
      password: "test-password-123",
      options: {
        emailRedirectTo: `${window.location.origin}/company-admin/secure`,
        data: { lokli_signup_intent: "company_admin_test" },
      },
    });
    expect(supabaseMocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects mismatched confirmation passwords before calling Supabase Auth", async () => {
    render(createElement(CompanyCentralAdmin));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "admin@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password-123" } });
    fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "different-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Admin account" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Password and Confirm Password do not match");
    expect(supabaseMocks.signUp).not.toHaveBeenCalled();
  });

  it("explains when Supabase Auth is not configured", () => {
    supabaseMocks.configured = false;
    render(createElement(CompanyCentralAdmin));
    expect(screen.getByText(/Supabase Auth is not configured/)).toBeTruthy();
  });
});


describe("Company Admin product catalogue", () => {
  it("shows unique product totals while retaining retailer listings and category/brand charts", async () => {
    supabaseMocks.rpc.mockResolvedValue({
      data: {
        summary: {
          total_unique_products: 1,
          total_product_listings: 2,
          retailer_product_listings: 2,
          duplicate_listings: 1,
          filtered_unique_products: 1,
          filtered_listings: 2,
        },
        categories: [
          { label: "Beverages", product_count: 1 },
          { label: "Cold Drinks", product_count: 1 },
        ],
        brands: [{ label: "Coca Cola", product_count: 1 }],
        products: [
          {
            id: "product-1", title: "Coke 750ml", brand_name: "Coca Cola",
            status: "active", category_name: "Beverages", category_id: "cat-1",
            sku_count: 1, created_at: "2026-12-18T10:00:00Z",
            owner_store_id: "store-1", store_name: "ABC MART", retailer_name: "ABC MART",
          },
          {
            id: "product-2", title: "Coke 750ml", brand_name: "Coca Cola",
            status: "active", category_name: "Cold Drinks", category_id: "cat-2",
            sku_count: 1, created_at: "2026-12-18T09:00:00Z",
            owner_store_id: "store-2", store_name: "XYZ MART", retailer_name: "XYZ MART",
          },
        ],
      },
      error: null,
    });
    render(createElement(CompanyAdminOperations, { tab: "Product Management" }));

    const uniqueProductLabel = await screen.findByText("Total unique products");
    const uniqueProductCard = uniqueProductLabel.parentElement;
    expect(uniqueProductCard?.textContent).toContain("1");
    expect(screen.getByText("Retailer product listings")).toBeTruthy();
    expect(screen.getByText("Category-wise products")).toBeTruthy();
    expect(screen.getByText("Brand-wise products")).toBeTruthy();
    expect(screen.getByText("ABC MART · ABC MART")).toBeTruthy();
    expect(screen.getByText("XYZ MART · XYZ MART")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Filter products by category" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Filter products by brand" })).toBeTruthy();
  });

  it("passes product search text to the guarded catalogue RPC", async () => {
    supabaseMocks.rpc.mockResolvedValue({
      data: {
        summary: { total_unique_products: 0, total_product_listings: 0, retailer_product_listings: 0, duplicate_listings: 0, filtered_unique_products: 0, filtered_listings: 0 },
        categories: [], brands: [], products: [],
      },
      error: null,
    });
    render(createElement(CompanyAdminOperations, { tab: "Product Management" }));
    const search = screen.getByPlaceholderText(/Search product, brand, category, SKU, barcode or retailer/);
    fireEvent.change(search, { target: { value: "Coke" } });

    await waitFor(() => {
      expect(supabaseMocks.rpc).toHaveBeenLastCalledWith("get_lokli_company_admin_product_catalogue", {
        p_query: "Coke", p_category_name: null, p_brand_name: null, p_limit: 50, p_offset: 0,
      });
    });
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


describe("Company Admin store directory city filters", () => {
  it("offers city filters from the full directory, not only the current page", async () => {
    supabaseMocks.rpc.mockResolvedValue({
      data: {
        summary: {
          total_stores: 80, active_stores: 80, draft_stores: 0,
          suspended_stores: 0, retailer_organizations: 50, orders_30d: 0, gmv_30d_paise: 0,
        },
        total_filtered: 80,
        limit: 50,
        offset: 0,
        cities: ["Delhi", "Gorakhpur", "Lucknow"],
        stores: [],
      },
      error: null,
    });

    render(createElement(CompanyAdminStoreManagement));
    const cityFilter = await screen.findByRole("combobox", { name: "Filter stores by city" });
    expect((cityFilter as HTMLSelectElement).options.length).toBe(4);
    expect(screen.getByRole("option", { name: "Gorakhpur" })).toBeTruthy();

    fireEvent.change(cityFilter, { target: { value: "Gorakhpur" } });
    await waitFor(() => {
      expect(supabaseMocks.rpc).toHaveBeenLastCalledWith("get_lokli_company_admin_store_directory", {
        p_query: null, p_status: null, p_city: "Gorakhpur", p_limit: 50, p_offset: 0,
      });
    });
  });
});
