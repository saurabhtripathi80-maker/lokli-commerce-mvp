/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, useState } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import RetailerHub, { AnalyticsOperationsView, DeliveryOperationsView, EmployeesOperationsView, GroupBuyingView, InventoryOperationsView, InventoryView, LedgerView, OrdersView, POSView, ProductsView, PurchasingView, ReportsOperationsView, SettingsOperationsView, TransactionsView } from "@/pages/RetailerHub";
import { demoProducts } from "@/data/demoCatalog";
import { searchRetailItems } from "@shared/retailerInventory";

const toastSuccess = vi.hoisted(() => vi.fn());
const saleMutate = vi.hoisted(() => vi.fn());
vi.mock("@/components/PlatformTopbar", () => ({ PlatformTopbar: () => null }));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    retailer: {
      myRole: { useQuery: () => ({ data: "retailer_owner" }) },
      dashboardSnapshot: { useQuery: () => ({ data: { salesMinor: 0, orderCount: 0, averageBasketMinor: 0, lowStockCount: 0, inTransitCount: 0, delayedDeliveryCount: 0, unpaidMinor: 0 } }) },
      manufacturerCatalog: { useQuery: () => ({ data: [] }) },
      assortment: { useQuery: () => ({ data: [], refetch: vi.fn() }) },
      saveAssortment: { useMutation: (options: { onSuccess?: (_result: unknown, input: { productHandles: string[] }) => void; onError?: (error: Error) => void }) => ({ mutate: (input: { productHandles: string[] }) => options.onSuccess?.({}, input), isPending: false }) },
      clearAssortment: { useMutation: (options: { onSuccess?: () => void; onError?: (error: Error) => void }) => ({ mutate: () => options.onSuccess?.(), isPending: false }) },
      inventoryBalances: { useQuery: () => ({ data: [] }) },
      purchaseRecommendations: { useQuery: () => ({ data: [{ productHandle: "surf-matic-2kg", currentStock: 4, recommendedPurchase: 24, expectedDaysLeft: 2, supplierName: "Kiran Wholesale Mart", supplierMoq: 12, supplierLeadTimeDays: 3, supplierCompanyId: 1, unitPriceMinor: 35000, estimatedCostMinor: 840000 }] }) },
      purchaseOrders: { useQuery: () => ({ data: [{ id: 7, purchaseOrderNumber: "LOKLI-PO-7", supplierCompanyId: 1, supplierName: "Kiran Wholesale Mart", status: "approved", confirmationStatus: "confirmed", totalMinor: 840000, expectedAt: new Date("2026-09-02T00:00:00.000Z"), receivingNote: null, lines: [{ id: 71, purchaseOrderId: 7, productHandle: "surf-matic-2kg", quantity: 24, unitPriceMinor: 35000, receivedQuantity: 0, shortageQuantity: 0, damagedQuantity: 0 }] }] }) },
      generatePurchaseOrder: { useMutation: (options: { onSuccess?: (result: { purchaseOrderNumber: string }) => void; onError?: (error: Error) => void }) => ({ mutate: () => options.onSuccess?.({ purchaseOrderNumber: "LOKLI-PO-8" }), isPending: false }) },
      confirmPurchaseOrder: { useMutation: (options: { onSuccess?: (result: { status: string }) => void; onError?: (error: Error) => void }) => ({ mutate: () => options.onSuccess?.({ status: "confirmed" }), isPending: false }) },
      updatePurchaseOrderStatus: { useMutation: (options: { onSuccess?: (result: { status: string }) => void; onError?: (error: Error) => void }) => ({ mutate: () => options.onSuccess?.({ status: "dispatched" }), isPending: false }) },
      receiveStock: { useMutation: (options: { onSuccess?: (result: { acceptedUnits: number }) => void; onError?: (error: Error) => void }) => ({ mutate: () => options.onSuccess?.({ acceptedUnits: 20 }), isPending: false }) },
      posTransactions: { useQuery: () => ({ data: [], isLoading: false, refetch: vi.fn() }) },
      completePosSale: {
        useMutation: (options: { onSuccess?: (result: { persisted: boolean; orderReference?: string; receipt?: unknown }) => void; onError?: (error: Error) => void }) => ({
          mutate: (input: unknown, callbacks?: { onSuccess?: () => void }) => {
            saleMutate(input);
            options.onSuccess?.({ persisted: false });
            callbacks?.onSuccess?.();
          },
        }),
      },
      refundPosSale: {
        useMutation: (options: { onSuccess?: (result: { persisted: boolean }) => void; onError?: (error: Error) => void }) => ({ mutate: () => options.onSuccess?.({ persisted: false }) }),
      },
    },
    useUtils: () => ({ retailer: { purchaseOrders: { invalidate: vi.fn() }, inventoryBalances: { invalidate: vi.fn() }, purchaseRecommendations: { invalidate: vi.fn() } } }),
    platform: {
      recordSuccessfulRepayment: { useMutation: (options: { onSuccess?: (_result: unknown, input: { repaymentReference: string }) => void }) => ({ mutate: (input: { repaymentReference: string }) => options.onSuccess?.({}, input), isPending: false }) },
    },
  },
}));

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
  it("labels order fulfilment movements and accurately explains batch expiry safeguards", () => {
    const source = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
    expect(source).toContain('fulfilment:"Order fulfilment"');
    expect(source).toContain("Expired quantities in tracked batches are excluded from new reservations and blocked from POS sales and order fulfilment.");
    expect(source).toContain("Historical stock without batch records cannot be checked against batch expiry dates.");
    expect(source).not.toContain("Automatic expiry write-off and expired-batch sale blocking require batch-aware POS/order allocation");
  });
  it("shows persisted recommendations and lets a retailer open receiving", async () => {
    const user = userEvent.setup();
    render(createElement(PurchasingView));
    expect(screen.getByText("Persisted inventory + supplier catalog")).toBeTruthy();
    expect(screen.getAllByText("Surf Excel Matic").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Supplier confirmed")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Receive stock" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Reconcile LOKLI-PO-7")).toBeTruthy();
    expect(screen.getByLabelText("Accepted")).toBeTruthy();
    expect(screen.getByLabelText("Shortage")).toBeTruthy();
    expect(screen.getByLabelText("Damaged")).toBeTruthy();
  });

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

    expect(screen.getByText("₹698")).toBeTruthy();
    expect(screen.getByText("2", { selector: "span" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Decrease Surf Excel Matic quantity" }));
    expect(screen.getByText("₹349")).toBeTruthy();
  });

  it("fires Complete Sale for a populated POS cart", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(createElement(POSView, { search: "", setSearch: () => undefined, filtered: demoProducts, cart: [{ product: demoProducts[0], quantity: 2 }], total: demoProducts[0].price * 2, changeQty: () => undefined, selectedPayment: "cash", onComplete }));

    await user.click(screen.getByRole("button", { name: /^Cash ✓$/ }));
    await user.click(screen.getByRole("button", { name: "Complete Sale" }));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("does not expose a demo POS to a retailer without a verified Supabase session", () => {
    render(createElement(RetailerHub, { initialView: "POS / Billing", params: {} }));

    expect(screen.getByText("Restoring your secure account session…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cash", exact: true })).toBeNull();
    expect(screen.queryByRole("button", { name: "Complete Sale" })).toBeNull();
    expect(screen.queryByText("2-Minute Noodles")).toBeNull();
  });

  it("shows payment-confirmed receipt actions after a completed sale", () => {
    const setReceipt = vi.fn();
    const onRefund = vi.fn();
    render(createElement(POSView, { search: "", setSearch: () => undefined, filtered: demoProducts, cart: [], total: 0, changeQty: () => undefined, receipt: { orderReference: "POS-RECEIPT1", transactionId: 9, paymentMethod: "upi", subtotalMinor: 2400, taxMinor: 120, totalMinor: 2520, lines: [{ productHandle: "loose-demo-1", name: "Loose coriander", description: "Weighted line · Manual weigh", quantity: 2, unitPriceMinor: 1200 }] }, setReceipt, onRefund, onComplete: () => undefined }));
    expect(screen.getByText("Sale receipt")).toBeTruthy();
    expect(screen.getByText(/Payment confirmed via UPI/)).toBeTruthy();
    expect(screen.getByText("Weighted line · Manual weigh")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Print receipt" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Share receipt" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Refund sale" })).toBeTruthy();
  });

  it("filters sales, exports CSV, and opens original receipt actions", async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => "blob:lokli-csv");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    render(createElement(TransactionsView));
    expect(screen.getByText("Daily sales revenue")).toBeTruthy();
    expect(screen.getByText("₹148.05")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-08-25" } });
    expect(screen.getByText("1 of 2 records shown")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(createObjectURL).toHaveBeenCalled();
    expect(screen.getAllByText("₹53.55").length).toBeGreaterThan(0);
    await user.click(screen.getAllByRole("button", { name: "View receipt" })[0]);
    expect(screen.getByText("Original receipt")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Print" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Email" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });

  it("lists past sales and initiates a demo refund from a history row", async () => {
    const user = userEvent.setup();
    toastSuccess.mockClear();
    render(createElement(TransactionsView));
    expect(screen.getByText("POS-DEMO-1042")).toBeTruthy();
    expect(screen.getByText("upi")).toBeTruthy();
    await user.click(screen.getAllByRole("button", { name: "Initiate refund" })[0]);
    expect(screen.getAllByText("Refunded")[0]).toBeTruthy();
    expect(toastSuccess).toHaveBeenCalledWith("POS-DEMO-1042 marked refunded in demo mode.");
  });

  it("adds a weighted loose-product line to the billing flow", async () => {
    const user = userEvent.setup();
    const addLooseProduct = vi.fn();
    render(createElement(POSView, { search: "", setSearch: () => undefined, filtered: demoProducts, cart: [], total: 0, changeQty: () => undefined, onAddLooseProduct: addLooseProduct, onComplete: () => undefined }));
    await user.type(screen.getByRole("textbox", { name: "Loose weight" }), "1.5");
    await user.type(screen.getByRole("textbox", { name: "Loose rate" }), "80");
    await user.click(screen.getByRole("button", { name: "Apply loose price" }));
    expect(addLooseProduct).toHaveBeenCalledWith(120);
  });

  it("supports loose-product weight pricing validation in POS", async () => {
    const user = userEvent.setup();
    toastSuccess.mockClear();
    render(createElement(POSView, { search: "", setSearch: () => undefined, filtered: demoProducts, cart: [], total: 0, changeQty: () => undefined, onComplete: () => undefined }));
    await user.type(screen.getByRole("textbox", { name: "Loose weight" }), "1.5");
    await user.type(screen.getByRole("textbox", { name: "Loose rate" }), "80");
    await user.click(screen.getByRole("button", { name: "Apply loose price" }));
    expect(toastSuccess).toHaveBeenCalledWith("Loose product line priced at ₹120.00.");
  });

  it("reviews scanned bill lines and saves a purchase-order draft", async () => {
    const user = userEvent.setup();
    toastSuccess.mockClear();
    render(createElement(InventoryOperationsView));
    await user.click(screen.getAllByRole("button", { name: "Scan supplier bill" })[0]);
    expect(screen.getByText("Supplier bill scanner")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Add all scanned lines" }));
    expect(screen.getByText("Imported")).toBeTruthy();
    expect(screen.getAllByText(/2-Minute Noodles/).length).toBeGreaterThan(1);
    await user.click(screen.getAllByRole("button", { name: "Create purchase order" })[0]);
    await user.click(screen.getByRole("button", { name: "Save PO draft" }));
    expect(toastSuccess).toHaveBeenCalledWith("Purchase-order draft saved with 2 editable lines.");
  });

  it("accepts orders and removes an out-of-stock line", async () => {
    const user = userEvent.setup();
    render(createElement(OrdersView));
    await user.click(screen.getByRole("button", { name: "Accept order" }));
    expect(screen.getAllByText(/Accepted/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "Remove Fresh Bread from LK-20842" }));
    expect(screen.queryByText("Fresh Bread", { selector: "span" })).toBeNull();
  });

  it("adds a manually entered product after catalog discovery", async () => {
    const user = userEvent.setup();
    render(createElement(ProductsView));
    await user.type(screen.getByRole("textbox", { name: "Product name" }), "Local Poha");
    await user.type(screen.getByRole("textbox", { name: "Brand name" }), "Kumar Foods");
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(screen.getByText("Local Poha")).toBeTruthy();
    expect(toastSuccess).toHaveBeenCalledWith("Product added to the retailer catalog.");
  });

  it("switches Udhaar / Ledger between customer and supplier sections", async () => {
    const user = userEvent.setup();
    render(createElement(LedgerView));
    expect(screen.getByText("Customer udhaar")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Supplier ledger" }));
    expect(screen.getByText("Northline Brands")).toBeTruthy();
    expect(screen.queryByText("Ramesh Verma")).toBeNull();
  });

  it("opens a concrete delivery tracking panel", async () => {
    const user = userEvent.setup();
    render(createElement(DeliveryOperationsView));
    await user.click(screen.getAllByRole("button", { name: "Open map" })[0]);
    expect(screen.getByText("Live route panel")).toBeTruthy();
    expect(screen.getByText("Store → Local hub → Customer")).toBeTruthy();
    expect(screen.getByText("Driver connected")).toBeTruthy();
  });

  it("generates analytics, attendance, settings, and report actions", async () => {
    const user = userEvent.setup();
    toastSuccess.mockClear();
    render(createElement(AnalyticsOperationsView));
    await user.click(screen.getByRole("button", { name: "Generate offer idea" }));
    expect(screen.getByRole("button", { name: "Promotion idea generated" })).toBeTruthy();
    expect(screen.getByText("Revenue generation")).toBeTruthy();
    expect(screen.getByText("Forecasting")).toBeTruthy();
    expect(screen.getByText(/Generated from .* tracked sales/)).toBeTruthy();
    cleanup();
    render(createElement(EmployeesOperationsView));
    await user.click(screen.getAllByRole("button", { name: "Toggle attendance" })[0]);
    expect(screen.getByText("Absent")).toBeTruthy();
    cleanup();
    render(createElement(SettingsOperationsView));
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    expect(screen.getByRole("button", { name: "Profile saved" })).toBeTruthy();
    cleanup();
    const createObjectURL = vi.fn(() => "blob:report");
    Object.assign(URL, { createObjectURL });
    render(createElement(ReportsOperationsView));
    await user.click(screen.getByRole("button", { name: "Feature-wise reports" }));
    expect(screen.getByText("POS / Billing")).toBeTruthy();
    await user.click(screen.getAllByRole("button", { name: "Excel" })[0]);
    await user.click(screen.getAllByRole("button", { name: "PDF" })[0]);
    expect(createObjectURL).toHaveBeenCalledTimes(2);
  });

  it("shows purchasing actions and advances a draft purchase order", async () => {
    const user = userEvent.setup();
    toastSuccess.mockClear();
    render(createElement(GroupBuyingView));
    expect(screen.getByText("Buy the right stock at the right time.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Submit to supplier" }));
    expect(toastSuccess).toHaveBeenCalledWith("PO-1048 moved to Submitted.");
    expect(screen.getByText("36% to next drop")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Add 8 units" }));
    expect(screen.getByText("52% to next drop")).toBeTruthy();
  });

  it("shows pending offline POS transactions awaiting reconnect", () => {
    window.localStorage.setItem("lokli:pos-pending", "2");
    render(createElement(POSView, { search: "", setSearch: () => undefined, filtered: demoProducts, cart: [], total: 0, changeQty: () => undefined, onComplete: () => undefined }));
    expect(screen.getByRole("status").textContent).toContain("2 offline transactions pending sync");
    window.localStorage.removeItem("lokli:pos-pending");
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

describe("retailer batch-to-stock reconciliation", () => {
  it("compares on-hand stock with remaining tracked batch quantities", () => {
    const source = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
    expect(source).toContain("Batch-to-stock reconciliation");
    expect(source).toContain("const trackedBySku=new Map<string,number>()");
    expect(source).toContain("for(const batch of batches)");
    expect(source).toContain("trackedBySku.get(r.sku.id)||0");
    expect(source).toContain("untracked:onHand-tracked");
    expect(source).toContain("Batch exceeds stock");
  });

  it("does not misclassify legacy untracked stock as an automatic error", () => {
    const source = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
    expect(source).toContain("Untracked stock");
    expect(source).toContain("Untracked remainder can represent opening stock created before batch tracking.");
    expect(source).toContain("It is not automatically treated as an error.");
  });

  it("paginates active batches and warns only when the 5,000-row safety cap is reached", () => {
    const source = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
    expect(source).toContain("const batchPageSize=500;const batchSafetyCap=5000");
    expect(source).toContain('.order("id",{ascending:true}).range(batchOffset,batchOffset+batchPageSize-1)');
    expect(source).toContain("setBatchListTruncated(activeBatches.length>=batchSafetyCap)");
    expect(source).toContain("Reconciliation totals are capped and may be partial");
    expect(source).not.toContain(".limit(500)");
  });

  it("aggregates tracked batch quantities by SKU in one pass", () => {
    const source = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
    expect(source).toContain("const trackedBySku=new Map<string,number>()");
    expect(source).toContain("for(const batch of batches)");
    expect(source).toContain("trackedBySku.get(r.sku.id)||0");
    expect(source).not.toContain("batches.filter(b=>b.sku_id===r.sku.id)");
  });

  it("summarizes reconciliation by SKU counts, not incomparable mixed units", () => {
    const source = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
    expect(source).toContain("skusWithStock");
    expect(source).toContain("skusWithUntrackedRemainder");
    expect(source).toContain("SKUs with on-hand stock");
    expect(source).toContain("SKUs with untracked remainder");
    expect(source).not.toContain("batchReconciliationSummary.onHand");
    expect(source).not.toContain("batchReconciliationSummary.tracked");
  });
});


describe("retailer batch source movement provenance", () => {
  it("loads source movement links and exposes missing active-batch links", () => {
    const source = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
    expect(source).toContain("source_movement_id:string|null");
    expect(source).toContain("goods_receipt_item_id,source_movement_id");
    expect(source).toContain("if(!batch.source_movement_id)");
    expect(source).toContain("unlinkedBatchCount");
    expect(source).toContain("Active batches linked to inward movement");
    expect(source).toContain("Active batches missing movement link");
    expect(source).toContain("Missing movement links can indicate legacy batch records");
  });

  it("counts missing links by SKU without changing stock quantities", () => {
    const source = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
    expect(source).toContain("batchCountBySku");
    expect(source).toContain("unlinkedBySku");
    expect(source).toContain("s.unlinkedBatches+=r.unlinkedBatchCount");
    expect(source).toContain("const unlinkedBatchCount=unlinkedBySku.get(r.sku.id)||0");
    expect(source).not.toContain("setOnHandQuantity");
    expect(source).not.toContain("update({on_hand_quantity");
  });
});
