import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { commerceOrders, commerceProducts, deliveryEvents, demandEvents, InsertUser, inventorySignals, ledgerEntries, paymentEvents, platformNotifications, posRefunds, posSessions, posTransactionLines, posTransactions, productCategories, productSkus, purchaseOrderLines, purchaseOrders, retailerAssortments, retailerInventoryBalances, retailOffers, users, workspaceMemberships, productionBatches } from "../drizzle/schema";
import { ENV } from './_core/env';
import { nanoid } from "nanoid";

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

export async function listPlatformNotifications(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(platformNotifications).where(eq(platformNotifications.userId, userId)).orderBy(desc(platformNotifications.createdAt)).limit(30);
}

export async function markPlatformNotificationRead(userId: number, notificationId: number) {
  const db = await getDb();
  if (!db) return { updated: false };
  const result = await db.update(platformNotifications).set({ isRead: 1 }).where(and(eq(platformNotifications.id, notificationId), eq(platformNotifications.userId, userId)));
  return { updated: Number((result as { affectedRows?: number }).affectedRows ?? 0) > 0 };
}

export async function markAllPlatformNotificationsRead(userId: number) {
  const db = await getDb();
  if (!db) return { updated: 0 };
  const result = await db.update(platformNotifications).set({ isRead: 1 }).where(and(eq(platformNotifications.userId, userId), eq(platformNotifications.isRead, 0)));
  return { updated: Number((result as { affectedRows?: number }).affectedRows ?? 0) };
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

export type RetailerPosSaleInput = {
  storeId: number;
  cashierUserId: number;
  customerId?: number;
  paymentMethod: "cash" | "upi" | "card" | "credit" | "split";
  lines: { productHandle: string; displayName?: string; description?: string; quantity: number; unitPriceMinor: number; availableQuantityBeforeSale?: number }[];
  discountMinor?: number;
  taxMinor?: number;
};

export async function listRetailerInventoryBalances(storeId = 1) {
  const db = await getDb();
  if (!db) return [];
  return db.select({ productHandle: retailerInventoryBalances.productHandle, availableQuantity: retailerInventoryBalances.availableQuantity, reorderPoint: retailerInventoryBalances.reorderPoint, supplierCompanyId: inventorySignals.supplierCompanyId, supplierMoq: inventorySignals.supplierMoq, supplierLeadTimeDays: inventorySignals.supplierLeadTimeDays, supplierName: inventorySignals.supplierName, updatedAt: retailerInventoryBalances.updatedAt }).from(retailerInventoryBalances).leftJoin(inventorySignals, and(eq(inventorySignals.productHandle, retailerInventoryBalances.productHandle), eq(inventorySignals.ownerRole, "retailer"))).where(eq(retailerInventoryBalances.storeId, storeId));
}

export type RetailerPurchaseOrderLineInput = { productHandle: string; quantity: number; unitPriceMinor: number; supplierCompanyId?: number; };

export async function createRetailerPurchaseOrder(input: { retailerCompanyId: number; supplierCompanyId: number; expectedAt: Date; lines: RetailerPurchaseOrderLineInput[] }) {
  const db = await getDb();
  const purchaseOrderNumber = `LOKLI-PO-${Date.now()}`;
  const subtotalMinor = input.lines.reduce((sum, line) => sum + line.quantity * line.unitPriceMinor, 0);
  if (!db) return { id: 0, purchaseOrderNumber, status: "draft" as const, subtotalMinor, totalMinor: subtotalMinor, lineCount: input.lines.length, expectedAt: input.expectedAt };
  return db.transaction(async tx => {
    const [created] = await tx.insert(purchaseOrders).values({ purchaseOrderNumber, retailerCompanyId: input.retailerCompanyId, supplierCompanyId: input.supplierCompanyId, status: "draft", subtotalMinor, totalMinor: subtotalMinor, expectedAt: input.expectedAt }).$returningId();
    await tx.insert(purchaseOrderLines).values(input.lines.map(line => ({ purchaseOrderId: created.id, productHandle: line.productHandle, quantity: line.quantity, unitPriceMinor: line.unitPriceMinor })));
    return { id: created.id, purchaseOrderNumber, status: "draft" as const, subtotalMinor, totalMinor: subtotalMinor, lineCount: input.lines.length, expectedAt: input.expectedAt };
  });
}

export async function getRetailerDashboardSnapshot(input: { storeId?: number; startDate?: Date; endDate?: Date; compareStoreId?: number } = {}) {
  const storeId = input.storeId ?? 1;
  const dateFilter = input.startDate && input.endDate ? and(gte(posTransactions.createdAt, input.startDate), lte(posTransactions.createdAt, input.endDate)) : undefined;
  const db = await getDb();
  if (!db) return { salesMinor: 0, orderCount: 0, averageBasketMinor: 0, lowStockCount: 0, inTransitCount: 0, delayedCount: 0, unpaidMinor: 0, comparison: null, updatedAt: new Date() };
  const [sales, inventory, deliveries, payments] = await Promise.all([
    db.select({ salesMinor: sql<number>`coalesce(sum(${posTransactions.totalMinor}), 0)`, orderCount: sql<number>`count(*)` }).from(posTransactions).innerJoin(posSessions, eq(posTransactions.sessionId, posSessions.id)).where(and(eq(posSessions.storeId, storeId), dateFilter)),
    db.select({ lowStockCount: sql<number>`coalesce(sum(case when ${retailerInventoryBalances.availableQuantity} <= ${retailerInventoryBalances.reorderPoint} then 1 else 0 end), 0)` }).from(retailerInventoryBalances).where(eq(retailerInventoryBalances.storeId, storeId)),
    db.select({ inTransitCount: sql<number>`coalesce(sum(case when ${deliveryEvents.status} = 'in_transit' then 1 else 0 end), 0)`, delayedCount: sql<number>`coalesce(sum(case when ${deliveryEvents.status} = 'delayed' then 1 else 0 end), 0)` }).from(deliveryEvents),
    db.select({ unpaidMinor: sql<number>`coalesce(sum(case when ${paymentEvents.status} <> 'paid' then ${paymentEvents.amountMinor} else 0 end), 0)` }).from(paymentEvents),
  ]);
  const salesMinor = Number(sales[0]?.salesMinor ?? 0);
  const orderCount = Number(sales[0]?.orderCount ?? 0);
  let comparison: { storeId: number; salesMinor: number; orderCount: number } | null = null;
  if (input.compareStoreId && input.compareStoreId !== storeId) {
    const [other] = await db.select({ salesMinor: sql<number>`coalesce(sum(${posTransactions.totalMinor}), 0)`, orderCount: sql<number>`count(*)` }).from(posTransactions).innerJoin(posSessions, eq(posTransactions.sessionId, posSessions.id)).where(and(eq(posSessions.storeId, input.compareStoreId), dateFilter));
    comparison = { storeId: input.compareStoreId, salesMinor: Number(other?.salesMinor ?? 0), orderCount: Number(other?.orderCount ?? 0) };
  }
  return { salesMinor, orderCount, averageBasketMinor: orderCount ? Math.round(salesMinor / orderCount) : 0, lowStockCount: Number(inventory[0]?.lowStockCount ?? 0), inTransitCount: Number(deliveries[0]?.inTransitCount ?? 0), delayedCount: Number(deliveries[0]?.delayedCount ?? 0), unpaidMinor: Number(payments[0]?.unpaidMinor ?? 0), comparison, updatedAt: new Date() };
}

export async function listManufacturerProductionBatches(input: { territory?: string } = {}) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(productionBatches).where(input.territory && input.territory !== "National" ? eq(productionBatches.territory, input.territory) : undefined).orderBy(desc(productionBatches.updatedAt));
}

