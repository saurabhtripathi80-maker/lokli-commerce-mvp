import { z } from "zod";
import {
  clearRetailerAssortment,
  createRetailerOffer,
  createRetailerPosSale,
  createRetailerPurchaseOrder,
  getRetailerDashboardSnapshot,
  getRetailerMembershipRole,
  getRetailerPurchaseRecommendations,
  listPublishedManufacturerCatalog,
  listRetailerAssortment,
  listRetailerInventoryBalances,
  listRetailerStoreOffers,
  saveRetailerStoreOffer,
  listRetailerOffers,
  listRetailerPosTransactions,
  listRetailerPurchaseOrders,
  receiveRetailerPurchaseOrder,
  refundRetailerPosSale,
  saveRetailerAssortment,
  updateRetailerPurchaseOrderConfirmation,
  updateRetailerPurchaseOrderStatus,
} from "../db";
import {
  assertActiveSupplierCompany,
  assertRetailerPosTransactionAccess,
  assertRetailerPurchaseOrderAccess,
  requireRetailerScope,
} from "../_core/retailerAccess";
import { protectedProcedure, publicProcedure, router, supabaseProtectedProcedure } from "../_core/trpc";
import { listSupabaseRetailerScopes } from "../_core/supabaseRetailerAccess";
import { listSupabaseRetailerOnboardingScopes } from "../_core/supabaseRetailerOnboarding";

const promotionInput = z.object({
  title: z.string().trim().min(2).max(255),
  promotionType: z.enum(["offer", "discount", "credit", "festival", "coupon"]),
  discountValue: z.number().int().positive().max(100000),
  productHandle: z.string().trim().max(128).optional(),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().optional(),
});

const dateRangeInput = z.object({
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
}).optional();

