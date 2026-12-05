import { and, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  companies,
  platformProfiles,
  posSessions,
  posTransactions,
  purchaseOrders,
  retailCustomers,
  stores,
} from "../../drizzle/schema";
import { getDb } from "../db";

export type RetailerScope = {
  companyId: number;
  storeId: number;
};

export async function requireRetailerScope(userId: number): Promise<RetailerScope> {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Retailer access is unavailable until a live store membership is configured.",
    });
  }

  const rows = await db
    .select({
      companyId: companies.id,
      storeId: stores.id,
    })
    .from(platformProfiles)
    .innerJoin(companies, eq(platformProfiles.companyId, companies.id))
    .innerJoin(stores, eq(platformProfiles.storeId, stores.id))
    .where(
      and(
        eq(platformProfiles.userId, userId),
        eq(platformProfiles.platformRole, "retailer"),
        eq(companies.companyType, "retailer"),
        eq(companies.status, "active"),
        eq(stores.status, "active"),
        eq(stores.companyId, companies.id),
      ),
    )
    .limit(1);

  const scope = rows[0];
  if (!scope) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Your account is not linked to an active Lokli retailer store.",
    });
  }

  return scope;
}

export async function assertRetailerPurchaseOrderAccess(
  retailerCompanyId: number,
  purchaseOrderId: number,
) {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Live retailer data is unavailable." });
  }

  const rows = await db
    .select({ id: purchaseOrders.id })
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.id, purchaseOrderId),
        eq(purchaseOrders.retailerCompanyId, retailerCompanyId),
      ),
    )
    .limit(1);

  if (!rows[0]) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Purchase order not found for this retailer." });
  }
}

export async function assertRetailerPosTransactionAccess(
  storeId: number,
  transactionId: number,
) {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Live retailer data is unavailable." });
  }

  const rows = await db
    .select({ id: posTransactions.id })
    .from(posTransactions)
    .innerJoin(posSessions, eq(posTransactions.sessionId, posSessions.id))
    .where(
      and(
        eq(posTransactions.id, transactionId),
        eq(posSessions.storeId, storeId),
      ),
    )
    .limit(1);

  if (!rows[0]) {
    throw new TRPCError({ code: "NOT_FOUND", message: "POS transaction not found for this store." });
  }
}

export async function assertActiveSupplierCompany(supplierCompanyId: number) {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Live supplier data is unavailable." });
  }

  const rows = await db
    .select({ id: companies.id })
    .from(companies)
    .where(
      and(
        eq(companies.id, supplierCompanyId),
        eq(companies.status, "active"),
        inArray(companies.companyType, ["manufacturer", "distributor"]),
      ),
    )
    .limit(1);

  if (!rows[0]) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Active supplier not found." });
  }
}

export async function requireCustomerRecord(userId: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Customer account data is unavailable." });

  const rows = await db
    .select({
      customerId: retailCustomers.id,
      storeId: retailCustomers.storeId,
    })
    .from(platformProfiles)
    .innerJoin(retailCustomers, eq(retailCustomers.customerUserId, platformProfiles.userId))
    .where(and(
      eq(platformProfiles.userId, userId),
      eq(platformProfiles.platformRole, "customer"),
    ))
    .limit(1);

  if (!rows[0]) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Your customer account has not yet been linked to a verified store customer record.",
    });
  }
  return rows[0];
}

export async function assertRetailCustomerAccess(storeId: number, customerId: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Retailer customer data is unavailable." });

  const rows = await db.select({ id: retailCustomers.id })
    .from(retailCustomers)
    .where(and(eq(retailCustomers.id, customerId), eq(retailCustomers.storeId, storeId)))
    .limit(1);

  if (!rows[0]) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Customer record not found for this store." });
  }
}