export async function createManufacturerProductionBatch(input: { companyId: number; batchNumber: string; productHandle: string; territory: string; plannedQuantity: number }) {
  const db = await getDb();
  if (!db) return { id: 0, ...input, producedQuantity: 0, stage: "planned" as const };
  const result = await db.insert(productionBatches).values(input);
  return { id: Number(result[0].insertId), ...input, producedQuantity: 0, stage: "planned" as const };
}

export async function updateManufacturerProductionStage(input: { id: number; stage: "planned" | "raw_material" | "mixing" | "filling" | "packaging" | "completed" | "delayed"; producedQuantity?: number }) {
  const db = await getDb();
  if (!db) return { ...input, updated: true };
  await db.update(productionBatches).set({ stage: input.stage, ...(input.producedQuantity === undefined ? {} : { producedQuantity: input.producedQuantity }), ...(input.stage === "completed" ? { completedAt: new Date() } : {}) }).where(eq(productionBatches.id, input.id));
  return { ...input, updated: true };
}

export async function getManufacturerProductionSummary(input: { startDate?: Date; endDate?: Date; territory?: string } = {}) {
  const db = await getDb();
  if (!db) return { plannedQuantity: 18000, producedQuantity: 12600, completedBatches: 24, delayedBatches: 2, activeBatches: 7, territory: input.territory ?? "National", updatedAt: new Date() };
  const filters = [input.startDate ? gte(productionBatches.createdAt, input.startDate) : undefined, input.endDate ? lte(productionBatches.createdAt, input.endDate) : undefined, input.territory && input.territory !== "National" ? eq(productionBatches.territory, input.territory) : undefined];
  const [summary] = await db.select({ plannedQuantity: sql<number>`coalesce(sum(${productionBatches.plannedQuantity}), 0)`, producedQuantity: sql<number>`coalesce(sum(${productionBatches.producedQuantity}), 0)`, completedBatches: sql<number>`coalesce(sum(case when ${productionBatches.stage} = 'completed' then 1 else 0 end), 0)`, delayedBatches: sql<number>`coalesce(sum(case when ${productionBatches.stage} = 'delayed' then 1 else 0 end), 0)`, activeBatches: sql<number>`coalesce(sum(case when ${productionBatches.stage} not in ('completed', 'delayed') then 1 else 0 end), 0)` }).from(productionBatches).where(and(...filters));
  return { plannedQuantity: Number(summary?.plannedQuantity ?? 0), producedQuantity: Number(summary?.producedQuantity ?? 0), completedBatches: Number(summary?.completedBatches ?? 0), delayedBatches: Number(summary?.delayedBatches ?? 0), activeBatches: Number(summary?.activeBatches ?? 0), territory: input.territory ?? "National", updatedAt: new Date() };
}

