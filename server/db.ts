import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { commerceOrders, nativeStoreOrders, commerceProducts, deliveryEvents, demandEvents, InsertUser, inventorySignals, ledgerEntries, paymentEvents, platformNotifications, posRefunds, posSessions, posTransactionLines, posTransactions, productCategories, productSkus, purchaseOrderLines, purchaseOrders, retailerAssortments, retailerInventoryBalances, retailOffers, users, workspaceMemberships, productionBatches, supplierCatalog, companies, platformProfiles, stores, retailCustomers, supportTickets, auditLogs, aiSignalOutcomes, storeProductOffers, customerCarts, customerCartStores, customerCartLines } from "../drizzle/schema";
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

export async function getAdminControlTowerSnapshot(input: { periodStart?: Date; periodEnd?: Date; city?: string; storeId?: number; categoryId?: number } = {}) {
  const db = await getDb();
  const periodStart = input.periodStart ?? new Date(Date.now() - 7 * 86400000);
  const periodEnd = input.periodEnd ?? new Date();
  if (!db) return { gmvMinor: 0, orderCount: 0, activeCustomers: 0, activeRetailers: 0, activeManufacturers: 0, activeDeliveryPartners: 0, cancellationRate: 0, averageOrderValueMinor: 0, deliverySuccessRate: 0, platformRevenueMinor: 0, outstandingSettlementsMinor: 0, newRegistrations: 0, activeStores: 0, availableProducts: 0, totalProducts: 0, openSupportTickets: 0, unreadNotifications: 0, periodStart, periodEnd, refreshedAt: new Date() };
  const orderFilters = [gte(commerceOrders.createdAt, periodStart), lte(commerceOrders.createdAt, periodEnd)];
  if (input.categoryId) orderFilters.push(sql`exists (select 1 from productSkus ps where ps.productHandle = ${commerceOrders.productHandle} and ps.categoryId = ${input.categoryId})` as any);
  const [orders, cancellations, delivered, customers, retailers, manufacturers, deliveryPartners, registrations, activeStores, products, availableProducts, support, unread] = await Promise.all([
    db.select({ count: sql<number>`count(*)`, gmvMinor: sql<number>`coalesce(sum(${commerceOrders.amountMinor}), 0)` }).from(commerceOrders).where(and(...orderFilters)),
    db.select({ count: sql<number>`count(*)` }).from(commerceOrders).where(and(...orderFilters, eq(commerceOrders.orderStatus, "cancelled"))),
    db.select({ count: sql<number>`count(*)` }).from(commerceOrders).where(and(...orderFilters, eq(commerceOrders.deliveryStatus, "delivered"))),
    db.select({ count: sql<number>`count(*)` }).from(platformProfiles).where(eq(platformProfiles.platformRole, "customer")),
    db.select({ count: sql<number>`count(*)` }).from(companies).where(and(eq(companies.companyType, "retailer"), eq(companies.status, "active"))),
    db.select({ count: sql<number>`count(*)` }).from(companies).where(and(inArray(companies.companyType, ["manufacturer", "brand"]), eq(companies.status, "active"))),
    db.select({ count: sql<number>`count(*)` }).from(companies).where(and(eq(companies.companyType, "distributor"), eq(companies.status, "active"))),
    db.select({ count: sql<number>`count(*)` }).from(users).where(and(gte(users.createdAt, periodStart), lte(users.createdAt, periodEnd))),
    db.select({ count: sql<number>`count(*)` }).from(stores).where(and(eq(stores.status, "active"), ...(input.city ? [eq(stores.city, input.city)] : []), ...(input.storeId ? [eq(stores.id, input.storeId)] : []))),
    db.select({ count: sql<number>`count(*)` }).from(productSkus).where(input.categoryId ? eq(productSkus.categoryId, input.categoryId) : undefined),
    db.select({ count: sql<number>`count(*)` }).from(productSkus).where(and(eq(productSkus.lifecycle, "active"), ...(input.categoryId ? [eq(productSkus.categoryId, input.categoryId)] : []))),
    db.select({ count: sql<number>`count(*)` }).from(supportTickets).where(inArray(supportTickets.status, ["open", "in_progress"])),
    db.select({ count: sql<number>`count(*)` }).from(platformNotifications).where(eq(platformNotifications.isRead, 0)),
  ]);
  const orderCount = Number(orders[0]?.count ?? 0); const gmvMinor = Number(orders[0]?.gmvMinor ?? 0); const cancelled = Number(cancellations[0]?.count ?? 0); const deliveredCount = Number(delivered[0]?.count ?? 0);
  return { gmvMinor, orderCount, activeCustomers: Number(customers[0]?.count ?? 0), activeRetailers: Number(retailers[0]?.count ?? 0), activeManufacturers: Number(manufacturers[0]?.count ?? 0), activeDeliveryPartners: Number(deliveryPartners[0]?.count ?? 0), cancellationRate: orderCount ? cancelled / orderCount : 0, averageOrderValueMinor: orderCount ? Math.round(gmvMinor / orderCount) : 0, deliverySuccessRate: orderCount ? deliveredCount / orderCount : 0, platformRevenueMinor: Math.round(gmvMinor * 0.02), outstandingSettlementsMinor: 0, newRegistrations: Number(registrations[0]?.count ?? 0), activeStores: Number(activeStores[0]?.count ?? 0), availableProducts: Number(availableProducts[0]?.count ?? 0), totalProducts: Number(products[0]?.count ?? 0), openSupportTickets: Number(support[0]?.count ?? 0), unreadNotifications: Number(unread[0]?.count ?? 0), periodStart, periodEnd, refreshedAt: new Date() };
}

