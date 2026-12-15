// @vitest-environment jsdom
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CompanyCentralAdmin from "@/pages/CompanyCentralAdmin";
import { buildUnavailableItemsWhatsAppUrl } from "@/components/SupabaseOrderManagement";
import { suggestLines } from "@/components/PurchaseInvoiceOCRIntake";

const supabaseMocks = vi.hoisted(() => ({
  configured: true,
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/contexts/SupabaseAuthContext", () => ({
  useSupabaseAuth: () => ({ user: null, loading: false }),
}));

vi.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: () => supabaseMocks.configured,
  getSupabaseClient: () => ({
    auth: {
      signInWithOtp: supabaseMocks.signInWithOtp,
      verifyOtp: supabaseMocks.verifyOtp,
    },
    rpc: supabaseMocks.rpc,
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
  supabaseMocks.signInWithOtp.mockReset();
  supabaseMocks.verifyOtp.mockReset();
  supabaseMocks.rpc.mockReset();
});

describe("Lokli first Company Super Admin OTP setup", () => {
  it("shows owner identity fields and keeps mobile OTP disabled", () => {
    render(createElement(CompanyCentralAdmin));
    expect(screen.getByRole("heading", { name: "First Super Admin setup" })).toBeTruthy();
    expect(screen.getByLabelText("Owner full name")).toBeTruthy();
    expect(screen.getByLabelText("Owner email")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Send email verification/ })).toBeTruthy();
    expect(screen.getByText(/Mobile OTP is temporarily disabled/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Mobile OTP/ })).toBeNull();
  });

  it("does not send an OTP until the private owner record is configured", async () => {
    supabaseMocks.rpc.mockResolvedValue({ data: false, error: null });
    render(createElement(CompanyCentralAdmin));
    fireEvent.change(screen.getByLabelText("Owner full name"), { target: { value: "Lokli Owner" } });
    fireEvent.change(screen.getByLabelText("Owner email"), { target: { value: "owner@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Send email verification/ }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("private first-owner record is not configured yet");
    expect(supabaseMocks.signInWithOtp).not.toHaveBeenCalled();
  });

  it("requests only email OTP after the private owner readiness check passes", async () => {
    supabaseMocks.rpc.mockResolvedValue({ data: true, error: null });
    supabaseMocks.signInWithOtp.mockResolvedValue({ error: null });
    render(createElement(CompanyCentralAdmin));
    fireEvent.change(screen.getByLabelText("Owner full name"), { target: { value: "Lokli Owner" } });
    fireEvent.change(screen.getByLabelText("Owner email"), { target: { value: "owner@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Send email verification/ }));

    expect(await screen.findByText(/Email verification code requested/)).toBeTruthy();
    expect(supabaseMocks.rpc).toHaveBeenCalledWith("lokli_company_admin_bootstrap_email_matches", { p_email: "owner@example.com" });
    expect(supabaseMocks.signInWithOtp).toHaveBeenCalledWith(expect.objectContaining({
      email: "owner@example.com",
      options: expect.objectContaining({ shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/company-admin/secure` }),
    }));
  });

  it("does not send an OTP when the submitted email is not the configured owner", async () => {
    supabaseMocks.rpc
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: false, error: null });
    render(createElement(CompanyCentralAdmin));
    fireEvent.change(screen.getByLabelText("Owner full name"), { target: { value: "Lokli Owner" } });
    fireEvent.change(screen.getByLabelText("Owner email"), { target: { value: "someone@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Send email verification/ }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("not eligible for first-owner setup");
    expect(supabaseMocks.signInWithOtp).not.toHaveBeenCalled();
  });

  it("explains when Supabase Auth is not configured", () => {
    supabaseMocks.configured = false;
    render(createElement(CompanyCentralAdmin));
    expect(screen.getByText(/Supabase Auth is not configured/)).toBeTruthy();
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
