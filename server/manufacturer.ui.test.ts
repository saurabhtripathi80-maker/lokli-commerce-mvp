/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import ManufacturerHub from "@/pages/ManufacturerHub";

vi.mock("@/components/PlatformTopbar", () => ({ PlatformTopbar: () => null }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    network: {
      overview: { useQuery: () => ({ data: { summary: { catalogCount: 8, demandActions: 18, stockAtRisk: 4, orderActivity: 126, paymentEvents: 28, paidEvents: 19, inTransitCount: 12 } } }) },
      productionSummary: { useQuery: () => ({ data: { plannedQuantity: 18000, producedQuantity: 12600, completedBatches: 24, delayedBatches: 2, activeBatches: 7, territory: "National" } }) },
      productionBatches: { useQuery: () => ({ data: [{ id: 1, batchNumber: "B-2408", productHandle: "2-minute-noodles", territory: "National", plannedQuantity: 1200, producedQuantity: 600, stage: "packaging" }] }) },
      createProductionBatch: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      updateProductionStage: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

afterEach(() => cleanup());

describe("manufacturer command center", () => {
  it("navigates through interactive dashboard actions and analytics", async () => {
    const user = userEvent.setup();
    render(createElement(ManufacturerHub));
    expect(screen.getByText("Control the next batch before the shelf is empty.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Open analytics" }));
    expect(screen.getByText("Demand intelligence that turns into a batch plan.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "AI forecast" }));
    expect(screen.getByText("Forecast accuracy")).toBeTruthy();
  });

  it("searches products and supports retailer onboarding", async () => {
    const user = userEvent.setup();
    render(createElement(ManufacturerHub));
    await user.click(screen.getByRole("button", { name: "Products / SKUs" }));
    const search = screen.getByRole("textbox", { name: "Search products or SKUs" });
    await user.type(search, "Maggi");
    expect(screen.getByText("2-Minute Noodles")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retailers" }));
    await user.click(screen.getByRole("button", { name: /Add new retailer/i }));
    await user.type(screen.getByLabelText("Retailer business name"), "Verma Supermart");
    await user.click(screen.getByRole("button", { name: "Add retailer" }));
    expect(screen.getByText("Verma Supermart")).toBeTruthy();
  });

  it("generates a production requirement PO and shows stage notifications", async () => {
    const user = userEvent.setup();
    render(createElement(ManufacturerHub));
    await user.click(screen.getByRole("button", { name: "Purchase Orders" }));
    expect(screen.getByText("Generate the next production PO.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Create PO draft" }));
    await user.click(screen.getByRole("button", { name: "Production" }));
    expect(screen.getByText("Stage-wise notifications")).toBeTruthy();
    expect(screen.getByText("Notification queued")).toBeTruthy();
    expect(screen.getByText("Line 01 · Noodles")).toBeTruthy();
    expect(screen.getByLabelText(/Raw material stage for Maggi 70g/)).toBeTruthy();
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter production lines by status" }), "Quality check");
    expect(screen.getByText("Dairy Whitener 200g")).toBeTruthy();
    expect(screen.queryByText("Maggi 70g")).toBeNull();
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter production lines by status" }), "All stages");
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort production lines" }), "eta");
    expect(screen.getByText("4 lines shown")).toBeTruthy();
  });
});