export async function listAdminCatalog(input: { search?: string; categoryId?: number; lifecycle?: "draft" | "active" | "out_of_stock" | "discontinued" } = {}) {
  const db = await getDb(); if (!db) return [];
  const filters = [...(input.categoryId ? [eq(productSkus.categoryId, input.categoryId)] : []), ...(input.lifecycle ? [eq(productSkus.lifecycle, input.lifecycle)] : []), ...(input.search ? [sql`(${productSkus.productHandle} like ${`%${input.search}%`} or ${productSkus.skuCode} like ${`%${input.search}%`} or ${commerceProducts.title} like ${`%${input.search}%`})`] : [])];
  return db.select({ productHandle: productSkus.productHandle, canonicalTitle: commerceProducts.title, brand: commerceProducts.vendor, category: productCategories.name, skuId: productSkus.id, skuCode: productSkus.skuCode, barcode: productSkus.barcode, packSize: productSkus.packSize, mrpMinor: productSkus.mrpMinor, gstRate: productSkus.gstRate, lifecycle: productSkus.lifecycle, merchandisingBadge: productSkus.merchandisingBadge }).from(productSkus).leftJoin(commerceProducts, eq(commerceProducts.handle, productSkus.productHandle)).leftJoin(productCategories, eq(productCategories.id, productSkus.categoryId)).where(filters.length ? and(...filters) : undefined).orderBy(productSkus.productHandle, productSkus.packSize).limit(200);
}

export async function listAdminLocalBrands(input: { search?: string } = {}) {
  const db = await getDb(); if (!db) return [];
  const filters = [inArray(companies.companyType, ["manufacturer", "brand"]), eq(companies.status, "active"), ...(input.search ? [sql`${companies.name} like ${`%${input.search}%`}`] : [])];
  const rows = await db.select({ id: companies.id, name: companies.name, city: companies.city, gstin: companies.gstin, status: companies.status, companyType: companies.companyType, productCount: sql<number>`(select count(*) from productSkus ps inner join commerceProducts cp on cp.handle = ps.productHandle where cp.vendor = ${companies.name})` }).from(companies).where(and(...filters)).orderBy(companies.name).limit(100);
  return rows.map(row => ({ ...row, verificationStatus: row.gstin ? "GST verified" : "Pending verification", fssaiStatus: "Review required", story: `${row.name} is building a trusted local supply story from ${row.city ?? "India"}.`, storeAvailability: "Availability follows connected retailer assortments." }));
}

export async function recordAuditLog(input: { actorUserId?: number; actorRole?: string; actionType: string; entityType: string; entityId: string | number; beforeState?: unknown; afterState?: unknown; metadata?: unknown }) {
  const db = await getDb(); if (!db) return { persisted: false } as const;
  await db.insert(auditLogs).values({ actorUserId: input.actorUserId, actorRole: input.actorRole, actionType: input.actionType, entityType: input.entityType, entityId: String(input.entityId), beforeState: input.beforeState === undefined ? undefined : JSON.stringify(input.beforeState), afterState: input.afterState === undefined ? undefined : JSON.stringify(input.afterState), metadata: input.metadata === undefined ? undefined : JSON.stringify(input.metadata) });
  return { persisted: true } as const;
}

export async function recordAiSignalOutcome(input: { signalType: string; entityType: string; entityId: string | number; modelName: string; modelVersion?: string; confidenceScore: number; freshnessAt: Date; recommendation?: string; outcome?: string; outcomeValue?: number }) {
  const db = await getDb(); if (!db) return { persisted: false } as const;
  await db.insert(aiSignalOutcomes).values({ ...input, entityId: String(input.entityId) });
  return { persisted: true } as const;
}

export async function listAdminSuppliers(input: { search?: string } = {}) { const db = await getDb(); if (!db) return []; const filters = [inArray(companies.companyType, ["manufacturer", "brand", "distributor"]), ...(input.search ? [sql`${companies.name} like ${`%${input.search}%`}`] : [])]; return db.select({ id: companies.id, name: companies.name, city: companies.city, gstin: companies.gstin, status: companies.status, catalogItems: sql<number>`(select count(*) from supplierCatalog sc where sc.supplierCompanyId = ${companies.id} and sc.active = 1)`, linkedRetailers: sql<number>`(select count(distinct ra.retailerCompanyId) from retailerAssortments ra inner join productSkus ps on ps.id = ra.skuId inner join supplierCatalog sc on sc.productHandle = ps.productHandle where sc.supplierCompanyId = ${companies.id})` }).from(companies).where(and(...filters)).orderBy(companies.name).limit(100); }

