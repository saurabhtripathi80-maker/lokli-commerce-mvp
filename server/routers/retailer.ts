import { z } from "zod";
import { createRetailerOffer, createRetailerPosSale, listRetailerOffers } from "../db";
import { publicProcedure, router } from "../_core/trpc";

const promotionInput = z.object({
  companyId: z.number().int().positive().default(1),
  title: z.string().trim().min(2).max(255),
  promotionType: z.enum(["offer", "discount", "credit", "festival"]),
  discountValue: z.number().int().positive().max(100000),
  productHandle: z.string().trim().max(128).optional(),
});

export const retailerRouter = router({
  offers: publicProcedure.input(z.object({ companyId: z.number().int().positive().default(1) }).optional()).query(({ input }) => listRetailerOffers(input?.companyId ?? 1)),
  createPromotion: publicProcedure.input(promotionInput).mutation(({ input }) => createRetailerOffer({
    companyId: input.companyId,
    title: input.title,
    offerType: input.promotionType === "offer" ? "fixed" : input.promotionType === "discount" ? "percentage" : input.promotionType === "credit" ? "store_credit" : "festival",
    discountValue: input.discountValue,
    productHandle: input.productHandle,
  })),
  completePosSale: publicProcedure.input(z.object({
    storeId: z.number().int().positive().default(1),
    cashierUserId: z.number().int().positive().default(1),
    customerId: z.number().int().positive().optional(),
    paymentMethod: z.enum(["cash", "upi", "card", "credit", "split"]),
    lines: z.array(z.object({ productHandle: z.string().min(1).max(128), quantity: z.number().int().positive(), unitPriceMinor: z.number().int().nonnegative() })).min(1),
    discountMinor: z.number().int().nonnegative().default(0),
    taxMinor: z.number().int().nonnegative().optional(),
  })).mutation(({ input }) => createRetailerPosSale(input)),
});
