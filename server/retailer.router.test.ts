import { describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({
  createRetailerOffer: vi.fn(),
  createRetailerPosSale: vi.fn(),
  listRetailerInventoryBalances: vi.fn(),
  listRetailerOffers: vi.fn(),
  refundRetailerPosSale: vi.fn(),
}));

vi.mock("./db", () => ({
  createRetailerOffer: mocks.createRetailerOffer,
  createRetailerPosSale: mocks.createRetailerPosSale,
  listRetailerInventoryBalances: mocks.listRetailerInventoryBalances,
  listRetailerOffers: mocks.listRetailerOffers,
  refundRetailerPosSale: mocks.refundRetailerPosSale,
}));

import { retailerRouter } from "./routers/retailer";

const ctx = { user: null } as TrpcContext;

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
    });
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

  it("returns saved retailer drafts for the review queue", async () => {
    mocks.listRetailerOffers.mockResolvedValue([{ id: 1, title: "Weekend essentials", offerType: "fixed", discountValue: 10, status: "draft" }]);

    const result = await retailerRouter.createCaller(ctx).offers({ companyId: 1 });

    expect(result[0]).toMatchObject({ title: "Weekend essentials", status: "draft" });
  });
});
