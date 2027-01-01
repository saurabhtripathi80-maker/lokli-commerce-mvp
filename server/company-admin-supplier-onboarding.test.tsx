// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CompanyAdminSupplierAccounts from "@/components/CompanyAdminSupplierAccounts";

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: () => ({ functions: { invoke: mocks.invoke } }),
}));

afterEach(() => {
  cleanup();
  mocks.invoke.mockReset();
});

describe("Admin supplier onboarding", () => {
  it("shows recommended onboarding fields while only name and address are required", () => {
    render(<CompanyAdminSupplierAccounts onClose={() => undefined} />);
    expect(screen.getByLabelText(/Business name/)).toBeTruthy();
    expect(screen.getByLabelText(/Business address/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue to Step 2" })).toBeTruthy();
    expect(screen.getByPlaceholderText("15-character GSTIN")).toBeTruthy();
    expect(screen.getByPlaceholderText("Owner / representative")).toBeTruthy();
    expect(screen.getByPlaceholderText("name@business.com")).toBeTruthy();
    expect(screen.getByPlaceholderText("Mobile / phone number")).toBeTruthy();
    expect(screen.getByText("Business type (optional)")).toBeTruthy();
    expect(screen.getByText("Retailer connection model (optional)")).toBeTruthy();
    expect(screen.getByText("Dispatch responsibility (optional)")).toBeTruthy();
    expect(screen.getByText(/Only business name and address are mandatory/)).toBeTruthy();
    expect((screen.getByPlaceholderText("15-character GSTIN") as HTMLInputElement).required).toBe(false);
    expect((screen.getByPlaceholderText("Owner / representative") as HTMLInputElement).required).toBe(false);
  });

  it("creates supplier with Admin-assigned Login ID and password in Step 2", async () => {
    mocks.invoke.mockResolvedValue({ data: { username: "LOKLI123", organizationId: "supplier-org" }, error: null });
    const onCreated = vi.fn();
    render(<CompanyAdminSupplierAccounts onClose={() => undefined} onCreated={onCreated} />);

    fireEvent.change(screen.getByLabelText(/Business name/), { target: { value: "ABC Supplies" } });
    fireEvent.change(screen.getByLabelText(/Business address/), { target: { value: "12 Market Road, Gorakhpur" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue to Step 2" }));

    fireEvent.change(screen.getByLabelText(/Login ID/), { target: { value: "ABC123" } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "supplier-pass-123" } });
    fireEvent.change(screen.getByLabelText(/Confirm password/), { target: { value: "supplier-pass-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Save supplier & credentials" }));

    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("lokli-supplier-admin-accounts", {
      body: expect.objectContaining({
        action: "create",
        businessName: "ABC Supplies",
        loginId: "ABC123",
        requireManualLoginId: true,
        password: "supplier-pass-123",
        onboardingDetails: expect.objectContaining({ address: "12 Market Road, Gorakhpur" }),
        legalName: "",
        gstin: "",
        businessType: "distributor_supplier",
        connectionModel: "admin_assigned",
        dispatchResponsibility: "self_dispatch",
      }),
    }));
    expect(await screen.findByText(/Supplier business and login created/)).toBeTruthy();
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it("does not continue when business address is missing", () => {
    render(<CompanyAdminSupplierAccounts onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText(/Business name/), { target: { value: "ABC Supplies" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue to Step 2" }));
    expect(screen.getByRole("alert").textContent).toContain("business address is required");
    expect(screen.queryByLabelText(/Login ID/)).toBeNull();
  });
});