export async function listAdminOrderOperations() {
  const db = await getDb();
  if (!db) return { customerOrders: [], legacyOrders: [], purchaseOrders: [] };
  const [customerOrders, legacyOrders, purchaseOrderRows] = await Promise.all([
    db.select({
      id: nativeStoreOrders.id,
      orderReference: nativeStoreOrders.orderReference,
      customerName: nativeStoreOrders.customerName,
      storeId: nativeStoreOrders.storeId,
      storeName: stores.name,
      city: stores.city,
      orderStatus: nativeStoreOrders.orderStatus,
      paymentMethod: nativeStoreOrders.paymentMethod,
      paymentStatus: nativeStoreOrders.paymentStatus,
      totalMinor: nativeStoreOrders.totalMinor,
      currencyCode: nativeStoreOrders.currencyCode,
      createdAt: nativeStoreOrders.createdAt,
    }).from(nativeStoreOrders).leftJoin(stores, eq(stores.id, nativeStoreOrders.storeId)).orderBy(desc(nativeStoreOrders.createdAt)).limit(100),
    db.select({
      id: commerceOrders.id,
      orderReference: commerceOrders.orderReference,
      productHandle: commerceOrders.productHandle,
      quantity: commerceOrders.quantity,
      orderStatus: commerceOrders.orderStatus,
      paymentStatus: commerceOrders.paymentStatus,
      deliveryStatus: commerceOrders.deliveryStatus,
      amountMinor: commerceOrders.amountMinor,
      currencyCode: commerceOrders.currencyCode,
      createdAt: commerceOrders.createdAt,
    }).from(commerceOrders).orderBy(desc(commerceOrders.createdAt)).limit(100),
    db.select({
      id: purchaseOrders.id,
      purchaseOrderNumber: purchaseOrders.purchaseOrderNumber,
      retailerCompanyId: purchaseOrders.retailerCompanyId,
      supplierCompanyId: purchaseOrders.supplierCompanyId,
      retailerName: sql<string>`(select name from companies where id = ${purchaseOrders.retailerCompanyId} limit 1)`,
      supplierName: sql<string>`(select name from companies where id = ${purchaseOrders.supplierCompanyId} limit 1)`,
      status: purchaseOrders.status,
      confirmationStatus: purchaseOrders.confirmationStatus,
      totalMinor: purchaseOrders.totalMinor,
      currencyCode: purchaseOrders.currencyCode,
      expectedAt: purchaseOrders.expectedAt,
      createdAt: purchaseOrders.createdAt,
    }).from(purchaseOrders).orderBy(desc(purchaseOrders.createdAt)).limit(100),
  ]);
  return { customerOrders, legacyOrders, purchaseOrders: purchaseOrderRows };
}

export async function listRecentAuditLogs(limit = 100) { const db = await getDb(); if (!db) return []; return db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit); }
export async function listAiSignalOutcomes(limit = 100) { const db = await getDb(); if (!db) return []; return db.select().from(aiSignalOutcomes).orderBy(desc(aiSignalOutcomes.createdAt)).limit(limit); }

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

export async function getUserById(userId: number) {
  if (!Number.isSafeInteger(userId) || userId <= 0) return undefined;
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user by ID: database not available");
    return undefined;
  }
  const result = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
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
    await tx.insert(auditLogs).values({ actionType: "purchase_order.created", entityType: "purchase_order", entityId: String(created.id), afterState: JSON.stringify({ status: "draft", lineCount: input.lines.length, subtotalMinor }), metadata: JSON.stringify({ retailerCompanyId: input.retailerCompanyId, supplierCompanyId: input.supplierCompanyId }) });
    return { id: created.id, purchaseOrderNumber, status: "draft" as const, subtotalMinor, totalMinor: subtotalMinor, lineCount: input.lines.length, expectedAt: input.expectedAt };
  });
}

export async function listRetailerPurchaseOrders(retailerCompanyId = 1) {
  const db = await getDb();
  if (!db) return [];
  const orders = await db.select({ id: purchaseOrders.id, purchaseOrderNumber: purchaseOrders.purchaseOrderNumber, retailerCompanyId: purchaseOrders.retailerCompanyId, supplierCompanyId: purchaseOrders.supplierCompanyId, supplierName: companies.name, status: purchaseOrders.status, confirmationStatus: purchaseOrders.confirmationStatus, confirmationNote: purchaseOrders.confirmationNote, expectedAt: purchaseOrders.expectedAt, receivedAt: purchaseOrders.receivedAt, receivingNote: purchaseOrders.receivingNote, subtotalMinor: purchaseOrders.subtotalMinor, totalMinor: purchaseOrders.totalMinor, createdAt: purchaseOrders.createdAt, updatedAt: purchaseOrders.updatedAt }).from(purchaseOrders).leftJoin(companies, eq(companies.id, purchaseOrders.supplierCompanyId)).where(eq(purchaseOrders.retailerCompanyId, retailerCompanyId)).orderBy(desc(purchaseOrders.createdAt)).limit(50);
  const lines = await db.select().from(purchaseOrderLines).where(inArray(purchaseOrderLines.purchaseOrderId, orders.map(order => order.id)));
  return orders.map(order => ({ ...order, lines: lines.filter(line => line.purchaseOrderId === order.id) }));
}

