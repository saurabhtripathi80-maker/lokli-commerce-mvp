import { describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({
  createRetailerOffer: vi.fn(),
  getRetailerDashboardSnapshot: vi.fn(),
  createRetailerPosSale: vi.fn(),
  listRetailerInventoryBalances: vi.fn(),
  listRetailerOffers: vi.fn(),
  refundRetailerPosSale: vi.fn(),
  listPublishedManufacturerCatalog: vi.fn(),
  listRetailerAssortment: vi.fn(),
  saveRetailerAssortment: vi.fn(),
  clearRetailerAssortment: vi.fn(),
  getRetailerPurchaseRecommendations: vi.fn(),
  listRetailerPurchaseOrders: vi.fn(),
  updateRetailerPurchaseOrderConfirmation: vi.fn(),
  updateRetailerPurchaseOrderStatus: vi.fn(),
  receiveRetailerPurchaseOrder: vi.fn(),
}));

vi.mock("./db", () => ({
  createRetailerOffer: mocks.createRetailerOffer,
  getRetailerDashboardSnapshot: mocks.getRetailerDashboardSnapshot,
  createRetailerPosSale: mocks.createRetailerPosSale,
  listRetailerInventoryBalances: mocks.listRetailerInventoryBalances,
  listRetailerOffers: mocks.listRetailerOffers,
  refundRetailerPosSale: mocks.refundRetailerPosSale,
  listPublishedManufacturerCatalog: mocks.listPublishedManufacturerCatalog,
  listRetailerAssortment: mocks.listRetailerAssortment,
  saveRetailerAssortment: mocks.saveRetailerAssortment,
  clearRetailerAssortment: mocks.clearRetailerAssortment,
  getRetailerPurchaseRecommendations: mocks.getRetailerPurchaseRecommendations,
  listRetailerPurchaseOrders: mocks.listRetailerPurchaseOrders,
  updateRetailerPurchaseOrderConfirmation: mocks.updateRetailerPurchaseOrderConfirmation,
  updateRetailerPurchaseOrderStatus: mocks.updateRetailerPurchaseOrderStatus,
  receiveRetailerPurchaseOrder: mocks.receiveRetailerPurchaseOrder,
}));

import { retailerRouter } from "./routers/retailer";

const ctx = { user: null } as TrpcContext;
const authCtx = { user: { id: 1, openId: "retailer-test", role: "user", name: "Retailer Test", email: "retailer@test.local" } } as TrpcContext;

