import { describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({
  getDeliveryMetrics: vi.fn(),
  getDemandMetrics: vi.fn(),
  getInventorySignals: vi.fn(),
  getOrderByReference: vi.fn(),
  getOrderMetrics: vi.fn(),
  getPaymentMetrics: vi.fn(),
  listRecentDemandEvents: vi.fn(),
  listRecentOrderActivity: vi.fn(),
  listProducts: vi.fn(),
  recordDemandEvent: vi.fn(),
}));

vi.mock("./db", () => ({
  getDeliveryMetrics: mocks.getDeliveryMetrics,
  getDemandMetrics: mocks.getDemandMetrics,
  getInventorySignals: mocks.getInventorySignals,
  getOrderByReference: mocks.getOrderByReference,
  getOrderMetrics: mocks.getOrderMetrics,
  getPaymentMetrics: mocks.getPaymentMetrics,
  listRecentDemandEvents: mocks.listRecentDemandEvents,
  listRecentOrderActivity: mocks.listRecentOrderActivity,
  recordDemandEvent: mocks.recordDemandEvent,
}));

vi.mock("./_core/shopify", () => ({
  listProducts: mocks.listProducts,
}));

import { networkRouter } from "./routers/network";

const ctx = { user: null } as TrpcContext;

describe("network router", () => {
  it("turns customer demand into a shared product signal", async () => {
    mocks.listProducts.mockResolvedValue([
      { id: "product-1", handle: "lokli-flow-bottle", title: "LOKLI Flow Bottle" },
    ]);
    mocks.getDemandMetrics.mockResolvedValue([
      { productHandle: "lokli-flow-bottle", actions: 4, latestEventAt: new Date() },
    ]);
    mocks.listRecentDemandEvents.mockResolvedValue([]);
    mocks.getInventorySignals.mockResolvedValue([{ productHandle: "lokli-flow-bottle", availableQuantity: 16, incomingQuantity: 0, reorderPoint: 8, status: "watch", updatedAt: new Date() }]);
    mocks.getOrderMetrics.mockResolvedValue({ orderCount: 1, units: 1, paidMinor: 2800, currencyCode: "INR" });
    mocks.getPaymentMetrics.mockResolvedValue({ paymentCount: 1, paidCount: 1, paidMinor: 2800, currencyCode: "INR" });
    mocks.listRecentOrderActivity.mockResolvedValue([]);
    mocks.getDeliveryMetrics.mockResolvedValue({ inTransitCount: 0, deliveredCount: 0 });

    const overview = await networkRouter.createCaller(ctx).overview({ role: "manufacturer" });

    expect(overview.summary).toMatchObject({ catalogCount: 1, demandActions: 4, stockAtRisk: 0, orderActivity: 1, paidEvents: 1 });
    expect(overview.products[0]).toMatchObject({ handle: "lokli-flow-bottle", inventoryStatus: "watch", availableQuantity: 16 });
    expect(overview.insights[0]?.title).toContain("shared order");
  });

  it("records cart activity as a customer event", async () => {
    mocks.recordDemandEvent.mockResolvedValue(undefined);

    const result = await networkRouter.createCaller(ctx).recordDemand({
      productHandle: "lokli-flow-bottle",
      eventType: "cart_add",
      quantity: 2,
    });

    expect(result).toEqual({ success: true });
    expect(mocks.recordDemandEvent).toHaveBeenCalledWith({
      productHandle: "lokli-flow-bottle",
      eventType: "cart_add",
      quantity: 2,
      source: "customer",
    });
  });

  it("returns a persisted order record by its LOKLI reference", async () => {
    mocks.getOrderByReference.mockResolvedValue({
      orderReference: "LOKLI-1042",
      productHandle: "lokli-flow-bottle",
      quantity: 1,
      orderStatus: "confirmed",
      paymentStatus: "paid",
      deliveryStatus: "preparing",
    });

    const order = await networkRouter.createCaller(ctx).orderStatus({ orderReference: "LOKLI-1042" });

    expect(order).toMatchObject({ orderReference: "LOKLI-1042", deliveryStatus: "preparing" });
  });
});