export async function getRetailerPurchaseRecommendations(input: { storeId?: number; retailerCompanyId?: number; days?: number } = {}) {
  const db = await getDb();
  if (!db) return [];
  const storeId = input.storeId ?? 1;
  const days = input.days ?? 7;
  const [inventoryRows, salesRows, openPoRows, catalogRows] = await Promise.all([
    db.select({ productHandle: retailerInventoryBalances.productHandle, currentStock: retailerInventoryBalances.availableQuantity, reorderPoint: retailerInventoryBalances.reorderPoint, supplierCompanyId: inventorySignals.supplierCompanyId }).from(retailerInventoryBalances).leftJoin(inventorySignals, and(eq(inventorySignals.productHandle, retailerInventoryBalances.productHandle), eq(inventorySignals.ownerRole, "retailer"))).where(eq(retailerInventoryBalances.storeId, storeId)),
    db.select({ productHandle: posTransactionLines.productHandle, units: sql<number>`coalesce(sum(greatest(${posTransactionLines.quantity} - ${posTransactionLines.refundedQuantity}, 0)), 0)` }).from(posTransactionLines).innerJoin(posTransactions, eq(posTransactionLines.transactionId, posTransactions.id)).innerJoin(posSessions, eq(posTransactions.sessionId, posSessions.id)).where(and(eq(posSessions.storeId, storeId), gte(posTransactions.createdAt, new Date(Date.now() - days * 86400000)))).groupBy(posTransactionLines.productHandle),
    db.select({ productHandle: purchaseOrderLines.productHandle, openQuantity: sql<number>`coalesce(sum(${purchaseOrderLines.quantity} - ${purchaseOrderLines.receivedQuantity} - ${purchaseOrderLines.shortageQuantity} - ${purchaseOrderLines.damagedQuantity}), 0)` }).from(purchaseOrderLines).innerJoin(purchaseOrders, eq(purchaseOrderLines.purchaseOrderId, purchaseOrders.id)).where(and(eq(purchaseOrders.retailerCompanyId, input.retailerCompanyId ?? 1), inArray(purchaseOrders.status, ["draft", "submitted", "approved", "modified", "preparing", "dispatched"]))).groupBy(purchaseOrderLines.productHandle),
    db.select({ productHandle: supplierCatalog.productHandle, supplierCompanyId: supplierCatalog.supplierCompanyId, supplierName: companies.name, unitPriceMinor: supplierCatalog.unitPriceMinor, moq: supplierCatalog.moq, leadTimeDays: supplierCatalog.leadTimeDays }).from(supplierCatalog).leftJoin(companies, eq(companies.id, supplierCatalog.supplierCompanyId)).where(eq(supplierCatalog.active, 1)),
  ]);
  const salesMap = new Map(salesRows.map(row => [row.productHandle, Number(row.units ?? 0)]));
  const openPoMap = new Map(openPoRows.map(row => [row.productHandle, Number(row.openQuantity ?? 0)]));
  const catalogMap = new Map(catalogRows.map(row => [row.productHandle, row]));
  return inventoryRows.map(row => { const catalog = catalogMap.get(row.productHandle); if (!catalog || row.currentStock > row.reorderPoint) return null; const historicalSales7d = salesMap.get(row.productHandle) ?? 0; const openPurchaseOrderQty = Math.max(0, openPoMap.get(row.productHandle) ?? 0); const dailyVelocity = Math.max(1, historicalSales7d / Math.max(1, days)); const expectedDaysLeft = Math.max(1, Math.ceil(row.currentStock / dailyVelocity)); const leadTimeDays = Math.max(1, catalog.leadTimeDays); const targetStock = Math.max(row.reorderPoint * 2, Math.ceil(dailyVelocity * (7 + leadTimeDays))); const recommendedPurchase = Math.max(catalog.moq, Math.ceil(Math.max(0, targetStock - row.currentStock - openPurchaseOrderQty) / catalog.moq) * catalog.moq); return { productHandle: row.productHandle, currentStock: row.currentStock, reorderPoint: row.reorderPoint, historicalSales7d, openPurchaseOrderQty, expectedDaysLeft, recommendedPurchase, supplierCompanyId: catalog.supplierCompanyId, supplierName: catalog.supplierName ?? "Supplier catalog", supplierMoq: catalog.moq, supplierLeadTimeDays: catalog.leadTimeDays, unitPriceMinor: catalog.unitPriceMinor, estimatedCostMinor: recommendedPurchase * catalog.unitPriceMinor }; }).filter((row): row is NonNullable<typeof row> => Boolean(row)).sort((a, b) => a.expectedDaysLeft - b.expectedDaysLeft).slice(0, 20);
}

export async function updateRetailerPurchaseOrderConfirmation(input: { purchaseOrderId: number; status: "confirmed" | "rejected"; note?: string; userId: number }) {
  const db = await getDb();
  if (!db) return { updated: false, status: input.status } as const;
  const rows = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, input.purchaseOrderId)).limit(1);
  const order = rows[0];
  if (!order) throw new Error("Purchase order not found.");
  await db.update(purchaseOrders).set({ confirmationStatus: input.status, confirmationNote: input.note, confirmedAt: new Date(), status: input.status === "confirmed" ? "approved" : "rejected" }).where(eq(purchaseOrders.id, input.purchaseOrderId));
  await recordAuditLog({ actorUserId: input.userId, actionType: "purchase_order.confirmation", entityType: "purchase_order", entityId: input.purchaseOrderId, beforeState: { status: order.status, confirmationStatus: order.confirmationStatus }, afterState: { status: input.status === "confirmed" ? "approved" : "rejected", confirmationStatus: input.status }, metadata: { note: input.note } });
  await db.insert(platformNotifications).values({ userId: input.userId, notificationType: "purchase-order-confirmation", title: `${order.purchaseOrderNumber} ${input.status}`, body: input.note ?? `Supplier confirmation recorded for ${order.purchaseOrderNumber}.`, targetHref: "/retailer/purchasing", targetLabel: "Open Purchasing" });
  return { updated: true, status: input.status } as const;
}

