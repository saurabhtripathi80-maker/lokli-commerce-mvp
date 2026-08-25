import { int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export const commerceProducts = mysqlTable("commerceProducts", {
  id: int("id").autoincrement().primaryKey(),
  shopifyProductId: varchar("shopifyProductId", { length: 128 }).notNull().unique(),
  handle: varchar("handle", { length: 128 }).notNull().unique(),
  title: varchar("title", { length: 255 }).notNull(),
  vendor: varchar("vendor", { length: 255 }),
  productType: varchar("productType", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const inventorySignals = mysqlTable("inventorySignals", {
  id: int("id").autoincrement().primaryKey(),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  ownerRole: mysqlEnum("ownerRole", ["manufacturer", "retailer"]).notNull(),
  availableQuantity: int("availableQuantity").notNull().default(0),
  incomingQuantity: int("incomingQuantity").notNull().default(0),
  reorderPoint: int("reorderPoint").notNull().default(0),
  status: mysqlEnum("status", ["healthy", "watch", "reorder", "critical"]).notNull().default("healthy"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const commerceOrders = mysqlTable("commerceOrders", {
  id: int("id").autoincrement().primaryKey(),
  shopifyOrderId: varchar("shopifyOrderId", { length: 128 }).unique(),
  orderReference: varchar("orderReference", { length: 64 }).notNull().unique(),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  quantity: int("quantity").notNull().default(1),
  amountMinor: int("amountMinor").notNull().default(0),
  currencyCode: varchar("currencyCode", { length: 3 }).notNull().default("USD"),
  orderStatus: mysqlEnum("orderStatus", ["received", "confirmed", "picking", "in_transit", "delivered", "cancelled"]).notNull().default("received"),
  paymentStatus: mysqlEnum("paymentStatus", ["pending", "authorized", "paid", "refunded", "failed"]).notNull().default("pending"),
  deliveryStatus: mysqlEnum("deliveryStatus", ["pending", "preparing", "in_transit", "delivered", "exception"]).notNull().default("pending"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const paymentEvents = mysqlTable("paymentEvents", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("orderId").notNull(),
  status: mysqlEnum("status", ["pending", "authorized", "paid", "refunded", "failed"]).notNull(),
  amountMinor: int("amountMinor").notNull(),
  currencyCode: varchar("currencyCode", { length: 3 }).notNull().default("USD"),
  occurredAt: timestamp("occurredAt").defaultNow().notNull(),
});

export const deliveryEvents = mysqlTable("deliveryEvents", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("orderId").notNull(),
  status: mysqlEnum("status", ["pending", "preparing", "in_transit", "delivered", "exception"]).notNull(),
  trackingReference: varchar("trackingReference", { length: 128 }),
  note: text("note"),
  occurredAt: timestamp("occurredAt").defaultNow().notNull(),
});

export const demandEvents = mysqlTable("demandEvents", {
  id: int("id").autoincrement().primaryKey(),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  eventType: mysqlEnum("eventType", ["catalog_view", "cart_add", "checkout_handoff"]).notNull(),
  quantity: int("quantity").notNull().default(1),
  source: mysqlEnum("source", ["customer", "retailer", "manufacturer"]).notNull().default("customer"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const networkOrganizations = mysqlTable("networkOrganizations", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  networkRole: mysqlEnum("networkRole", ["manufacturer", "retailer"]).notNull(),
  shopifyLocationId: varchar("shopifyLocationId", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const workspaceMemberships = mysqlTable("workspaceMemberships", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  organizationId: int("organizationId").notNull(),
  workspaceRole: mysqlEnum("workspaceRole", ["manufacturer_manager", "retailer_manager", "viewer"]).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