export async function listPublishedManufacturerCatalog() {
  const db = await getDb();
  if (!db) return [];
  return db.select({ handle: commerceProducts.handle, title: commerceProducts.title, vendor: commerceProducts.vendor, productType: commerceProducts.productType, skuCode: productSkus.skuCode, packSize: productSkus.packSize, category: productCategories.name, merchandisingBadge: productSkus.merchandisingBadge, lifecycle: productSkus.lifecycle }).from(productSkus).innerJoin(commerceProducts, eq(productSkus.productHandle, commerceProducts.handle)).leftJoin(productCategories, eq(productSkus.categoryId, productCategories.id)).where(inArray(productSkus.lifecycle, ["active", "out_of_stock"])).orderBy(commerceProducts.title, productSkus.packSize);
}

export async function listRetailerAssortment(retailerCompanyId = 1) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(retailerAssortments).where(and(eq(retailerAssortments.retailerCompanyId, retailerCompanyId), eq(retailerAssortments.status, "selected"))).orderBy(desc(retailerAssortments.updatedAt));
}

export async function saveRetailerAssortment(input: { retailerCompanyId: number; skuIds: number[]; productHandles: string[] }) {
  const db = await getDb();
  if (!db) return { saved: 0, productHandles: input.productHandles };
  if (!input.productHandles.length) return { saved: 0, productHandles: [] };
  await db.transaction(async tx => {
    for (let index = 0; index < input.productHandles.length; index += 1) {
      const productHandle = input.productHandles[index];
      await tx.insert(retailerAssortments).values({ retailerCompanyId: input.retailerCompanyId, skuId: input.skuIds[index] ?? null, productHandle, status: "selected" }).onDuplicateKeyUpdate({ set: { status: "selected", updatedAt: new Date() } });
    }
  });
  return { saved: input.productHandles.length, productHandles: input.productHandles };
}

export async function clearRetailerAssortment(retailerCompanyId = 1) {
  const db = await getDb();
  if (!db) return { cleared: 0 };
  const result = await db.update(retailerAssortments).set({ status: "removed", updatedAt: new Date() }).where(and(eq(retailerAssortments.retailerCompanyId, retailerCompanyId), eq(retailerAssortments.status, "selected")));
  return { cleared: Number((result as { affectedRows?: number }).affectedRows ?? 0) };
}

export async function getRetailerMembershipRole(userId: number, organizationId = 1) {
  const db = await getDb();
  if (!db) return "retailer_owner" as const;
  const rows = await db.select({ workspaceRole: workspaceMemberships.workspaceRole }).from(workspaceMemberships).where(and(eq(workspaceMemberships.userId, userId), eq(workspaceMemberships.organizationId, organizationId))).limit(1);
  return rows[0]?.workspaceRole ?? "viewer" as const;
}