export async function updateRetailerPurchaseOrderStatus(input: { purchaseOrderId: number; status: "submitted" | "preparing" | "dispatched" | "delivered"; note?: string; userId: number }) {
  const db = await getDb();
  if (!db) return { updated: false, status: input.status } as const;
  const rows = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, input.purchaseOrderId)).limit(1);
  if (!rows[0]) throw new Error("Purchase order not found.");
  await db.update(purchaseOrders).set({ status: input.status, ...(input.status === "delivered" ? { receivedAt: new Date(), receivingNote: input.note } : {}) }).where(eq(purchaseOrders.id, input.purchaseOrderId));
  await recordAuditLog({ actorUserId: input.userId, actionType: "purchase_order.status_changed", entityType: "purchase_order", entityId: input.purchaseOrderId, beforeState: { status: rows[0].status }, afterState: { status: input.status }, metadata: { note: input.note } });
  await db.insert(platformNotifications).values({ userId: input.userId, notificationType: "purchase-order-status", title: `${rows[0].purchaseOrderNumber} marked ${input.status}`, body: input.note ?? `Purchase order status updated to ${input.status}.`, targetHref: "/retailer/purchasing", targetLabel: "Open Purchasing" });
  return { updated: true, status: input.status } as const;
}

export async function receiveRetailerPurchaseOrder(input: { purchaseOrderId: number; storeId: number; userId: number; note?: string; lines: { lineId: number; receivedQuantity: number; shortageQuantity: number; damagedQuantity: number }[] }) {
  const db = await getDb();
  if (!db) return { updated: false, acceptedUnits: 0, shortageUnits: 0, damagedUnits: 0 } as const;
  if (!input.lines.length) throw new Error("At least one receiving line is required.");
  return db.transaction(async tx => {
    const orders = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, input.purchaseOrderId)).limit(1);
    const order = orders[0];
    if (!order) throw new Error("Purchase order not found.");
    const dbLines = await tx.select().from(purchaseOrderLines).where(eq(purchaseOrderLines.purchaseOrderId, input.purchaseOrderId));
    let acceptedUnits = 0; let shortageUnits = 0; let damagedUnits = 0;
    for (const received of input.lines) {
      const line = dbLines.find(item => item.id === received.lineId);
      if (!line) throw new Error("Receiving line does not belong to this purchase order.");
      const accepted = Math.max(0, received.receivedQuantity); const shortage = Math.max(0, received.shortageQuantity); const damaged = Math.max(0, received.damagedQuantity);
      if (accepted + shortage + damaged > line.quantity) throw new Error(`Receiving quantities exceed ordered quantity for ${line.productHandle}.`);
      if (accepted < line.receivedQuantity) throw new Error(`Accepted stock for ${line.productHandle} cannot be reduced after posting.`);
      await tx.update(purchaseOrderLines).set({ receivedQuantity: accepted, shortageQuantity: shortage, damagedQuantity: damaged }).where(eq(purchaseOrderLines.id, line.id));
      const acceptedDelta = accepted - line.receivedQuantity;
      if (acceptedDelta > 0) await tx.insert(retailerInventoryBalances).values({ storeId: input.storeId, productHandle: line.productHandle, availableQuantity: acceptedDelta, reorderPoint: 12 }).onDuplicateKeyUpdate({ set: { availableQuantity: sql`${retailerInventoryBalances.availableQuantity} + ${acceptedDelta}`, updatedAt: new Date() } });
      acceptedUnits += acceptedDelta; shortageUnits += shortage; damagedUnits += damaged;
    }
    const totals = dbLines.map(line => { const update = input.lines.find(item => item.lineId === line.id); return { ordered: line.quantity, received: update?.receivedQuantity ?? line.receivedQuantity, shortage: update?.shortageQuantity ?? line.shortageQuantity, damaged: update?.damagedQuantity ?? line.damagedQuantity }; });
    const complete = totals.every(total => total.received + total.shortage + total.damaged >= total.ordered);
    await tx.update(purchaseOrders).set({ status: complete ? "delivered" : "dispatched", receivedAt: complete ? new Date() : null, receivingNote: input.note }).where(eq(purchaseOrders.id, input.purchaseOrderId));
    await tx.insert(platformNotifications).values({ userId: input.userId, notificationType: "purchase-order-receiving", title: `${order.purchaseOrderNumber} receiving recorded`, body: `${acceptedUnits} accepted · ${shortageUnits} short · ${damagedUnits} damaged.`, targetHref: "/retailer/purchasing", targetLabel: "Review receiving" });
    await tx.insert(auditLogs).values({ actorUserId: input.userId, actionType: "inventory.receive_stock", entityType: "purchase_order", entityId: String(input.purchaseOrderId), beforeState: JSON.stringify({ status: order.status }), afterState: JSON.stringify({ status: complete ? "delivered" : "dispatched", acceptedUnits, shortageUnits, damagedUnits }), metadata: JSON.stringify({ storeId: input.storeId, note: input.note }) });
    return { updated: true, acceptedUnits, shortageUnits, damagedUnits, status: complete ? "delivered" as const : "dispatched" as const };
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
  const before = await db.select({ stage: productionBatches.stage, producedQuantity: productionBatches.producedQuantity }).from(productionBatches).where(eq(productionBatches.id, input.id)).limit(1);
  await db.update(productionBatches).set({ stage: input.stage, ...(input.producedQuantity === undefined ? {} : { producedQuantity: input.producedQuantity }), ...(input.stage === "completed" ? { completedAt: new Date() } : {}) }).where(eq(productionBatches.id, input.id));
  await recordAuditLog({ actionType: "production.stage_changed", entityType: "production_batch", entityId: input.id, beforeState: before[0], afterState: { stage: input.stage, producedQuantity: input.producedQuantity } });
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
  if (!db) return "viewer" as const;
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
    await tx.insert(auditLogs).values({ actorUserId: input.cashierUserId, actionType: "sale.completed", entityType: "pos_transaction", entityId: String(transaction.id), afterState: JSON.stringify({ orderReference, totalMinor, paymentMethod: input.paymentMethod, quantity }), metadata: JSON.stringify({ storeId: input.storeId, customerId: input.customerId }) });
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

export async function refundRetailerPosSale(input: { transactionId: number; reason: string; actorUserId: number; lines: { productHandle: string; quantity: number }[] }) {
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
    await tx.insert(auditLogs).values({ actorUserId: input.actorUserId, actorRole: "retailer", actionType: "payment.refund", entityType: "pos_transaction", entityId: String(input.transactionId), afterState: JSON.stringify({ refundedMinor, lineCount: input.lines.length }), metadata: JSON.stringify({ reason: input.reason, storeId: transaction.storeId }) });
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


export async function listRetailerStoreOffers(storeId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    offerId: storeProductOffers.id,
    storeId: storeProductOffers.storeId,
    skuId: storeProductOffers.skuId,
    productHandle: storeProductOffers.productHandle,
    title: commerceProducts.title,
    brand: commerceProducts.vendor,
    category: productCategories.name,
    skuCode: productSkus.skuCode,
    packSize: productSkus.packSize,
    mrpMinor: productSkus.mrpMinor,
    sellingPriceMinor: storeProductOffers.sellingPriceMinor,
    status: storeProductOffers.status,
    lifecycle: productSkus.lifecycle,
    updatedAt: storeProductOffers.updatedAt,
  }).from(storeProductOffers)
    .innerJoin(productSkus, eq(productSkus.id, storeProductOffers.skuId))
    .innerJoin(commerceProducts, eq(commerceProducts.handle, storeProductOffers.productHandle))
    .leftJoin(productCategories, eq(productCategories.id, productSkus.categoryId))
    .where(eq(storeProductOffers.storeId, storeId))
    .orderBy(desc(storeProductOffers.updatedAt))
    .limit(500);
}

