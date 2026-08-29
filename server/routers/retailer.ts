import { z } from "zod";
import { clearRetailerAssortment, createRetailerOffer, createRetailerPosSale, createRetailerPurchaseOrder, getRetailerDashboardSnapshot, getRetailerMembershipRole, getRetailerPurchaseRecommendations, listPublishedManufacturerCatalog, listRetailerAssortment, listRetailerInventoryBalances, listRetailerOffers, listRetailerPosTransactions, listRetailerPurchaseOrders, receiveRetailerPurchaseOrder, refundRetailerPosSale, saveRetailerAssortment, updateRetailerPurchaseOrderConfirmation, updateRetailerPurchaseOrderStatus } from "../db";
import { awardLoyaltyEvent } from "../loyalty";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";

const promotionInput = z.object({
  companyId: z.number().int().positive().default(1),
  title: z.string().trim().min(2).max(255),
  promotionType: z.enum(["offer", "discount", "credit", "festival", "coupon"]),
  discountValue: z.number().int().positive().max(100000),
  productHandle: z.string().trim().max(128).optional(),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().optional(),
});

export const retailerRouter = router({
  myRole: protectedProcedure.input(z.object({ organizationId: z.number().int().positive().default(1) }).optional()).query(({ ctx, input }) => getRetailerMembershipRole(ctx.user.id, input?.organizationId ?? 1)),
  manufacturerCatalog: publicProcedure.query(() => listPublishedManufacturerCatalog()),
  assortment: publicProcedure.input(z.object({ retailerCompanyId: z.number().int().positive().default(1) }).optional()).query(({ input }) => listRetailerAssortment(input?.retailerCompanyId ?? 1)),
  saveAssortment: protectedProcedure.input(z.object({ retailerCompanyId: z.number().int().positive().default(1), skuIds: z.array(z.number().int().positive()).default([]), productHandles: z.array(z.string().trim().min(1).max(128)).min(1) })).mutation(({ input }) => saveRetailerAssortment(input)),
  clearAssortment: protectedProcedure.input(z.object({ retailerCompanyId: z.number().int().positive().default(1) }).optional()).mutation(({ input }) => clearRetailerAssortment(input?.retailerCompanyId ?? 1)),
  dashboardSnapshot: publicProcedure.input(z.object({ storeId: z.number().int().positive().default(1), startDate: z.coerce.date().optional(), endDate: z.coerce.date().optional(), compareStoreId: z.number().int().positive().optional() }).optional()).query(({ input }) => getRetailerDashboardSnapshot(input ?? {})),
  inventoryBalances: publicProcedure.input(z.object({ storeId: z.number().int().positive().default(1) }).optional()).query(({ input }) => listRetailerInventoryBalances(input?.storeId ?? 1)),
  purchaseRecommendations: protectedProcedure.input(z.object({ storeId: z.number().int().positive().default(1), retailerCompanyId: z.number().int().positive().default(1), days: z.number().int().min(1).max(90).default(7) }).optional()).query(({ input }) => getRetailerPurchaseRecommendations(input ?? {})),
  purchaseOrders: protectedProcedure.input(z.object({ retailerCompanyId: z.number().int().positive().default(1) }).optional()).query(({ input }) => listRetailerPurchaseOrders(input?.retailerCompanyId ?? 1)),
  generatePurchaseOrder: protectedProcedure.input(z.object({ retailerCompanyId: z.number().int().positive().default(1), supplierCompanyId: z.number().int().positive().default(1), expectedAt: z.coerce.date(), lines: z.array(z.object({ productHandle: z.string().trim().min(1).max(128), quantity: z.number().int().positive(), unitPriceMinor: z.number().int().nonnegative() })).min(1) })).mutation(({ input }) => createRetailerPurchaseOrder(input)),
  confirmPurchaseOrder: protectedProcedure.input(z.object({ purchaseOrderId: z.number().int().positive(), status: z.enum(["confirmed", "rejected"]), note: z.string().trim().max(255).optional() })).mutation(({ ctx, input }) => updateRetailerPurchaseOrderConfirmation({ ...input, userId: ctx.user.id })),
  updatePurchaseOrderStatus: protectedProcedure.input(z.object({ purchaseOrderId: z.number().int().positive(), status: z.enum(["submitted", "preparing", "dispatched", "delivered"]), note: z.string().trim().max(255).optional() })).mutation(({ ctx, input }) => updateRetailerPurchaseOrderStatus({ ...input, userId: ctx.user.id })),
  receiveStock: protectedProcedure.input(z.object({ purchaseOrderId: z.number().int().positive(), storeId: z.number().int().positive().default(1), note: z.string().trim().max(255).optional(), lines: z.array(z.object({ lineId: z.number().int().positive(), receivedQuantity: z.number().int().nonnegative(), shortageQuantity: z.number().int().nonnegative(), damagedQuantity: z.number().int().nonnegative() })).min(1) })).mutation(({ ctx, input }) => receiveRetailerPurchaseOrder({ ...input, userId: ctx.user.id })),
  posTransactions: publicProcedure.input(z.object({ storeId: z.number().int().positive().default(1) }).optional()).query(({ input }) => listRetailerPosTransactions(input?.storeId ?? 1)),
  offers: publicProcedure.input(z.object({ companyId: z.number().int().positive().default(1) }).optional()).query(({ input }) => listRetailerOffers(input?.companyId ?? 1)),
  createPromotion: publicProcedure.input(promotionInput).mutation(({ input }) => createRetailerOffer({
    companyId: input.companyId,
    title: input.title,
    offerType: input.promotionType === "offer" ? "fixed" : input.promotionType === "discount" ? "percentage" : input.promotionType === "credit" ? "store_credit" : input.promotionType === "coupon" ? "coupon" : "festival",
    discountValue: input.discountValue,
    productHandle: input.productHandle,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
  })),
  completePosSale: publicProcedure.input(z.object({
    storeId: z.number().int().positive().default(1),
    cashierUserId: z.number().int().positive().default(1),
    customerId: z.number().int().positive().optional(),
    paymentMethod: z.enum(["cash", "upi", "card", "credit", "split"]),
    lines: z.array(z.object({ productHandle: z.string().min(1).max(128), displayName: z.string().trim().max(255).optional(), description: z.string().trim().max(255).optional(), quantity: z.number().int().positive(), unitPriceMinor: z.number().int().nonnegative(), availableQuantityBeforeSale: z.number().int().nonnegative().optional() })).min(1),
    discountMinor: z.number().int().nonnegative().default(0),
    taxMinor: z.number().int().nonnegative().optional(),
  })).mutation(async ({ input }) => { const result = await createRetailerPosSale(input); if (result.persisted && input.customerId) await awardLoyaltyEvent({ issuerType: "retailer", issuerId: input.storeId, beneficiaryType: "customer", beneficiaryId: input.customerId, eventType: "order_completed", sourceReference: `pos-order-${result.transactionId}`, orderValueMinor: result.receipt?.totalMinor }); return result; }),
  refundPosSale: publicProcedure.input(z.object({ transactionId: z.number().int().positive(), reason: z.string().trim().min(3).max(255), lines: z.array(z.object({ productHandle: z.string().min(1).max(128), quantity: z.number().int().positive() })).min(1) })).mutation(({ input }) => refundRetailerPosSale(input)),
});