export const retailerRouter = router({
  // Supabase-first read-only store directory for the authenticated retailer account.
  // The caller must choose a store explicitly before any store-scoped mutation.
  mySupabaseStores: supabaseProtectedProcedure.query(({ ctx }) =>
    listSupabaseRetailerScopes(ctx.supabase),
  ),

  // Owner/admin-only directory for pending retailer and draft store setup.
  // Operational inventory, POS, order and finance permissions remain unchanged.
  mySupabaseOnboardingStores: supabaseProtectedProcedure.query(({ ctx }) =>
    listSupabaseRetailerOnboardingScopes(ctx.supabase),
  ),

  myRole: protectedProcedure
    .input(z.object({ organizationId: z.number().int().positive().default(1) }).optional())
    .query(({ ctx, input }) => getRetailerMembershipRole(ctx.user.id, input?.organizationId ?? 1)),

  // Published supplier catalogue is intentionally public and read-only.
  manufacturerCatalog: publicProcedure.query(() => listPublishedManufacturerCatalog()),

  assortment: protectedProcedure.query(async ({ ctx }) => {
    const scope = await requireRetailerScope(ctx.user.id);
    return listRetailerAssortment(scope.companyId);
  }),

  saveAssortment: protectedProcedure
    .input(z.object({
      skuIds: z.array(z.number().int().positive()).default([]),
      productHandles: z.array(z.string().trim().min(1).max(128)).min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      const scope = await requireRetailerScope(ctx.user.id);
      return saveRetailerAssortment({ ...input, retailerCompanyId: scope.companyId });
    }),

  clearAssortment: protectedProcedure.mutation(async ({ ctx }) => {
    const scope = await requireRetailerScope(ctx.user.id);
    return clearRetailerAssortment(scope.companyId);
  }),

  storeCatalogueOffers: protectedProcedure.query(async ({ ctx }) => {
    const scope = await requireRetailerScope(ctx.user.id);
    return listRetailerStoreOffers(scope.storeId);
  }),

  saveStoreCatalogueOffer: protectedProcedure
    .input(z.object({
      skuId: z.number().int().positive(),
      sellingPriceMinor: z.number().int().nonnegative().max(100000000),
      status: z.enum(["draft", "published", "paused"]),
    }))
    .mutation(async ({ ctx, input }) => {
      const scope = await requireRetailerScope(ctx.user.id);
      return saveRetailerStoreOffer({
        ...input,
        storeId: scope.storeId,
        retailerCompanyId: scope.companyId,
        actorUserId: ctx.user.id,
      });
    }),

  dashboardSnapshot: protectedProcedure
    .input(dateRangeInput)
    .query(async ({ ctx, input }) => {
      const scope = await requireRetailerScope(ctx.user.id);
      return getRetailerDashboardSnapshot({ ...input, storeId: scope.storeId });
    }),

  inventoryBalances: protectedProcedure.query(async ({ ctx }) => {
    const scope = await requireRetailerScope(ctx.user.id);
    return listRetailerInventoryBalances(scope.storeId);
  }),

  purchaseRecommendations: protectedProcedure
    .input(z.object({ days: z.number().int().min(1).max(90).default(7) }).optional())
    .query(async ({ ctx, input }) => {
      const scope = await requireRetailerScope(ctx.user.id);
      return getRetailerPurchaseRecommendations({
        storeId: scope.storeId,
        retailerCompanyId: scope.companyId,
        days: input?.days ?? 7,
      });
    }),

  purchaseOrders: protectedProcedure.query(async ({ ctx }) => {
    const scope = await requireRetailerScope(ctx.user.id);
    return listRetailerPurchaseOrders(scope.companyId);
  }),

  generatePurchaseOrder: protectedProcedure
    .input(z.object({
      supplierCompanyId: z.number().int().positive(),
      expectedAt: z.coerce.date(),
      lines: z.array(z.object({
        productHandle: z.string().trim().min(1).max(128),
        quantity: z.number().int().positive(),
        unitPriceMinor: z.number().int().nonnegative(),
      })).min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      const scope = await requireRetailerScope(ctx.user.id);
      await assertActiveSupplierCompany(input.supplierCompanyId);
      return createRetailerPurchaseOrder({
        ...input,
        retailerCompanyId: scope.companyId,
      });
    }),

  confirmPurchaseOrder: protectedProcedure
    .input(z.object({
      purchaseOrderId: z.number().int().positive(),
      status: z.enum(["confirmed", "rejected"]),
      note: z.string().trim().max(255).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const scope = await requireRetailerScope(ctx.user.id);
      await assertRetailerPurchaseOrderAccess(scope.companyId, input.purchaseOrderId);
      return updateRetailerPurchaseOrderConfirmation({ ...input, userId: ctx.user.id });
    }),

  updatePurchaseOrderStatus: protectedProcedure
    .input(z.object({
      purchaseOrderId: z.number().int().positive(),
      status: z.enum(["submitted", "preparing", "dispatched", "delivered"]),
      note: z.string().trim().max(255).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const scope = await requireRetailerScope(ctx.user.id);
      await assertRetailerPurchaseOrderAccess(scope.companyId, input.purchaseOrderId);
      return updateRetailerPurchaseOrderStatus({ ...input, userId: ctx.user.id });
    }),

  receiveStock: protectedProcedure
    .input(z.object({
      purchaseOrderId: z.number().int().positive(),
      note: z.string().trim().max(255).optional(),
      lines: z.array(z.object({
        lineId: z.number().int().positive(),
        receivedQuantity: z.number().int().nonnegative(),
        shortageQuantity: z.number().int().nonnegative(),
        damagedQuantity: z.number().int().nonnegative(),
      })).min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      const scope = await requireRetailerScope(ctx.user.id);
      await assertRetailerPurchaseOrderAccess(scope.companyId, input.purchaseOrderId);
      return receiveRetailerPurchaseOrder({
        ...input,
        storeId: scope.storeId,
        userId: ctx.user.id,
      });
    }),

  posTransactions: protectedProcedure.query(async ({ ctx }) => {
    const scope = await requireRetailerScope(ctx.user.id);
    return listRetailerPosTransactions(scope.storeId);
  }),

  offers: protectedProcedure.query(async ({ ctx }) => {
    const scope = await requireRetailerScope(ctx.user.id);
    return listRetailerOffers(scope.companyId);
  }),

  createPromotion: protectedProcedure
    .input(promotionInput)
    .mutation(async ({ ctx, input }) => {
      const scope = await requireRetailerScope(ctx.user.id);
      return createRetailerOffer({
        companyId: scope.companyId,
        title: input.title,
        offerType: input.promotionType === "offer"
          ? "fixed"
          : input.promotionType === "discount"
            ? "percentage"
            : input.promotionType === "credit"
              ? "store_credit"
              : input.promotionType === "coupon"
                ? "coupon"
                : "festival",
        discountValue: input.discountValue,
        productHandle: input.productHandle,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
      });
    }),

  completePosSale: protectedProcedure
    .input(z.object({
      customerId: z.number().int().positive().optional(),
      paymentMethod: z.enum(["cash", "upi", "card", "credit", "split"]),
      lines: z.array(z.object({
        productHandle: z.string().min(1).max(128),
        displayName: z.string().trim().max(255).optional(),
        description: z.string().trim().max(255).optional(),
        quantity: z.number().int().positive(),
        unitPriceMinor: z.number().int().nonnegative(),
        availableQuantityBeforeSale: z.number().int().nonnegative().optional(),
      })).min(1),
      discountMinor: z.number().int().nonnegative().default(0),
      taxMinor: z.number().int().nonnegative().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const scope = await requireRetailerScope(ctx.user.id);
      // Cashier identity and store are derived from the authenticated account,
      // never accepted from the browser.
      return createRetailerPosSale({
        ...input,
        storeId: scope.storeId,
        cashierUserId: ctx.user.id,
      });
    }),

  refundPosSale: protectedProcedure
    .input(z.object({
      transactionId: z.number().int().positive(),
      reason: z.string().trim().min(3).max(255),
      lines: z.array(z.object({
        productHandle: z.string().min(1).max(128),
        quantity: z.number().int().positive(),
      })).min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      const scope = await requireRetailerScope(ctx.user.id);
      await assertRetailerPosTransactionAccess(scope.storeId, input.transactionId);
      return refundRetailerPosSale({ ...input, actorUserId: ctx.user.id });
    }),
});
