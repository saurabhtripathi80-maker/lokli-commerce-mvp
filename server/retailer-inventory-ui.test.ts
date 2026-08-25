/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { createElement, useState } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InventoryView, POSView } from "@/pages/RetailerHub";
import { demoProducts } from "@/data/demoCatalog";
import { searchRetailItems } from "@shared/retailerInventory";

const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: toastSuccess }),
}));

afterEach(() => cleanup());

function PosSearchHarness() {
  const [search, setSearch] = useState("");
  const filtered = searchRetailItems(demoProducts, search, (_, index) => [`SKU-${String(1040 + index)}`, `890100000${String(index + 1).padStart(3, "0")}`]);
  return createElement(POSView, { search, setSearch, filtered, cart: [], total: 0, changeQty: () => undefined, onComplete: () => undefined });
}

function PosCartHarness() {
  const [search, setSearch] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const filtered = searchRetailItems(demoProducts, search, (_, index) => [`SKU-${String(1040 + index)}`, `890100000${String(index + 1).padStart(3, "0")}`]);
  const cart = demoProducts.filter(product => (quantities[product.id] ?? 0) > 0).map(product => ({ product, quantity: quantities[product.id] }));
  const total = cart.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
  const changeQty = (id: string, delta: number) => setQuantities(current => ({ ...current, [id]: Math.max(0, (current[id] ?? 0) + delta) }));
  return createElement(POSView, { search, setSearch, filtered, cart, total, changeQty, onComplete: () => undefined });
}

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

  it("searches POS items by sample SKU and product name", async () => {
    const user = userEvent.setup();
    render(createElement(PosSearchHarness));

    const search = screen.getByPlaceholderText("Search product, SKU, barcode…");
    await user.type(search, "SKU-1043");

    expect(screen.getByRole("option", { name: /Surf Excel Matic/ })).toBeTruthy();
    expect(screen.queryByText("2-Minute Noodles")).toBeNull();
  });

  it("shows POS autocomplete matches and selects one with the keyboard", async () => {
    const user = userEvent.setup();
    render(createElement(PosSearchHarness));

    const search = screen.getByPlaceholderText("Search product, SKU, barcode…");
    await user.type(search, "SKU-1043");

    expect(screen.getByRole("listbox", { name: "Matching items" })).toBeTruthy();
    expect(screen.getByRole("option", { name: /Surf Excel Matic/ })).toBeTruthy();
    await user.keyboard("{ArrowDown}{Enter}");

    expect((search as HTMLInputElement).value).toBe("Surf Excel Matic");
  });

  it("adjusts quantities in the cart after an autocomplete item is added", async () => {
    const user = userEvent.setup();
    render(createElement(PosCartHarness));

    const search = screen.getByPlaceholderText("Search product, SKU, barcode…");
    await user.type(search, "SKU-1043");
    await user.keyboard("{Enter}");

    expect(screen.getByRole("button", { name: "Increase Surf Excel Matic quantity" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Increase Surf Excel Matic quantity" }));

    expect(screen.getByText("₹733")).toBeTruthy();
    expect(screen.getByText("2", { selector: "span" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Decrease Surf Excel Matic quantity" }));
    expect(screen.getByText("₹366")).toBeTruthy();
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
