import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { analyticsExports, creditFacilityRequests, loyaltyBalances, loyaltyPrograms, loyaltyRedemptions, loyaltyTransactions, platformAlertCounts, platformNotifications, retailCustomers, retailOffers } from "../../drizzle/schema";
import { getAdminControlTowerSnapshot, getDb, listAdminCatalog, listAdminLocalBrands, listAdminSuppliers, listAdminOrderOperations, listAiSignalOutcomes, listRecentAuditLogs, listPlatformNotifications, markAllPlatformNotificationsRead, markPlatformNotificationRead, recordAiSignalOutcome, recordAuditLog } from "../db";
import { getCustomerLoyalty, redeemCustomerPoints } from "../loyalty";
import { makeRequest, type GeocodingResult } from "../_core/map";
import { adminProcedure, companyAdminProcedure, protectedProcedure, router, supabaseProtectedProcedure } from "../_core/trpc";
import { assertRetailCustomerAccess, requireCustomerRecord, requireRetailerScope } from "../_core/retailerAccess";
import { listCustomerAccountLinkCandidates, listRetailerOnboardingCandidates, provisionCustomerMembership, provisionRetailerMembership } from "../_core/retailerOnboarding";

const alertKeys = ["orders", "purchase-orders", "production", "distribution"] as const;