describe("retailer router", () => {
  it("maps festival promotion creation to a persisted draft", async () => {
    mocks.createRetailerOffer.mockResolvedValue({ id: 42, status: "draft", persisted: true });

    const result = await retailerRouter.createCaller(ctx).createPromotion({
      companyId: 1,
      title: "Diwali essentials",
      promotionType: "festival",
      discountValue: 15,
    });

    expect(result).toEqual({ id: 42, status: "draft", persisted: true });
    expect(mocks.createRetailerOffer).toHaveBeenCalledWith({
      companyId: 1,
      title: "Diwali essentials",
      offerType: "festival",
      discountValue: 15,
      productHandle: undefined,
      startsAt: undefined,
      endsAt: undefined,
    });
  });

  it("passes promotion start and end dates to the persisted offer service", async () => {
    mocks.createRetailerOffer.mockResolvedValue({ id: 43, status: "draft", persisted: true });
    const startsAt = new Date("2026-08-25T00:00:00.000Z");
    const endsAt = new Date("2026-08-31T23:59:59.000Z");
    await retailerRouter.createCaller(ctx).createPromotion({ companyId: 1, title: "Weekend coupon", promotionType: "discount", discountValue: 10, startsAt, endsAt });
    expect(mocks.createRetailerOffer).toHaveBeenCalledWith({ companyId: 1, title: "Weekend coupon", offerType: "percentage", discountValue: 10, productHandle: undefined, startsAt, endsAt });
  });

  it("maps coupon campaigns with lifecycle dates to persisted coupon offers", async () => {
    mocks.createRetailerOffer.mockResolvedValue({ id: 44, status: "draft", persisted: true });
    const startsAt = new Date("2026-09-01T00:00:00.000Z");
    const endsAt = new Date("2026-09-07T23:59:59.000Z");
    await retailerRouter.createCaller(ctx).createPromotion({ companyId: 1, title: "Weekly coupon", promotionType: "coupon", discountValue: 20, startsAt, endsAt });
    expect(mocks.createRetailerOffer).toHaveBeenCalledWith({ companyId: 1, title: "Weekly coupon", offerType: "coupon", discountValue: 20, productHandle: undefined, startsAt, endsAt });
  });

  it("hands a completed POS basket to the persisted sale service", async () => {
    mocks.createRetailerPosSale.mockResolvedValue({ orderReference: "POS-ABCD1234", transactionId: 8, persisted: true });

    const result = await retailerRouter.createCaller(ctx).completePosSale({
      paymentMethod: "upi",
      lines: [{ productHandle: "maggi-70g", quantity: 2, unitPriceMinor: 1200, availableQuantityBeforeSale: 6 }],
    });

    expect(result).toMatchObject({ orderReference: "POS-ABCD1234", persisted: true });
    expect(mocks.createRetailerPosSale).toHaveBeenCalledWith({
      storeId: 1,
      cashierUserId: 1,
      paymentMethod: "upi",
      lines: [{ productHandle: "maggi-70g", quantity: 2, unitPriceMinor: 1200, availableQuantityBeforeSale: 6 }],
      discountMinor: 0,
    });
  });

  it("maps a persisted refund request for returned POS items", async () => {
    mocks.refundRetailerPosSale.mockResolvedValue({ transactionId: 8, refundedMinor: 2400, persisted: true });
    const result = await retailerRouter.createCaller(ctx).refundPosSale({ transactionId: 8, reason: "Customer return", lines: [{ productHandle: "maggi-70g", quantity: 2 }] });
    expect(result).toEqual({ transactionId: 8, refundedMinor: 2400, persisted: true });
    expect(mocks.refundRetailerPosSale).toHaveBeenCalledWith({ transactionId: 8, reason: "Customer return", lines: [{ productHandle: "maggi-70g", quantity: 2 }] });
  });

  it("exposes persisted dashboard metrics for the retailer home", async () => {
    mocks.getRetailerDashboardSnapshot.mockResolvedValue({ salesMinor: 1846000, orderCount: 42, averageBasketMinor: 43952, lowStockCount: 6, inTransitCount: 12, delayedCount: 2, unpaidMinor: 824000, updatedAt: new Date("2026-08-26T00:00:00.000Z") });
    const result = await retailerRouter.createCaller(ctx).dashboardSnapshot({ storeId: 1 });
    expect(result).toMatchObject({ salesMinor: 1846000, orderCount: 42, lowStockCount: 6, delayedCount: 2 });
    expect(mocks.getRetailerDashboardSnapshot).toHaveBeenCalledWith({ storeId: 1 });
  });

  it("exposes manufacturer merchandising metadata through the catalog procedure", async () => {
    mocks.listPublishedManufacturerCatalog.mockResolvedValue([{ handle: "mdh", title: "Chana Masala", skuCode: "MDH-100", packSize: "100g", merchandisingBadge: "Bestseller" }]);
    const result = await retailerRouter.createCaller(ctx).manufacturerCatalog();
    expect(result[0]).toMatchObject({ handle: "mdh", merchandisingBadge: "Bestseller" });
  });

  it("persists, lists, and clears retailer assortment selections", async () => {
    mocks.saveRetailerAssortment.mockResolvedValue({ saved: 2, productHandles: ["mdh", "fortune-oil"] });
    mocks.listRetailerAssortment.mockResolvedValue([{ productHandle: "mdh", status: "selected" }]);
    mocks.clearRetailerAssortment.mockResolvedValue({ cleared: 1 });
    const caller = retailerRouter.createCaller(authCtx);
    await expect(caller.saveAssortment({ retailerCompanyId: 1, skuIds: [], productHandles: ["mdh", "fortune-oil"] })).resolves.toMatchObject({ saved: 2 });
    await expect(caller.assortment({ retailerCompanyId: 1 })).resolves.toHaveLength(1);
    await expect(caller.clearAssortment({ retailerCompanyId: 1 })).resolves.toEqual({ cleared: 1 });
  });

  it("routes persisted purchasing and receiving workflows through protected procedures", async () => {
    mocks.getRetailerPurchaseRecommendations.mockResolvedValue([{ productHandle: "maggi-70g", currentStock: 4, recommendedPurchase: 24 }]);
    mocks.listRetailerPurchaseOrders.mockResolvedValue([{ id: 9, purchaseOrderNumber: "LOKLI-PO-9", lines: [] }]);
    mocks.updateRetailerPurchaseOrderConfirmation.mockResolvedValue({ updated: true, status: "confirmed" });
    mocks.updateRetailerPurchaseOrderStatus.mockResolvedValue({ updated: true, status: "dispatched" });
    mocks.receiveRetailerPurchaseOrder.mockResolvedValue({ updated: true, acceptedUnits: 20, shortageUnits: 2, damagedUnits: 2, status: "delivered" });
    const caller = retailerRouter.createCaller(authCtx);
    await expect(caller.purchaseRecommendations({ storeId: 1, retailerCompanyId: 1, days: 7 })).resolves.toHaveLength(1);
    await expect(caller.purchaseOrders({ retailerCompanyId: 1 })).resolves.toHaveLength(1);
    await expect(caller.confirmPurchaseOrder({ purchaseOrderId: 9, status: "confirmed", note: "Confirmed by supplier" })).resolves.toEqual({ updated: true, status: "confirmed" });
    await expect(caller.updatePurchaseOrderStatus({ purchaseOrderId: 9, status: "dispatched" })).resolves.toEqual({ updated: true, status: "dispatched" });
    await expect(caller.receiveStock({ purchaseOrderId: 9, storeId: 1, lines: [{ lineId: 11, receivedQuantity: 20, shortageQuantity: 2, damagedQuantity: 2 }] })).resolves.toMatchObject({ acceptedUnits: 20, status: "delivered" });
    expect(mocks.updateRetailerPurchaseOrderConfirmation).toHaveBeenCalledWith({ purchaseOrderId: 9, status: "confirmed", note: "Confirmed by supplier", userId: 1 });
    expect(mocks.receiveRetailerPurchaseOrder).toHaveBeenCalledWith({ purchaseOrderId: 9, storeId: 1, lines: [{ lineId: 11, receivedQuantity: 20, shortageQuantity: 2, damagedQuantity: 2 }], userId: 1 });
  });

  it("returns saved retailer drafts for the review queue", async () => {
    mocks.listRetailerOffers.mockResolvedValue([{ id: 1, title: "Weekend essentials", offerType: "fixed", discountValue: 10, status: "draft" }]);

    const result = await retailerRouter.createCaller(ctx).offers({ companyId: 1 });

    expect(result[0]).toMatchObject({ title: "Weekend essentials", status: "draft" });
  });
});
