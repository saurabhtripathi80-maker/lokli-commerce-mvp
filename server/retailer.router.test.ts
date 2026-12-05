import { describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({
  createRetailerOffer: vi.fn(),
  getRetailerDashboardSnapshot: vi.fn(),
  createRetailerPosSale: vi.fn(),
  createRetailerPurchaseOrder: vi.fn(),
  listRetailerInventoryBalances: vi.fn(),
  listRetailerOffers: vi.fn(),
  listRetailerPosTransactions: vi.fn(),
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
  requireRetailerScope: vi.fn(),
  assertActiveSupplierCompany: vi.fn(),
  assertRetailerPurchaseOrderAccess: vi.fn(),
  assertRetailerPosTransactionAccess: vi.fn(),
}));

vi.mock("./db", () => ({
  createRetailerOffer: mocks.createRetailerOffer,
  getRetailerDashboardSnapshot: mocks.getRetailerDashboardSnapshot,
  createRetailerPosSale: mocks.createRetailerPosSale,
  createRetailerPurchaseOrder: mocks.createRetailerPurchaseOrder,
  listRetailerInventoryBalances: mocks.listRetailerInventoryBalances,
  listRetailerOffers: mocks.listRetailerOffers,
  listRetailerPosTransactions: mocks.listRetailerPosTransactions,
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
  getRetailerMembershipRole: vi.fn().mockResolvedValue("retailer_owner"),
}));

vi.mock("./_core/retailerAccess", () => ({
  requireRetailerScope: mocks.requireRetailerScope,
  assertActiveSupplierCompany: mocks.assertActiveSupplierCompany,
  assertRetailerPurchaseOrderAccess: mocks.assertRetailerPurchaseOrderAccess,
  assertRetailerPosTransactionAccess: mocks.assertRetailerPosTransactionAccess,
}));

import { retailerRouter } from "./routers/retailer";

const unauthenticatedCtx = { user: null } as TrpcContext;
const authCtx = {
  user: { id: 7, openId: "retailer-test", role: "user", name: "Retailer Test", email: "retailer@test.local" },
} as TrpcContext;