export const platformRouter = router({
  adminOrderOperations: adminProcedure.query(() => listAdminOrderOperations()),
  adminModuleHealth: companyAdminProcedure.query(async ({ ctx }) => {
    if (ctx.companyAdminGrant?.staffRole !== "super_admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Only the Company Super Admin can view platform health." });
    }
    return { databaseConfigured: Boolean(await getDb()), checkedAt: new Date() };
  }),
  adminControlTower: adminProcedure.input(z.object({ periodStart: z.coerce.date().optional(), periodEnd: z.coerce.date().optional(), city: z.string().trim().max(128).optional(), storeId: z.number().int().positive().optional(), categoryId: z.number().int().positive().optional() }).optional()).query(({ input }) => getAdminControlTowerSnapshot(input ?? {})),
  adminCatalog: adminProcedure.input(z.object({ search: z.string().trim().max(128).optional(), categoryId: z.number().int().positive().optional(), lifecycle: z.enum(["draft", "active", "out_of_stock", "discontinued"]).optional() }).optional()).query(({ input }) => listAdminCatalog(input ?? {})),
  adminLocalBrands: adminProcedure.input(z.object({ search: z.string().trim().max(128).optional() }).optional()).query(({ input }) => listAdminLocalBrands(input ?? {})),
  adminSuppliers: adminProcedure.input(z.object({ search: z.string().trim().max(128).optional() }).optional()).query(({ input }) => listAdminSuppliers(input ?? {})),
  adminOffers: adminProcedure.query(async () => { const db = await getDb(); if (!db) return []; return db.select().from(retailOffers).orderBy(desc(retailOffers.createdAt)).limit(100); }),
  adminRetailerOnboarding: adminProcedure.query(() => listRetailerOnboardingCandidates()),
  provisionRetailerMembership: adminProcedure.input(z.object({
    userId: z.number().int().positive(),
    companyId: z.number().int().positive(),
    storeId: z.number().int().positive(),
  })).mutation(({ ctx, input }) => provisionRetailerMembership({ ...input, actorUserId: ctx.user.id })),
  adminCustomerAccountLinks: adminProcedure.query(() => listCustomerAccountLinkCandidates()),
  provisionCustomerMembership: adminProcedure.input(z.object({
    userId: z.number().int().positive(),
    customerId: z.number().int().positive(),
  })).mutation(({ ctx, input }) => provisionCustomerMembership({ ...input, actorUserId: ctx.user.id })),
  adminAuditLogs: adminProcedure.query(() => listRecentAuditLogs()),
  adminAiSignalOutcomes: adminProcedure.query(() => listAiSignalOutcomes()),
  recordAiSignalOutcome: adminProcedure.input(z.object({ signalType: z.string().trim().min(2).max(64), entityType: z.string().trim().min(2).max(64), entityId: z.union([z.string(), z.number()]), modelName: z.string().trim().min(2).max(128), modelVersion: z.string().trim().max(64).optional(), confidenceScore: z.number().int().min(0).max(100), freshnessAt: z.coerce.date(), recommendation: z.string().max(2000).optional(), outcome: z.string().max(64).optional(), outcomeValue: z.number().int().optional() })).mutation(({ input }) => recordAiSignalOutcome(input)),
  recordAuditEvent: adminProcedure.input(z.object({ actionType: z.string().trim().min(2).max(128), entityType: z.string().trim().min(2).max(64), entityId: z.union([z.string(), z.number()]), beforeState: z.unknown().optional(), afterState: z.unknown().optional(), metadata: z.unknown().optional() })).mutation(({ ctx, input }) => recordAuditLog({ ...input, actorUserId: ctx.user.id, actorRole: "admin" })),
  addressSearch: supabaseProtectedProcedure.input(z.object({ query: z.string().trim().min(3).max(160) })).query(async ({ input }) => {
    const response = await makeRequest<GeocodingResult>("/geocode/json", { address: input.query, region: "in", language: "en" });
    return response.results.slice(0, 5).map(result => ({ placeId: result.place_id, label: result.formatted_address, lat: result.geometry.location.lat, lng: result.geometry.location.lng }));
  }),
  notifications: protectedProcedure.query(async ({ ctx }) => listPlatformNotifications(ctx.user.id)),
  markNotificationRead: protectedProcedure.input(z.object({ notificationId: z.number().int().positive() })).mutation(async ({ ctx, input }) => markPlatformNotificationRead(ctx.user.id, input.notificationId)),
  markAllNotificationsRead: protectedProcedure.mutation(async ({ ctx }) => markAllPlatformNotificationsRead(ctx.user.id)),
  notificationCounts: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return Object.fromEntries(alertKeys.map(key => [key, 0])) as Record<(typeof alertKeys)[number], number>;
    const rows = await db.select({ alertKey: platformAlertCounts.alertKey, count: platformAlertCounts.count }).from(platformAlertCounts).where(and(eq(platformAlertCounts.userId, ctx.user.id), inArray(platformAlertCounts.alertKey, [...alertKeys])));
    return Object.fromEntries(alertKeys.map(key => [key, Number(rows.find(row => row.alertKey === key)?.count ?? 0)])) as Record<(typeof alertKeys)[number], number>;
  }),
  saveNotificationCounts: protectedProcedure.input(z.object({ counts: z.record(z.enum(alertKeys), z.number().int().min(0).max(999)) })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return { persisted: false } as const;
    for (const [alertKey, count] of Object.entries(input.counts)) {
      await db.insert(platformAlertCounts).values({ userId: ctx.user.id, alertKey, count }).onDuplicateKeyUpdate({ set: { count } });
    }
    return { persisted: true } as const;
  }),
  saveAnalyticsExport: adminProcedure.input(z.object({ periodStart: z.coerce.date(), periodEnd: z.coerce.date(), format: z.enum(["csv", "json"]), rowCount: z.number().int().min(0), payload: z.string().max(200000) })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return { persisted: false, id: 0 } as const;
    const [row] = await db.insert(analyticsExports).values({ userId: ctx.user.id, ...input }).$returningId();
    return { persisted: true, id: row.id } as const;
  }),
  loyaltySummary: adminProcedure.input(z.object({ beneficiaryType: z.enum(["retailer", "customer"]), beneficiaryId: z.number().int().positive() })).query(async ({ input }) => {
    const db = await getDb();
    if (!db) return { points: 0, creditEligible: false, creditThreshold: 1000, creditLimitMinor: 0, history: [] };
    const program = await db.select().from(loyaltyPrograms).where(and(eq(loyaltyPrograms.issuerType, input.beneficiaryType === "retailer" ? "manufacturer" : "retailer"), eq(loyaltyPrograms.active, 1))).limit(1);
    const currentProgram = program[0];
    if (!currentProgram) return { points: 0, creditEligible: false, creditThreshold: 1000, creditLimitMinor: 0, history: [] };
    const [balance, history] = await Promise.all([
      db.select().from(loyaltyBalances).where(and(eq(loyaltyBalances.programId, currentProgram.id), eq(loyaltyBalances.beneficiaryType, input.beneficiaryType), eq(loyaltyBalances.beneficiaryId, input.beneficiaryId))).limit(1),
      db.select().from(loyaltyTransactions).where(and(eq(loyaltyTransactions.programId, currentProgram.id), eq(loyaltyTransactions.beneficiaryType, input.beneficiaryType), eq(loyaltyTransactions.beneficiaryId, input.beneficiaryId))).orderBy(desc(loyaltyTransactions.createdAt)).limit(20),
    ]);
    return { points: balance[0]?.points ?? 0, creditEligible: Boolean(balance[0]?.creditEligible), creditThreshold: currentProgram.creditThreshold, creditLimitMinor: currentProgram.creditLimitMinor, history };
  }),
  requestCreditFacility: adminProcedure.input(z.object({ issuerType: z.enum(["manufacturer", "retailer"]), issuerId: z.number().int().positive(), beneficiaryType: z.enum(["retailer", "customer"]), beneficiaryId: z.number().int().positive(), pointsAtRequest: z.number().int().min(0), requestedLimitMinor: z.number().int().min(0) })).mutation(async ({ input }) => { const db = await getDb(); if (!db) return { persisted: false, id: 0 } as const; const [row] = await db.insert(creditFacilityRequests).values({ ...input, status: "pending" }).$returningId(); return { persisted: true, id: row.id } as const; }),
  creditFacilityRequests: adminProcedure.query(async () => { const db = await getDb(); if (!db) return []; return db.select().from(creditFacilityRequests).orderBy(desc(creditFacilityRequests.createdAt)).limit(50); }),
  reviewCreditFacility: adminProcedure.input(z.object({ requestId: z.number().int().positive(), status: z.enum(["approved", "rejected"]), reviewNote: z.string().trim().max(255).optional() })).mutation(async ({ ctx, input }) => { const db = await getDb(); if (!db) return { persisted: false } as const; const rows = await db.select().from(creditFacilityRequests).where(eq(creditFacilityRequests.id, input.requestId)).limit(1); const request = rows[0]; if (!request) throw new Error("Credit request not found."); await db.update(creditFacilityRequests).set({ status: input.status, reviewedBy: ctx.user.id, reviewNote: input.reviewNote, reviewedAt: new Date() }).where(eq(creditFacilityRequests.id, input.requestId)); if (request.beneficiaryType === "customer") { const customerRows = await db.select({ customerUserId: retailCustomers.customerUserId }).from(retailCustomers).where(eq(retailCustomers.id, request.beneficiaryId)).limit(1); const customerUserId = customerRows[0]?.customerUserId; if (customerUserId) await db.insert(platformNotifications).values({ userId: customerUserId, notificationType: "credit-facility", title: input.status === "approved" ? "Credit facility approved" : "Credit facility request needs review", body: input.reviewNote ?? "Your loyalty-based credit facility request has been reviewed.", targetHref: "/customer/benefits", targetLabel: "Open credit benefits", isRead: 0 }); } return { persisted: true, status: input.status } as const; }),
  customerRewardNotifications: protectedProcedure.query(async ({ ctx }) => { const db = await getDb(); if (!db) return []; return db.select().from(platformNotifications).where(eq(platformNotifications.userId, ctx.user.id)).orderBy(desc(platformNotifications.createdAt)).limit(30); }),
  updateRedemptionFulfillment: adminProcedure.input(z.object({ redemptionId: z.number().int().positive(), status: z.enum(["requested", "fulfilled", "cancelled"]) })).mutation(async ({ ctx, input }) => { const db = await getDb(); if (!db) return { persisted: false } as const; const rows = await db.select().from(loyaltyRedemptions).where(eq(loyaltyRedemptions.id, input.redemptionId)).limit(1); const redemption = rows[0]; if (!redemption) throw new Error("Redemption not found."); await db.update(loyaltyRedemptions).set({ status: input.status }).where(eq(loyaltyRedemptions.id, redemption.id)); if (redemption.beneficiaryType === "customer") { const customerRows = await db.select({ customerUserId: retailCustomers.customerUserId }).from(retailCustomers).where(eq(retailCustomers.id, redemption.beneficiaryId)).limit(1); const customerUserId = customerRows[0]?.customerUserId; if (customerUserId) await db.insert(platformNotifications).values({ userId: customerUserId, notificationType: "reward-status", title: `Reward ${input.status}`, body: `Your loyalty redemption #${input.redemptionId} is now ${input.status}.`, targetHref: "/customer/benefits", targetLabel: "Open rewards", isRead: 0 }); } return { persisted: true, status: input.status, updatedBy: ctx.user.id } as const; }),
  configurePartnerRule: protectedProcedure.input(z.object({ beneficiaryId: z.number().int().positive(), pointsPerOrder: z.number().int().min(0).max(100000), pointsPerRepayment: z.number().int().min(0).max(100000), creditThreshold: z.number().int().min(1).max(1000000), creditLimitMinor: z.number().int().min(0).max(100000000) })).mutation(async ({ ctx, input }) => { const scope = await requireRetailerScope(ctx.user.id); await assertRetailCustomerAccess(scope.storeId, input.beneficiaryId); const db = await getDb(); if (!db) throw new Error("Loyalty rules are unavailable until the database is connected."); const { loyaltyPartnerRules } = await import("../../drizzle/schema"); await db.insert(loyaltyPartnerRules).values({ issuerType: "retailer", issuerId: scope.storeId, beneficiaryType: "customer", beneficiaryId: input.beneficiaryId, pointsPerOrder: input.pointsPerOrder, pointsPerRepayment: input.pointsPerRepayment, creditThreshold: input.creditThreshold, creditLimitMinor: input.creditLimitMinor, active: 1 }).onDuplicateKeyUpdate({ set: { pointsPerOrder: input.pointsPerOrder, pointsPerRepayment: input.pointsPerRepayment, creditThreshold: input.creditThreshold, creditLimitMinor: input.creditLimitMinor, active: 1 } }); return { persisted: true } as const; }),
  customerLoyalty: protectedProcedure.query(async ({ ctx }) => {
    const customer = await requireCustomerRecord(ctx.user.id);
    return getCustomerLoyalty(customer.customerId, customer.storeId);
  }),
  redeemLoyalty: protectedProcedure.input(z.object({ itemId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const customer = await requireCustomerRecord(ctx.user.id);
    return redeemCustomerPoints(customer.customerId, input.itemId, customer.storeId);
  }),
  recentAnalyticsExports: adminProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    return db.select({ id: analyticsExports.id, periodStart: analyticsExports.periodStart, periodEnd: analyticsExports.periodEnd, format: analyticsExports.format, rowCount: analyticsExports.rowCount, createdAt: analyticsExports.createdAt }).from(analyticsExports).where(eq(analyticsExports.userId, ctx.user.id)).orderBy(desc(analyticsExports.createdAt)).limit(20);
  }),
});