export async function saveRetailerStoreOffer(input: {
  storeId: number;
  retailerCompanyId: number;
  skuId: number;
  sellingPriceMinor: number;
  status: "draft" | "published" | "paused";
  actorUserId: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Live catalogue database is unavailable.");
  const skuRows = await db.select({
    skuId: productSkus.id,
    productHandle: productSkus.productHandle,
    lifecycle: productSkus.lifecycle,
  }).from(productSkus)
    .innerJoin(retailerAssortments, and(
      eq(retailerAssortments.productHandle, productSkus.productHandle),
      eq(retailerAssortments.retailerCompanyId, input.retailerCompanyId),
    ))
    .where(and(
      eq(productSkus.id, input.skuId),
      inArray(retailerAssortments.status, ["selected", "active"]),
      inArray(productSkus.lifecycle, ["active", "out_of_stock"]),
    ))
    .limit(1);
  const sku = skuRows[0];
  if (!sku) throw new Error("Choose an active SKU from your retailer assortment before setting its store price.");
  if (!Number.isSafeInteger(input.sellingPriceMinor) || input.sellingPriceMinor < 0) {
    throw new Error("Selling price must be a non-negative integer in paise.");
  }
  await db.insert(storeProductOffers).values({
    storeId: input.storeId,
    skuId: input.skuId,
    productHandle: sku.productHandle,
    sellingPriceMinor: input.sellingPriceMinor,
    status: input.status,
  }).onDuplicateKeyUpdate({
    set: {
      productHandle: sku.productHandle,
      sellingPriceMinor: input.sellingPriceMinor,
      status: input.status,
      updatedAt: new Date(),
    },
  });
  await recordAuditLog({
    actorUserId: input.actorUserId,
    actorRole: "retailer",
    actionType: "catalogue.store_offer_saved",
    entityType: "store_product_offer",
    entityId: `${input.storeId}:${input.skuId}`,
    afterState: { skuId: input.skuId, sellingPriceMinor: input.sellingPriceMinor, status: input.status },
    metadata: { storeId: input.storeId, retailerCompanyId: input.retailerCompanyId },
  });
  return { saved: true, skuId: input.skuId, status: input.status };
}

export async function listMarketplaceStoreCatalog(storeId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    storeId: stores.id,
    storeName: stores.name,
    city: stores.city,
    area: stores.area,
    skuId: productSkus.id,
    productHandle: storeProductOffers.productHandle,
    title: commerceProducts.title,
    brand: commerceProducts.vendor,
    category: productCategories.name,
    skuCode: productSkus.skuCode,
    packSize: productSkus.packSize,
    mrpMinor: productSkus.mrpMinor,
    sellingPriceMinor: storeProductOffers.sellingPriceMinor,
    merchandisingBadge: productSkus.merchandisingBadge,
    inStock: sql<boolean>`case when ${retailerInventoryBalances.availableQuantity} > 0 then true else false end`,
  }).from(storeProductOffers)
    .innerJoin(stores, eq(stores.id, storeProductOffers.storeId))
    .innerJoin(companies, eq(companies.id, stores.companyId))
    .innerJoin(productSkus, eq(productSkus.id, storeProductOffers.skuId))
    .innerJoin(commerceProducts, eq(commerceProducts.handle, storeProductOffers.productHandle))
    .innerJoin(retailerInventoryBalances, and(
      eq(retailerInventoryBalances.storeId, stores.id),
      eq(retailerInventoryBalances.productHandle, storeProductOffers.productHandle),
    ))
    .innerJoin(retailerAssortments, and(
      eq(retailerAssortments.retailerCompanyId, stores.companyId),
      eq(retailerAssortments.productHandle, storeProductOffers.productHandle),
    ))
    .leftJoin(productCategories, eq(productCategories.id, productSkus.categoryId))
    .where(and(
      eq(stores.id, storeId),
      eq(stores.status, "active"),
      eq(companies.status, "active"),
      eq(companies.companyType, "retailer"),
      eq(storeProductOffers.status, "published"),
      eq(productSkus.lifecycle, "active"),
      inArray(retailerAssortments.status, ["selected", "active"]),
      sql`${retailerInventoryBalances.availableQuantity} > 0`,
    ))
    .orderBy(commerceProducts.title, productSkus.packSize)
    .limit(500);
}