describe("retailer router security and scope", () => {
  it("keeps the published supplier catalogue public and read-only", async () => {
    mocks.listPublishedManufacturerCatalog.mockResolvedValue([
      { handle: "mdh", title: "Chana Masala", skuCode: "MDH-100", packSize: "100g", merchandisingBadge: "Bestseller" },
    ]);

    const result = await retailerRouter.createCaller(unauthenticatedCtx).manufacturerCatalog();

    expect(result[0]).toMatchObject({ handle: "mdh", merchandisingBadge: "Bestseller" });
  });

  it("rejects unauthenticated POS writes", async () => {
    await expect(
      retailerRouter.createCaller(unauthenticatedCtx).completePosSale({
        paymentMethod: "upi",
        lines: [{ productHandle: "maggi-70g", quantity: 2, unitPriceMinor: 1200 }],
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    expect(mocks.createRetailerPosSale).not.toHaveBeenCalled();
  });

  it("derives POS store and cashier identity from the authenticated retailer profile", async () => {
    mocks.requireRetailerScope.mockResolvedValue({ companyId: 10, storeId: 20 });
    mocks.createRetailerPosSale.mockResolvedValue({ orderReference: "POS-ABCD1234", transactionId: 8, persisted: true });

    const result = await retailerRouter.createCaller(authCtx).completePosSale({
      paymentMethod: "upi",
      lines: [{ productHandle: "maggi-70g", quantity: 2, unitPriceMinor: 1200 }],
    });

    expect(result).toMatchObject({ orderReference: "POS-ABCD1234", persisted: true });
    expect(mocks.createRetailerPosSale).toHaveBeenCalledWith({
      storeId: 20,
      cashierUserId: 7,
      paymentMethod: "upi",
      lines: [{ productHandle: "maggi-70g", quantity: 2, unitPriceMinor: 1200 }],
      discountMinor: 0,
    });
  });

  it("creates promotions under the authenticated retailer company, not a client company id", async () => {
    mocks.requireRetailerScope.mockResolvedValue({ companyId: 10, storeId: 20 });
    mocks.createRetailerOffer.mockResolvedValue({ id: 42, status: "draft", persisted: true });

    const result = await retailerRouter.createCaller(authCtx).createPromotion({
      title: "Diwali essentials",
      promotionType: "festival",
      discountValue: 15,
    });

    expect(result).toEqual({ id: 42, status: "draft", persisted: true });
    expect(mocks.createRetailerOffer).toHaveBeenCalledWith({
      companyId: 10,
      title: "Diwali essentials",
      offerType: "festival",
      discountValue: 15,
      productHandle: undefined,
      startsAt: undefined,
      endsAt: undefined,
    });
  });

  it("scopes private dashboard, inventory, transaction and offer reads to the authenticated store", async () => {
    mocks.requireRetailerScope.mockResolvedValue({ companyId: 10, storeId: 20 });
    mocks.getRetailerDashboardSnapshot.mockResolvedValue({ salesMinor: 1000, orderCount: 2 });
    mocks.listRetailerInventoryBalances.mockResolvedValue([{ productHandle: "salt", availableQuantity: 3 }]);
    mocks.listRetailerPosTransactions.mockResolvedValue([]);
    mocks.listRetailerOffers.mockResolvedValue([]);

    const caller = retailerRouter.createCaller(authCtx);
    await caller.dashboardSnapshot({ startDate: new Date("2026-12-01T00:00:00.000Z") });
    await caller.inventoryBalances();
    await caller.posTransactions();
    await caller.offers();

    expect(mocks.getRetailerDashboardSnapshot).toHaveBeenCalledWith({
      startDate: new Date("2026-12-01T00:00:00.000Z"),
      storeId: 20,
    });
    expect(mocks.listRetailerInventoryBalances).toHaveBeenCalledWith(20);
    expect(mocks.listRetailerPosTransactions).toHaveBeenCalledWith(20);
    expect(mocks.listRetailerOffers).toHaveBeenCalledWith(10);
  });

  it("checks supplier status and derives the retailer company for purchase orders", async () => {
    mocks.requireRetailerScope.mockResolvedValue({ companyId: 10, storeId: 20 });
    mocks.createRetailerPurchaseOrder.mockResolvedValue({ id: 9, purchaseOrderNumber: "LOKLI-PO-9" });

    await retailerRouter.createCaller(authCtx).generatePurchaseOrder({
      supplierCompanyId: 30,
      expectedAt: new Date("2026-12-10T00:00:00.000Z"),
      lines: [{ productHandle: "maggi-70g", quantity: 24, unitPriceMinor: 1200 }],
    });

    expect(mocks.assertActiveSupplierCompany).toHaveBeenCalledWith(30);
    expect(mocks.createRetailerPurchaseOrder).toHaveBeenCalledWith({
      retailerCompanyId: 10,
      supplierCompanyId: 30,
      expectedAt: new Date("2026-12-10T00:00:00.000Z"),
      lines: [{ productHandle: "maggi-70g", quantity: 24, unitPriceMinor: 1200 }],
    });
  });

  it("checks purchase-order ownership before receiving stock", async () => {
    mocks.requireRetailerScope.mockResolvedValue({ companyId: 10, storeId: 20 });
    mocks.receiveRetailerPurchaseOrder.mockResolvedValue({ updated: true, acceptedUnits: 20, status: "delivered" });

    await retailerRouter.createCaller(authCtx).receiveStock({
      purchaseOrderId: 9,
      lines: [{ lineId: 11, receivedQuantity: 20, shortageQuantity: 0, damagedQuantity: 0 }],
    });

    expect(mocks.assertRetailerPurchaseOrderAccess).toHaveBeenCalledWith(10, 9);
    expect(mocks.receiveRetailerPurchaseOrder).toHaveBeenCalledWith({
      purchaseOrderId: 9,
      lines: [{ lineId: 11, receivedQuantity: 20, shortageQuantity: 0, damagedQuantity: 0 }],
      storeId: 20,
      userId: 7,
    });
  });

  it("checks POS transaction ownership and records the authenticated refund actor", async () => {
    mocks.requireRetailerScope.mockResolvedValue({ companyId: 10, storeId: 20 });
    mocks.refundRetailerPosSale.mockResolvedValue({ transactionId: 8, refundedMinor: 2400, persisted: true });

    await retailerRouter.createCaller(authCtx).refundPosSale({
      transactionId: 8,
      reason: "Customer return",
      lines: [{ productHandle: "maggi-70g", quantity: 2 }],
    });

    expect(mocks.assertRetailerPosTransactionAccess).toHaveBeenCalledWith(20, 8);
    expect(mocks.refundRetailerPosSale).toHaveBeenCalledWith({
      transactionId: 8,
      reason: "Customer return",
      lines: [{ productHandle: "maggi-70g", quantity: 2 }],
      actorUserId: 7,
    });
  });
});
