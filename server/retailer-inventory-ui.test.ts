/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InventoryView } from "@/pages/RetailerHub";

const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: toastSuccess }),
}));

afterEach(() => cleanup());

describe("retailer inventory controls", () => {
  it("filters the sample inventory to low-stock rows", async () => {
    const user = userEvent.setup();
    toastSuccess.mockClear();
    render(createElement(InventoryView));

    expect(screen.getByText("Showing 8 of 8 inventory items")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Show low stock only" }));

    expect(screen.getByText("Showing 1 of 8 inventory items")).toBeTruthy();
    expect(screen.getByText("Surf Excel Matic")).toBeTruthy();
    expect(screen.queryByText("2-Minute Noodles")).toBeNull();
    expect(screen.getByRole("button", { name: "Showing low stock only" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("searches sample inventory by product name or SKU", async () => {
    const user = userEvent.setup();
    render(createElement(InventoryView));

    const search = screen.getByPlaceholderText("Search product name or SKU…");
    await user.type(search, "SKU-1043");

    expect(screen.getByText("Showing 1 of 8 inventory items")).toBeTruthy();
    expect(screen.getByText("Surf Excel Matic")).toBeTruthy();
    expect(screen.queryByText("2-Minute Noodles")).toBeNull();
  });

  it("updates a sample reorder point inline and refreshes the alert", async () => {
    const user = userEvent.setup();
    toastSuccess.mockClear();
    render(createElement(InventoryView));

    await user.click(screen.getByRole("button", { name: "Edit reorder point for 2-Minute Noodles" }));
    const input = screen.getByRole("spinbutton", { name: "Reorder point for 2-Minute Noodles" });
    await user.clear(input);
    await user.type(input, "40");
    await user.click(screen.getByRole("button", { name: "Save reorder point for 2-Minute Noodles" }));

    const stockAlert = screen.getAllByRole("alert").find(alert => alert.textContent?.includes("SKUs below reorder point"));
    expect(stockAlert?.textContent).toContain("2 SKUs below reorder point");
    expect(screen.getByRole("button", { name: "Edit reorder point for 2-Minute Noodles" }).textContent).toContain("40");
    expect(toastSuccess).toHaveBeenCalledWith("2-Minute Noodles reorder point updated to 40.");
  });
});