export async function listActiveMarketplaceStores() {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    storeId: stores.id,
    storeName: stores.name,
    city: stores.city,
    area: stores.area,
    address: stores.address,
    openingHours: stores.openingHours,
    deliveryRadiusKm: stores.deliveryRadiusKm,
    status: stores.status,
  }).from(stores)
    .innerJoin(companies, eq(companies.id, stores.companyId))
    .where(and(
      eq(stores.status, "active"),
      eq(companies.status, "active"),
      eq(companies.companyType, "retailer"),
    ))
    .orderBy(stores.city, stores.area, stores.name)
    .limit(100);
}


/**
 * Native multi-store customer cart.
 * Customer identity always comes from the authenticated userId; browser cart IDs and prices are never accepted.
 */
async function assertCustomerAccount(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Customer commerce database is unavailable.");
  const profile = await db.select({ userId: platformProfiles.userId })
    .from(platformProfiles)
    .where(and(eq(platformProfiles.userId, userId), eq(platformProfiles.platformRole, "customer")))
    .limit(1);
  if (!profile[0]) throw new Error("An active Lokli customer account is required to use the cart.");
  return db;
}

async function getOrCreateCustomerCart(userId: number) {
  const db = await assertCustomerAccount(userId);
  await db.insert(customerCarts).values({ customerUserId: userId, status: "active" })
    .onDuplicateKeyUpdate({ set: { updatedAt: new Date() } });
  const rows = await db.select({ id: customerCarts.id, status: customerCarts.status })
    .from(customerCarts)
    .where(eq(customerCarts.customerUserId, userId))
    .limit(1);
  if (!rows[0] || rows[0].status !== "active") throw new Error("Your cart is not active.");
  return { db, cartId: rows[0].id };
}

export async function getNativeCustomerCart(userId: number) {
  const db = await assertCustomerAccount(userId);
  const carts = await db.select({ id: customerCarts.id, status: customerCarts.status })
    .from(customerCarts)
    .where(eq(customerCarts.customerUserId, userId))
    .limit(1);
  if (!carts[0]) return { stores: [], totalMinor: 0, currencyCode: "INR" as const };
  const groups = await db.select({
    cartStoreId: customerCartStores.id,
    storeId: stores.id,
    storeName: stores.name,
    city: stores.city,
    area: stores.area,
  }).from(customerCartStores)
    .innerJoin(stores, eq(stores.id, customerCartStores.storeId))
    .where(and(eq(customerCartStores.cartId, carts[0].id), eq(customerCartStores.status, "active")));
  const result = [];
  let totalMinor = 0;
  for (const group of groups) {
    const lines = await db.select({
      lineId: customerCartLines.id,
      skuId: productSkus.id,
      productHandle: productSkus.productHandle,
      title: commerceProducts.title,
      brand: commerceProducts.vendor,
      packSize: productSkus.packSize,
      quantity: customerCartLines.quantity,
      sellingPriceMinor: storeProductOffers.sellingPriceMinor,
      inStock: sql<boolean>`case when ${retailerInventoryBalances.availableQuantity} >= ${customerCartLines.quantity} then true else false end`,
    }).from(customerCartLines)
      .innerJoin(storeProductOffers, and(eq(storeProductOffers.id, customerCartLines.offerId), eq(storeProductOffers.storeId, group.storeId), eq(storeProductOffers.skuId, customerCartLines.skuId), eq(storeProductOffers.status, "published")))
      .innerJoin(productSkus, and(eq(productSkus.id, customerCartLines.skuId), eq(productSkus.lifecycle, "active")))
      .innerJoin(commerceProducts, eq(commerceProducts.handle, productSkus.productHandle))
      .innerJoin(retailerInventoryBalances, and(eq(retailerInventoryBalances.storeId, group.storeId), eq(retailerInventoryBalances.productHandle, productSkus.productHandle)))
      .where(and(eq(customerCartLines.cartStoreId, group.cartStoreId), eq(customerCartLines.storeId, group.storeId)));
    const subtotalMinor = lines.reduce((sum, line) => sum + Number(line.sellingPriceMinor) * Number(line.quantity), 0);
    totalMinor += subtotalMinor;
    result.push({ storeId: group.storeId, storeName: group.storeName, city: group.city, area: group.area, subtotalMinor, lines });
  }
  return { stores: result, totalMinor, currencyCode: "INR" as const };
}