export async function createRetailerPosSale(input: RetailerPosSaleInput) {
  const db = await getDb();
  if (!db) {
    const subtotalMinor = input.lines.reduce((total, line) => total + line.quantity * line.unitPriceMinor, 0);
    const discountMinor = input.discountMinor ?? 0;
    const taxMinor = input.taxMinor ?? Math.round((subtotalMinor - discountMinor) * 0.05);
    const totalMinor = Math.max(0, subtotalMinor - discountMinor + taxMinor);
    const orderReference = `POS-${nanoid(8).toUpperCase()}`;
    return { orderReference, transactionId: 0, persisted: false, receipt: { orderReference, transactionId: 0, paymentMethod: input.paymentMethod, subtotalMinor, taxMinor, totalMinor, lines: input.lines.map(line => ({ productHandle: line.productHandle, quantity: line.quantity, unitPriceMinor: line.unitPriceMinor, name: line.displayName, description: line.description })) } };
  }
  if (input.lines.length === 0) throw new Error("At least one POS line is required");

  const subtotalMinor = input.lines.reduce((total, line) => total + line.quantity * line.unitPriceMinor, 0);
  const discountMinor = input.discountMinor ?? 0;
  const taxMinor = input.taxMinor ?? Math.round((subtotalMinor - discountMinor) * 0.05);
  const totalMinor = Math.max(0, subtotalMinor - discountMinor + taxMinor);
  const orderReference = `POS-${nanoid(8).toUpperCase()}`;
  const quantity = input.lines.reduce((total, line) => total + line.quantity, 0);
  const productHandle = input.lines[0]?.productHandle ?? "retailer-pos-basket";

  return db.transaction(async tx => {
    const [session] = await tx.insert(posSessions).values({
      storeId: input.storeId,
      cashierUserId: input.cashierUserId,
      terminalName: "Counter 02",
      openingFloatMinor: 0,
      closingTotalMinor: 0,
    }).$returningId();
    const [order] = await tx.insert(commerceOrders).values({
      orderReference,
      productHandle,
      quantity,
      amountMinor: totalMinor,
      currencyCode: "INR",
      orderStatus: "delivered",
      paymentStatus: "paid",
      deliveryStatus: "delivered",
    }).$returningId();
    const [transaction] = await tx.insert(posTransactions).values({
      sessionId: session.id,
      orderId: order.id,
      customerId: input.customerId,
      paymentMethod: input.paymentMethod,
      subtotalMinor,
      discountMinor,
      taxMinor,
      totalMinor,
    }).$returningId();
    for (const line of input.lines) {
      await tx.insert(posTransactionLines).values({ transactionId: transaction.id, productHandle: line.productHandle, displayName: line.displayName, description: line.description, quantity: line.quantity, unitPriceMinor: line.unitPriceMinor });
      const initialAvailable = Math.max(0, (line.availableQuantityBeforeSale ?? 0) - line.quantity);
      await tx.insert(retailerInventoryBalances).values({ storeId: input.storeId, productHandle: line.productHandle, availableQuantity: initialAvailable }).onDuplicateKeyUpdate({
        set: { availableQuantity: sql`GREATEST(0, ${retailerInventoryBalances.availableQuantity} - ${line.quantity})` },
      });
    }
    await tx.insert(paymentEvents).values({ orderId: order.id, status: "paid", amountMinor: totalMinor, currencyCode: "INR" });
    await tx.insert(ledgerEntries).values({ storeId: input.storeId, customerId: input.customerId, entryType: "customer_payment", amountMinor: totalMinor, status: "settled" });
    return { orderReference, transactionId: transaction.id, persisted: true, receipt: { orderReference, transactionId: transaction.id, paymentMethod: input.paymentMethod, subtotalMinor, taxMinor, totalMinor, lines: input.lines.map(line => ({ productHandle: line.productHandle, quantity: line.quantity, unitPriceMinor: line.unitPriceMinor, name: line.displayName, description: line.description })) } };
  });
}

export async function listRetailerPosTransactions(storeId = 1) {
  const db = await getDb();
  if (!db) return [];
  const transactions = await db.select({ id: posTransactions.id, orderReference: commerceOrders.orderReference, paymentMethod: posTransactions.paymentMethod, subtotalMinor: posTransactions.subtotalMinor, taxMinor: posTransactions.taxMinor, totalMinor: posTransactions.totalMinor, createdAt: posTransactions.createdAt, orderStatus: commerceOrders.orderStatus, paymentStatus: commerceOrders.paymentStatus }).from(posTransactions).innerJoin(posSessions, eq(posTransactions.sessionId, posSessions.id)).innerJoin(commerceOrders, eq(posTransactions.orderId, commerceOrders.id)).where(eq(posSessions.storeId, storeId)).orderBy(desc(posTransactions.createdAt));
  const lines = transactions.length ? await db.select({ transactionId: posTransactionLines.transactionId, productHandle: posTransactionLines.productHandle, quantity: posTransactionLines.quantity, refundedQuantity: posTransactionLines.refundedQuantity, unitPriceMinor: posTransactionLines.unitPriceMinor, name: posTransactionLines.displayName, description: posTransactionLines.description }).from(posTransactionLines).where(inArray(posTransactionLines.transactionId, transactions.map(transaction => transaction.id))) : [];
  return transactions.map(transaction => ({ ...transaction, lines: lines.filter(line => line.transactionId === transaction.id) }));
}

