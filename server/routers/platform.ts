import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { analyticsExports, platformAlertCounts } from "../../drizzle/schema";
import { getDb } from "../db";
import { makeRequest, type GeocodingResult } from "../_core/map";
import { adminProcedure, protectedProcedure, router } from "../_core/trpc";

const alertKeys = ["orders", "purchase-orders", "production", "distribution"] as const;

export const platformRouter = router({
  addressSearch: protectedProcedure.input(z.object({ query: z.string().trim().min(3).max(160) })).query(async ({ input }) => {
    const response = await makeRequest<GeocodingResult>("/geocode/json", { address: input.query, region: "in", language: "en" });
    return response.results.slice(0, 5).map(result => ({ placeId: result.place_id, label: result.formatted_address, lat: result.geometry.location.lat, lng: result.geometry.location.lng }));
  }),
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
  recentAnalyticsExports: adminProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    return db.select({ id: analyticsExports.id, periodStart: analyticsExports.periodStart, periodEnd: analyticsExports.periodEnd, format: analyticsExports.format, rowCount: analyticsExports.rowCount, createdAt: analyticsExports.createdAt }).from(analyticsExports).where(eq(analyticsExports.userId, ctx.user.id)).orderBy(desc(analyticsExports.createdAt)).limit(20);
  }),
});