export async function addNativeCustomerCartItem(input: { userId: number; storeId: number; skuId: number; quantity: number }) {
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 99) throw new Error("Quantity must be between 1 and 99.");
  const { db, cartId } = await getOrCreateCustomerCart(input.userId);
  const offers = await db.select({
    offerId: storeProductOffers.id,
    productHandle: productSkus.productHandle,
    sellingPriceMinor: storeProductOffers.sellingPriceMinor,
    availableQuantity: retailerInventoryBalances.availableQuantity,
  }).from(storeProductOffers)
    .innerJoin(stores, eq(stores.id, storeProductOffers.storeId))
    .innerJoin(companies, eq(companies.id, stores.companyId))
    .innerJoin(productSkus, eq(productSkus.id, storeProductOffers.skuId))
    .innerJoin(retailerInventoryBalances, and(eq(retailerInventoryBalances.storeId, stores.id), eq(retailerInventoryBalances.productHandle, productSkus.productHandle)))
    .innerJoin(retailerAssortments, and(eq(retailerAssortments.retailerCompanyId, stores.companyId), eq(retailerAssortments.productHandle, productSkus.productHandle)))
    .where(and(
      eq(stores.id, input.storeId), eq(stores.status, "active"), eq(companies.status, "active"),
      eq(companies.companyType, "retailer"), eq(storeProductOffers.skuId, input.skuId),
      eq(storeProductOffers.status, "published"), eq(productSkus.lifecycle, "active"),
      inArray(retailerAssortments.status, ["selected", "active"]),
      sql`${retailerInventoryBalances.availableQuantity} > 0`,
    )).limit(1);
  const offer = offers[0];
  if (!offer) throw new Error("This product is not currently available from the selected store.");
  await db.insert(customerCartStores).values({ cartId, storeId: input.storeId, status: "active" })
    .onDuplicateKeyUpdate({ set: { status: "active", updatedAt: new Date() } });
  const groupRows = await db.select({ id: customerCartStores.id }).from(customerCartStores)
    .where(and(eq(customerCartStores.cartId, cartId), eq(customerCartStores.storeId, input.storeId), eq(customerCartStores.status, "active"))).limit(1);
  const group = groupRows[0];
  if (!group) throw new Error("Could not create the selected store basket.");
  const existing = await db.select({ quantity: customerCartLines.quantity }).from(customerCartLines)
    .where(and(eq(customerCartLines.cartStoreId, group.id), eq(customerCartLines.skuId, input.skuId), eq(customerCartLines.storeId, input.storeId))).limit(1);
  const nextQuantity = Number(existing[0]?.quantity ?? 0) + input.quantity;
  if (nextQuantity > Number(offer.availableQuantity)) throw new Error("The selected store does not have enough stock for that quantity.");
  await db.insert(customerCartLines).values({
    cartStoreId: group.id, storeId: input.storeId, skuId: input.skuId, offerId: offer.offerId, quantity: input.quantity,
  }).onDuplicateKeyUpdate({
    set: { quantity: sql`${customerCartLines.quantity} + ${input.quantity}`, offerId: offer.offerId, updatedAt: new Date() },
  });
  return getNativeCustomerCart(input.userId);
}

export async function setNativeCustomerCartItemQuantity(input: { userId: number; lineId: number; quantity: number }) {
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 99) throw new Error("Quantity must be between 1 and 99.");
  const db = await assertCustomerAccount(input.userId);
  const rows = await db.select({
    lineId: customerCartLines.id, cartId: customerCartStores.cartId, storeId: customerCartLines.storeId,
    skuId: customerCartLines.skuId, productHandle: productSkus.productHandle, availableQuantity: retailerInventoryBalances.availableQuantity,
    offerId: storeProductOffers.id,
  }).from(customerCartLines)
    .innerJoin(customerCartStores, eq(customerCartStores.id, customerCartLines.cartStoreId))
    .innerJoin(customerCarts, eq(customerCarts.id, customerCartStores.cartId))
    .innerJoin(storeProductOffers, and(eq(storeProductOffers.id, customerCartLines.offerId), eq(storeProductOffers.status, "published"), eq(storeProductOffers.storeId, customerCartLines.storeId), eq(storeProductOffers.skuId, customerCartLines.skuId)))
    .innerJoin(productSkus, and(eq(productSkus.id, customerCartLines.skuId), eq(productSkus.lifecycle, "active")))
    .innerJoin(retailerInventoryBalances, and(eq(retailerInventoryBalances.storeId, customerCartLines.storeId), eq(retailerInventoryBalances.productHandle, productSkus.productHandle)))
    .where(and(eq(customerCartLines.id, input.lineId), eq(customerCarts.customerUserId, input.userId), eq(customerCarts.status, "active"), eq(customerCartStores.status, "active"))).limit(1);
  const line = rows[0];
  if (!line) throw new Error("Cart item not found.");
  if (input.quantity > Number(line.availableQuantity)) throw new Error("The selected store does not have enough stock for that quantity.");
  await db.update(customerCartLines).set({ quantity: input.quantity, updatedAt: new Date() }).where(and(eq(customerCartLines.id, input.lineId), eq(customerCartLines.storeId, line.storeId)));
  return getNativeCustomerCart(input.userId);
}

export async function removeNativeCustomerCartItem(input: { userId: number; lineId: number }) {
  const db = await assertCustomerAccount(input.userId);
  const owned = await db.select({ lineId: customerCartLines.id }).from(customerCartLines)
    .innerJoin(customerCartStores, eq(customerCartStores.id, customerCartLines.cartStoreId))
    .innerJoin(customerCarts, eq(customerCarts.id, customerCartStores.cartId))
    .where(and(eq(customerCartLines.id, input.lineId), eq(customerCarts.customerUserId, input.userId), eq(customerCarts.status, "active"))).limit(1);
  if (!owned[0]) throw new Error("Cart item not found.");
  await db.delete(customerCartLines).where(eq(customerCartLines.id, input.lineId));
  return getNativeCustomerCart(input.userId);
}
