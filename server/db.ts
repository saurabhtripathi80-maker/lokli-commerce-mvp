import { desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { commerceOrders, deliveryEvents, demandEvents, InsertUser, inventorySignals, paymentEvents, users } from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export type DemandEventInput = {
  productHandle: string;
  eventType: "catalog_view" | "cart_add" | "checkout_handoff";
  quantity?: number;
  source?: "customer" | "retailer" | "manufacturer";
};

export async function recordDemandEvent(input: DemandEventInput) {
  const db = await getDb();
  if (!db) return;

  await db.insert(demandEvents).values({
    productHandle: input.productHandle,
    eventType: input.eventType,
    quantity: input.quantity ?? 1,
    source: input.source ?? "customer",
  });
}

export async function getDemandMetrics() {
  const db = await getDb();
  if (!db) return [];

  return db
    .select({
      productHandle: demandEvents.productHandle,
      actions: sql<number>`coalesce(sum(${demandEvents.quantity}), 0)`,
      latestEventAt: sql<Date | null>`max(${demandEvents.createdAt})`,
    })
    .from(demandEvents)
    .groupBy(demandEvents.productHandle);
}

export async function listRecentDemandEvents() {
  const db = await getDb();
  if (!db) return [];

  return db
    .select({
      id: demandEvents.id,
      productHandle: demandEvents.productHandle,
      eventType: demandEvents.eventType,
      quantity: demandEvents.quantity,
      source: demandEvents.source,
      createdAt: demandEvents.createdAt,
    })
    .from(demandEvents)
    .orderBy(desc(demandEvents.createdAt))
    .limit(8);
}

export async function getInventorySignals(ownerRole: "manufacturer" | "retailer") {
  const db = await getDb();
  if (!db) return [];

  return db
    .select({
      productHandle: inventorySignals.productHandle,
      availableQuantity: inventorySignals.availableQuantity,
      incomingQuantity: inventorySignals.incomingQuantity,
      reorderPoint: inventorySignals.reorderPoint,
      status: inventorySignals.status,
      updatedAt: inventorySignals.updatedAt,
    })
    .from(inventorySignals)
    .where(eq(inventorySignals.ownerRole, ownerRole));
}

export async function getOrderMetrics() {
  const db = await getDb();
  if (!db) return { orderCount: 0, units: 0, paidMinor: 0, currencyCode: "INR" };

  const [orders] = await db
    .select({
      orderCount: sql<number>`count(*)`,
      units: sql<number>`coalesce(sum(${commerceOrders.quantity}), 0)`,
      paidMinor: sql<number>`coalesce(sum(case when ${commerceOrders.paymentStatus} = 'paid' then ${commerceOrders.amountMinor} else 0 end), 0)`,
      currencyCode: sql<string>`coalesce(max(${commerceOrders.currencyCode}), 'INR')`,
    })
    .from(commerceOrders);

  return {
    orderCount: Number(orders?.orderCount ?? 0),
    units: Number(orders?.units ?? 0),
    paidMinor: Number(orders?.paidMinor ?? 0),
    currencyCode: orders?.currencyCode ?? "INR",
  };
}

export async function getPaymentMetrics() {
  const db = await getDb();
  if (!db) return { paymentCount: 0, paidCount: 0, paidMinor: 0, currencyCode: "INR" };

  const [metrics] = await db
    .select({
      paymentCount: sql<number>`count(*)`,
      paidCount: sql<number>`coalesce(sum(case when ${paymentEvents.status} = 'paid' then 1 else 0 end), 0)`,
      paidMinor: sql<number>`coalesce(sum(case when ${paymentEvents.status} = 'paid' then ${paymentEvents.amountMinor} else 0 end), 0)`,
      currencyCode: sql<string>`coalesce(max(${paymentEvents.currencyCode}), 'INR')`,
    })
    .from(paymentEvents);

  return {
    paymentCount: Number(metrics?.paymentCount ?? 0),
    paidCount: Number(metrics?.paidCount ?? 0),
    paidMinor: Number(metrics?.paidMinor ?? 0),
    currencyCode: metrics?.currencyCode ?? "INR",
  };
}

export async function listRecentOrderActivity() {
  const db = await getDb();
  if (!db) return [];

  return db
    .select({
      id: commerceOrders.id,
      orderReference: commerceOrders.orderReference,
      productHandle: commerceOrders.productHandle,
      quantity: commerceOrders.quantity,
      orderStatus: commerceOrders.orderStatus,
      paymentStatus: commerceOrders.paymentStatus,
      deliveryStatus: commerceOrders.deliveryStatus,
      createdAt: commerceOrders.createdAt,
    })
    .from(commerceOrders)
    .orderBy(desc(commerceOrders.createdAt))
    .limit(8);
}

export async function getDeliveryMetrics() {
  const db = await getDb();
  if (!db) return { inTransitCount: 0, deliveredCount: 0 };

  const [metrics] = await db
    .select({
      inTransitCount: sql<number>`coalesce(sum(case when ${deliveryEvents.status} = 'in_transit' then 1 else 0 end), 0)`,
      deliveredCount: sql<number>`coalesce(sum(case when ${deliveryEvents.status} = 'delivered' then 1 else 0 end), 0)`,
    })
    .from(deliveryEvents);

  return { inTransitCount: Number(metrics?.inTransitCount ?? 0), deliveredCount: Number(metrics?.deliveredCount ?? 0) };
}

export async function getOrderByReference(orderReference: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db
    .select({
      orderReference: commerceOrders.orderReference,
      productHandle: commerceOrders.productHandle,
      quantity: commerceOrders.quantity,
      amountMinor: commerceOrders.amountMinor,
      currencyCode: commerceOrders.currencyCode,
      orderStatus: commerceOrders.orderStatus,
      paymentStatus: commerceOrders.paymentStatus,
      deliveryStatus: commerceOrders.deliveryStatus,
      createdAt: commerceOrders.createdAt,
    })
    .from(commerceOrders)
    .where(eq(commerceOrders.orderReference, orderReference))
    .limit(1);

  return result[0];
}
