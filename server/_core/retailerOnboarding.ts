import { and, eq, isNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { auditLogs, companies, platformProfiles, stores, users } from "../../drizzle/schema";
import { getDb } from "../db";

export async function listRetailerOnboardingCandidates() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Retailer onboarding is unavailable until the database is connected." });

  const [pendingCompanies, unassignedUsers] = await Promise.all([
    db.select({
      companyId: companies.id,
      companyName: companies.name,
      city: companies.city,
      companyStatus: companies.status,
      storeId: stores.id,
      storeName: stores.name,
      storeStatus: stores.status,
    })
      .from(companies)
      .innerJoin(stores, eq(stores.companyId, companies.id))
      .where(and(eq(companies.companyType, "retailer"), eq(companies.status, "pending"))),
    db.select({ userId: users.id, name: users.name, email: users.email, createdAt: users.createdAt })
      .from(users)
      .leftJoin(platformProfiles, eq(platformProfiles.userId, users.id))
      .where(isNull(platformProfiles.id))
      .orderBy(users.createdAt)
      .limit(100),
  ]);

  return { pendingCompanies, unassignedUsers };
}

export async function provisionRetailerMembership(input: {
  actorUserId: number;
  userId: number;
  companyId: number;
  storeId: number;
}) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Retailer onboarding is unavailable until the database is connected." });

  const [userRows, companyRows, storeRows, profileRows] = await Promise.all([
    db.select({ id: users.id }).from(users).where(eq(users.id, input.userId)).limit(1),
    db.select().from(companies).where(and(eq(companies.id, input.companyId), eq(companies.companyType, "retailer"), eq(companies.status, "pending"))).limit(1),
    db.select().from(stores).where(and(eq(stores.id, input.storeId), eq(stores.companyId, input.companyId), eq(stores.status, "active"))).limit(1),
    db.select({ id: platformProfiles.id }).from(platformProfiles).where(eq(platformProfiles.userId, input.userId)).limit(1),
  ]);

  if (!userRows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "The selected Lokli account was not found." });
  if (!companyRows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "A pending retailer company was not found." });
  if (!storeRows[0]) throw new TRPCError({ code: "BAD_REQUEST", message: "The selected active store does not belong to this retailer company." });
  if (profileRows[0]) throw new TRPCError({ code: "CONFLICT", message: "This account already has a Lokli platform profile. Review its existing access before changing it." });

  await db.transaction(async tx => {
    await tx.insert(platformProfiles).values({
      userId: input.userId,
      platformRole: "retailer",
      companyId: input.companyId,
      storeId: input.storeId,
    });
    await tx.update(companies).set({ status: "active" }).where(and(eq(companies.id, input.companyId), eq(companies.status, "pending")));
    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      actorRole: "admin",
      actionType: "retailer.membership.provisioned",
      entityType: "platformProfile",
      entityId: String(input.userId),
      afterState: JSON.stringify({ userId: input.userId, companyId: input.companyId, storeId: input.storeId, platformRole: "retailer" }),
      metadata: JSON.stringify({ companyName: companyRows[0].name, storeName: storeRows[0].name }),
    });
  });

  return { provisioned: true as const, userId: input.userId, companyId: input.companyId, storeId: input.storeId };
}