export async function refundRetailerPosSale(input: { transactionId: number; reason: string; lines: { productHandle: string; quantity: number }[] }) {
  const db = await getDb();
  if (!db) return { persisted: false, transactionId: input.transactionId, refundedMinor: 0 };
  if (input.lines.length === 0) throw new Error("At least one refund line is required");
  return db.transaction(async tx => {
    const [transaction] = await tx.select({ orderId: posTransactions.orderId, storeId: posSessions.storeId }).from(posTransactions).innerJoin(posSessions, eq(posTransactions.sessionId, posSessions.id)).where(eq(posTransactions.id, input.transactionId)).limit(1);
    if (!transaction) throw new Error("POS transaction not found");
    let refundedMinor = 0;
    for (const line of input.lines) {
      const [storedLine] = await tx.select({ id: posTransactionLines.id, quantity: posTransactionLines.quantity, refundedQuantity: posTransactionLines.refundedQuantity, unitPriceMinor: posTransactionLines.unitPriceMinor }).from(posTransactionLines).where(and(eq(posTransactionLines.transactionId, input.transactionId), eq(posTransactionLines.productHandle, line.productHandle))).limit(1);
      if (!storedLine) throw new Error(`Refund line not found for ${line.productHandle}`);
      const refundable = Math.max(0, storedLine.quantity - storedLine.refundedQuantity);
      if (line.quantity <= 0 || line.quantity > refundable) throw new Error(`Refund quantity exceeds the remaining quantity for ${line.productHandle}`);
      await tx.update(posTransactionLines).set({ refundedQuantity: storedLine.refundedQuantity + line.quantity }).where(eq(posTransactionLines.id, storedLine.id));
      await tx.update(retailerInventoryBalances).set({ availableQuantity: sql`${retailerInventoryBalances.availableQuantity} + ${line.quantity}` }).where(and(eq(retailerInventoryBalances.storeId, transaction.storeId), eq(retailerInventoryBalances.productHandle, line.productHandle)));
      refundedMinor += line.quantity * storedLine.unitPriceMinor;
    }
    await tx.insert(posRefunds).values({ transactionId: input.transactionId, orderId: transaction.orderId, status: "completed", reason: input.reason, amountMinor: refundedMinor });
    if (transaction.orderId) {
      await tx.update(commerceOrders).set({ paymentStatus: "refunded", orderStatus: "cancelled" }).where(eq(commerceOrders.id, transaction.orderId));
      await tx.insert(paymentEvents).values({ orderId: transaction.orderId, status: "refunded", amountMinor: refundedMinor, currencyCode: "INR" });
    }
    return { persisted: true, transactionId: input.transactionId, refundedMinor };
  });
}

export async function createRetailerOffer(input: {
  companyId: number;
  title: string;
  offerType: "percentage" | "fixed" | "store_credit" | "festival" | "coupon";
  discountValue: number;
  productHandle?: string;
  startsAt?: Date;
  endsAt?: Date;
}) {
  const db = await getDb();
  if (!db) return { id: 0, status: "draft" as const, persisted: false };
  const [offer] = await db.insert(retailOffers).values({
    companyId: input.companyId,
    title: input.title,
    offerType: input.offerType,
    productHandle: input.productHandle,
    discountValue: input.discountValue,
    minQuantity: 1,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    status: "draft",
  }).$returningId();
  return { id: offer.id, status: "draft" as const, persisted: true };
}

export async function listRetailerOffers(companyId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    id: retailOffers.id,
    title: retailOffers.title,
    offerType: retailOffers.offerType,
    discountValue: retailOffers.discountValue,
    status: retailOffers.status,
    startsAt: retailOffers.startsAt,
    endsAt: retailOffers.endsAt,
    createdAt: retailOffers.createdAt,
  }).from(retailOffers).where(eq(retailOffers.companyId, companyId)).orderBy(desc(retailOffers.createdAt)).limit(20);
}
