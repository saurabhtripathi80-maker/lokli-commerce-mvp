import { index, int, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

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
  /** Legacy compatibility key: Manus openId or a server-generated Supabase bridge key. Unique per user. */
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
  supplierCompanyId: int("supplierCompanyId").notNull().default(1),
  supplierMoq: int("supplierMoq").notNull().default(1),
  supplierLeadTimeDays: int("supplierLeadTimeDays").notNull().default(2),
  supplierName: varchar("supplierName", { length: 255 }),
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
  workspaceRole: mysqlEnum("workspaceRole", ["manufacturer_manager", "retailer_owner", "retailer_manager", "retailer_cashier", "retailer_stock", "viewer"]).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const platformProfiles = mysqlTable("platformProfiles", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  platformRole: mysqlEnum("platformRole", ["manufacturer", "retailer", "customer", "admin"]).notNull(),
  companyId: int("companyId"),
  storeId: int("storeId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const companies = mysqlTable("companies", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  companyType: mysqlEnum("companyType", ["manufacturer", "brand", "retailer", "distributor"]).notNull(),
  gstin: varchar("gstin", { length: 32 }),
  phone: varchar("phone", { length: 32 }),
  city: varchar("city", { length: 128 }),
  status: mysqlEnum("status", ["pending", "active", "suspended"]).notNull().default("pending"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const stores = mysqlTable("stores", {
  id: int("id").autoincrement().primaryKey(),
  companyId: int("companyId").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  address: text("address"),
  city: varchar("city", { length: 128 }).notNull(),
  area: varchar("area", { length: 128 }),
  openingHours: varchar("openingHours", { length: 128 }),
  deliveryRadiusKm: int("deliveryRadiusKm").default(0),
  status: mysqlEnum("status", ["active", "closed", "suspended"]).notNull().default("active"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const productCategories = mysqlTable("productCategories", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  slug: varchar("slug", { length: 128 }).notNull().unique(),
  parentCategoryId: int("parentCategoryId"),
  imageUrl: text("imageUrl"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const productSkus = mysqlTable("productSkus", {
  id: int("id").autoincrement().primaryKey(),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  categoryId: int("categoryId"),
  skuCode: varchar("skuCode", { length: 64 }).notNull().unique(),
  packSize: varchar("packSize", { length: 64 }),
  mrpMinor: int("mrpMinor").notNull().default(0),
  purchasePriceMinor: int("purchasePriceMinor").notNull().default(0),
  sellingPriceMinor: int("sellingPriceMinor").notNull().default(0),
  wholesalePriceMinor: int("wholesalePriceMinor").notNull().default(0),
  moq: int("moq").notNull().default(1),
  gstRate: int("gstRate").notNull().default(0),
  barcode: varchar("barcode", { length: 128 }),
  lifecycle: mysqlEnum("lifecycle", ["draft", "active", "out_of_stock", "discontinued"]).notNull().default("draft"),
  merchandisingBadge: varchar("merchandisingBadge", { length: 32 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const retailerAssortments = mysqlTable("retailerAssortments", {
  id: int("id").autoincrement().primaryKey(),
  retailerCompanyId: int("retailerCompanyId").notNull(),
  skuId: int("skuId"),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  status: mysqlEnum("status", ["selected", "active", "removed"]).notNull().default("selected"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({
  retailerProductUnique: uniqueIndex("retailer_assortments_retailer_product_idx").on(table.retailerCompanyId, table.productHandle),
}));

export const storeProductOffers = mysqlTable("storeProductOffers", {
  id: int("id").autoincrement().primaryKey(),
  storeId: int("storeId").notNull(),
  skuId: int("skuId").notNull(),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  sellingPriceMinor: int("sellingPriceMinor").notNull(),
  status: mysqlEnum("status", ["draft", "published", "paused"]).notNull().default("draft"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({
  storeSkuUnique: uniqueIndex("store_product_offer_store_sku_unique").on(table.storeId, table.skuId),
}));


export const nativeCheckoutGroups = mysqlTable("nativeCheckoutGroups", {
  id: int("id").autoincrement().primaryKey(),
  checkoutReference: varchar("checkoutReference", { length: 64 }).notNull().unique(),
  customerUserId: int("customerUserId").notNull(),
  idempotencyKey: varchar("idempotencyKey", { length: 128 }).notNull(),
  status: mysqlEnum("status", ["placed", "cancelled"]).notNull().default("placed"),
  customerName: varchar("customerName", { length: 160 }).notNull(),
  customerPhone: varchar("customerPhone", { length: 32 }).notNull(),
  deliveryAddress: text("deliveryAddress").notNull(),
  subtotalMinor: int("subtotalMinor").notNull(),
  totalMinor: int("totalMinor").notNull(),
  currencyCode: varchar("currencyCode", { length: 3 }).notNull().default("INR"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({
  customerIdempotencyUnique: uniqueIndex("native_checkout_customer_idempotency_unique").on(table.customerUserId, table.idempotencyKey),
  customerCreatedIdx: index("native_checkout_customer_created_idx").on(table.customerUserId, table.createdAt),
}));

export const nativeStoreOrders = mysqlTable("nativeStoreOrders", {
  id: int("id").autoincrement().primaryKey(),
  orderReference: varchar("orderReference", { length: 64 }).notNull().unique(),
  checkoutGroupId: int("checkoutGroupId").notNull(),
  customerUserId: int("customerUserId").notNull(),
  storeId: int("storeId").notNull(),
  orderStatus: mysqlEnum("orderStatus", ["placed", "accepted", "rejected", "preparing", "ready_for_pickup", "out_for_delivery", "delivered", "cancelled"]).notNull().default("placed"),
  paymentMethod: mysqlEnum("paymentMethod", ["cod", "online"]).notNull().default("cod"),
  paymentStatus: mysqlEnum("paymentStatus", ["pending", "paid", "failed", "refunded"]).notNull().default("pending"),
  subtotalMinor: int("subtotalMinor").notNull(),
  deliveryFeeMinor: int("deliveryFeeMinor").notNull().default(0),
  totalMinor: int("totalMinor").notNull(),
  currencyCode: varchar("currencyCode", { length: 3 }).notNull().default("INR"),
  customerName: varchar("customerName", { length: 160 }).notNull(),
  customerPhone: varchar("customerPhone", { length: 32 }).notNull(),
  deliveryAddress: text("deliveryAddress").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({
  checkoutStoreUnique: uniqueIndex("native_store_order_checkout_store_unique").on(table.checkoutGroupId, table.storeId),
  retailerOrdersIdx: index("native_store_order_store_created_idx").on(table.storeId, table.createdAt),
  customerOrdersIdx: index("native_store_order_customer_created_idx").on(table.customerUserId, table.createdAt),
}));

export const nativeStoreOrderLines = mysqlTable("nativeStoreOrderLines", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("orderId").notNull(),
  storeId: int("storeId").notNull(),
  skuId: int("skuId").notNull(),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  productTitle: varchar("productTitle", { length: 255 }).notNull(),
  brand: varchar("brand", { length: 255 }),
  packSize: varchar("packSize", { length: 64 }),
  quantity: int("quantity").notNull(),
  unitPriceMinor: int("unitPriceMinor").notNull(),
  lineTotalMinor: int("lineTotalMinor").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({
  orderLinesIdx: index("native_store_order_lines_order_idx").on(table.orderId),
  storeLinesIdx: index("native_store_order_lines_store_idx").on(table.storeId, table.orderId),
}));

export const customerCarts = mysqlTable("customerCarts", {
  id: int("id").autoincrement().primaryKey(),
  customerUserId: int("customerUserId").notNull(),
  status: mysqlEnum("status", ["active", "checked_out", "abandoned"]).notNull().default("active"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({
  customerUnique: uniqueIndex("customer_cart_customer_unique").on(table.customerUserId),
}));

export const customerCartStores = mysqlTable("customerCartStores", {
  id: int("id").autoincrement().primaryKey(),
  cartId: int("cartId").notNull(),
  storeId: int("storeId").notNull(),
  status: mysqlEnum("status", ["active", "checked_out", "removed"]).notNull().default("active"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({
  cartStoreUnique: uniqueIndex("customer_cart_store_unique").on(table.cartId, table.storeId),
}));

export const customerCartLines = mysqlTable("customerCartLines", {
  id: int("id").autoincrement().primaryKey(),
  cartStoreId: int("cartStoreId").notNull(),
  storeId: int("storeId").notNull(),
  skuId: int("skuId").notNull(),
  offerId: int("offerId").notNull(),
  quantity: int("quantity").notNull().default(1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({
  cartStoreSkuUnique: uniqueIndex("customer_cart_store_sku_unique").on(table.cartStoreId, table.skuId),
}));


export const retailCustomers = mysqlTable("retailCustomers", {
  id: int("id").autoincrement().primaryKey(),
  storeId: int("storeId").notNull(),
  /** Authenticated customer account linked by an admin/verified onboarding flow. */
  customerUserId: int("customerUserId").unique(),
  name: varchar("name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 32 }).notNull(),
  address: text("address"),
  creditLimitMinor: int("creditLimitMinor").notNull().default(0),
  outstandingMinor: int("outstandingMinor").notNull().default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const supplierCatalog = mysqlTable("supplierCatalog", {
  id: int("id").autoincrement().primaryKey(),
  supplierCompanyId: int("supplierCompanyId").notNull(),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  skuId: int("skuId"),
  unitPriceMinor: int("unitPriceMinor").notNull().default(0),
  moq: int("moq").notNull().default(1),
  leadTimeDays: int("leadTimeDays").notNull().default(2),
  active: int("active").notNull().default(1),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({ supplierProductIdx: uniqueIndex("supplier_catalog_supplier_product_idx").on(table.supplierCompanyId, table.productHandle) }));

export const purchaseOrders = mysqlTable("purchaseOrders", {
  id: int("id").autoincrement().primaryKey(),
  purchaseOrderNumber: varchar("purchaseOrderNumber", { length: 64 }).notNull().unique(),
  retailerCompanyId: int("retailerCompanyId").notNull(),
  supplierCompanyId: int("supplierCompanyId").notNull(),
  status: mysqlEnum("status", ["draft", "submitted", "approved", "modified", "rejected", "preparing", "dispatched", "delivered", "invoiced", "paid"]).notNull().default("draft"),
  confirmationStatus: mysqlEnum("confirmationStatus", ["pending", "confirmed", "rejected"]).notNull().default("pending"),
  confirmationNote: varchar("confirmationNote", { length: 255 }),
  confirmedAt: timestamp("confirmedAt"),
  receivedAt: timestamp("receivedAt"),
  receivingNote: varchar("receivingNote", { length: 255 }),
  subtotalMinor: int("subtotalMinor").notNull().default(0),
  taxMinor: int("taxMinor").notNull().default(0),
  totalMinor: int("totalMinor").notNull().default(0),
  currencyCode: varchar("currencyCode", { length: 3 }).notNull().default("INR"),
  expectedAt: timestamp("expectedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const purchaseOrderLines = mysqlTable("purchaseOrderLines", {
  id: int("id").autoincrement().primaryKey(),
  purchaseOrderId: int("purchaseOrderId").notNull(),
  skuId: int("skuId"),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  quantity: int("quantity").notNull(),
  unitPriceMinor: int("unitPriceMinor").notNull(),
  receivedQuantity: int("receivedQuantity").notNull().default(0),
  shortageQuantity: int("shortageQuantity").notNull().default(0),
  damagedQuantity: int("damagedQuantity").notNull().default(0),
});

export const retailOffers = mysqlTable("retailOffers", {
  id: int("id").autoincrement().primaryKey(),
  companyId: int("companyId").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  offerType: mysqlEnum("offerType", ["percentage", "fixed", "bulk", "group_buying", "coupon", "loyalty", "store_credit", "festival"]).notNull(),
  productHandle: varchar("productHandle", { length: 128 }),
  discountValue: int("discountValue").notNull().default(0),
  minQuantity: int("minQuantity").notNull().default(1),
  startsAt: timestamp("startsAt"),
  endsAt: timestamp("endsAt"),
  status: mysqlEnum("status", ["draft", "active", "expired", "paused"]).notNull().default("draft"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const loyaltyAccounts = mysqlTable("loyaltyAccounts", {
  id: int("id").autoincrement().primaryKey(),
  customerId: int("customerId").notNull().unique(),
  points: int("points").notNull().default(0),
  tier: mysqlEnum("tier", ["member", "silver", "gold", "platinum"]).notNull().default("member"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const ledgerEntries = mysqlTable("ledgerEntries", {
  id: int("id").autoincrement().primaryKey(),
  storeId: int("storeId").notNull(),
  customerId: int("customerId"),
  supplierCompanyId: int("supplierCompanyId"),
  entryType: mysqlEnum("entryType", ["customer_credit", "customer_payment", "supplier_bill", "supplier_payment"]).notNull(),
  amountMinor: int("amountMinor").notNull(),
  dueAt: timestamp("dueAt"),
  status: mysqlEnum("status", ["open", "overdue", "settled"]).notNull().default("open"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const platformNotifications = mysqlTable("platformNotifications", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  notificationType: varchar("notificationType", { length: 64 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  body: text("body"),
  targetHref: varchar("targetHref", { length: 255 }),
  targetLabel: varchar("targetLabel", { length: 128 }),
  isRead: int("isRead").notNull().default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const posSessions = mysqlTable("posSessions", {
  id: int("id").autoincrement().primaryKey(),
  storeId: int("storeId").notNull(),
  cashierUserId: int("cashierUserId").notNull(),
  terminalName: varchar("terminalName", { length: 64 }),
  openedAt: timestamp("openedAt").defaultNow().notNull(),
  closedAt: timestamp("closedAt"),
  openingFloatMinor: int("openingFloatMinor").notNull().default(0),
  closingTotalMinor: int("closingTotalMinor").notNull().default(0),
});

export const posTransactions = mysqlTable("posTransactions", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("sessionId").notNull(),
  orderId: int("orderId"),
  customerId: int("customerId"),
  paymentMethod: mysqlEnum("paymentMethod", ["cash", "upi", "card", "credit", "split"]).notNull(),
  subtotalMinor: int("subtotalMinor").notNull(),
  discountMinor: int("discountMinor").notNull().default(0),
  taxMinor: int("taxMinor").notNull().default(0),
  totalMinor: int("totalMinor").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const posTransactionLines = mysqlTable("posTransactionLines", {
  id: int("id").autoincrement().primaryKey(),
  transactionId: int("transactionId").notNull(),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  displayName: varchar("displayName", { length: 255 }),
  description: varchar("description", { length: 255 }),
  quantity: int("quantity").notNull(),
  refundedQuantity: int("refundedQuantity").notNull().default(0),
  unitPriceMinor: int("unitPriceMinor").notNull(),
});

export const retailerInventoryBalances = mysqlTable("retailerInventoryBalances", {
  id: int("id").autoincrement().primaryKey(),
  storeId: int("storeId").notNull(),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  availableQuantity: int("availableQuantity").notNull().default(0),
  reorderPoint: int("reorderPoint").notNull().default(12),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({ storeProductIdx: uniqueIndex("retailer_inventory_store_product_idx").on(table.storeId, table.productHandle) }));

export const posRefunds = mysqlTable("posRefunds", {
  id: int("id").autoincrement().primaryKey(),
  transactionId: int("transactionId").notNull(),
  orderId: int("orderId"),
  status: mysqlEnum("status", ["requested", "completed", "rejected"]).notNull().default("requested"),
  reason: varchar("reason", { length: 255 }).notNull(),
  amountMinor: int("amountMinor").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const analyticsSnapshots = mysqlTable("analyticsSnapshots", {
  id: int("id").autoincrement().primaryKey(),
  companyId: int("companyId"),
  storeId: int("storeId"),
  metricScope: mysqlEnum("metricScope", ["retailer", "manufacturer", "platform", "demand"]).notNull(),
  metricName: varchar("metricName", { length: 128 }).notNull(),
  metricValue: int("metricValue").notNull(),
  periodStart: timestamp("periodStart").notNull(),
  periodEnd: timestamp("periodEnd").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const walletAccounts = mysqlTable("walletAccounts", {
  id: int("id").autoincrement().primaryKey(),
  customerId: int("customerId").notNull().unique(),
  balanceMinor: int("balanceMinor").notNull().default(0),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const walletTransactions = mysqlTable("walletTransactions", {
  id: int("id").autoincrement().primaryKey(),
  walletAccountId: int("walletAccountId").notNull(),
  transactionType: mysqlEnum("transactionType", ["credit", "debit", "refund", "offer"]).notNull(),
  amountMinor: int("amountMinor").notNull(),
  reference: varchar("reference", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const supportTickets = mysqlTable("supportTickets", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  orderId: int("orderId"),
  ticketType: mysqlEnum("ticketType", ["order", "payment", "delivery", "product", "account"]).notNull(),
  status: mysqlEnum("status", ["open", "in_progress", "resolved", "closed"]).notNull().default("open"),
  priority: mysqlEnum("priority", ["low", "normal", "high", "urgent"]).notNull().default("normal"),
  subject: varchar("subject", { length: 255 }).notNull(),
  detail: text("detail"),
  assignedAgentId: int("assignedAgentId"),
  slaDueAt: timestamp("slaDueAt"),
  timeline: text("timeline"),
  resolution: text("resolution"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const auditLogs = mysqlTable("auditLogs", {
  id: int("id").autoincrement().primaryKey(),
  actorUserId: int("actorUserId"),
  actorRole: varchar("actorRole", { length: 64 }),
  actionType: varchar("actionType", { length: 128 }).notNull(),
  entityType: varchar("entityType", { length: 64 }).notNull(),
  entityId: varchar("entityId", { length: 128 }).notNull(),
  beforeState: text("beforeState"),
  afterState: text("afterState"),
  metadata: text("metadata"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const aiSignalOutcomes = mysqlTable("aiSignalOutcomes", {
  id: int("id").autoincrement().primaryKey(),
  signalType: varchar("signalType", { length: 64 }).notNull(),
  entityType: varchar("entityType", { length: 64 }).notNull(),
  entityId: varchar("entityId", { length: 128 }).notNull(),
  modelName: varchar("modelName", { length: 128 }).notNull(),
  modelVersion: varchar("modelVersion", { length: 64 }),
  confidenceScore: int("confidenceScore").notNull().default(0),
  freshnessAt: timestamp("freshnessAt").notNull(),
  recommendation: text("recommendation"),
  outcome: varchar("outcome", { length: 64 }),
  outcomeValue: int("outcomeValue"),
  measuredAt: timestamp("measuredAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const operationsNodes = mysqlTable("operationsNodes", {
  id: int("id").autoincrement().primaryKey(),
  companyId: int("companyId").notNull(),
  nodeType: mysqlEnum("nodeType", ["manufacturing", "distribution", "retail", "crossdock"]).notNull(),
  nodeName: varchar("nodeName", { length: 128 }).notNull(),
  healthStatus: mysqlEnum("healthStatus", ["optimal", "peak", "critical", "offline"]).notNull().default("optimal"),
  capacityPercent: int("capacityPercent").notNull().default(0),
  lastSyncAt: timestamp("lastSyncAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const smartDispatches = mysqlTable("smartDispatches", {
  id: int("id").autoincrement().primaryKey(),
  originNodeId: int("originNodeId").notNull(),
  destinationNodeId: int("destinationNodeId").notNull(),
  orderId: int("orderId"),
  dispatchStatus: mysqlEnum("dispatchStatus", ["planned", "loading", "transit", "arrived", "exception"]).notNull().default("planned"),
  etaMinutes: int("etaMinutes"),
  driverName: varchar("driverName", { length: 128 }),
  vehicleRef: varchar("vehicleRef", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const qualityLabTests = mysqlTable("qualityLabTests", {
  id: int("id").autoincrement().primaryKey(),
  skuId: int("skuId").notNull(),
  batchRef: varchar("batchRef", { length: 64 }).notNull(),
  testType: varchar("testType", { length: 128 }).notNull(),
  result: mysqlEnum("result", ["pending", "pass", "fail", "review"]).notNull().default("pending"),
  inspectorId: int("inspectorId"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const aiForecasts = mysqlTable("aiForecasts", {
  id: int("id").autoincrement().primaryKey(),
  skuId: int("skuId").notNull(),
  nodeId: int("nodeId").notNull(),
  forecastPeriod: varchar("forecastPeriod", { length: 64 }).notNull(),
  predictedDemand: int("predictedDemand").notNull(),
  confidenceScore: int("confidenceScore").notNull(),
  factors: text("factors"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});


export const analyticsExports = mysqlTable("analyticsExports", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  periodStart: timestamp("periodStart").notNull(),
  periodEnd: timestamp("periodEnd").notNull(),
  format: mysqlEnum("format", ["csv", "json"]).notNull(),
  rowCount: int("rowCount").notNull().default(0),
  payload: text("payload").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});


export const platformAlertCounts = mysqlTable("platformAlertCounts", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  alertKey: varchar("alertKey", { length: 64 }).notNull(),
  count: int("count").notNull().default(0),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({ userAlertIdx: uniqueIndex("platform_alert_user_key_idx").on(table.userId, table.alertKey) }));


export const loyaltyPrograms = mysqlTable("loyaltyPrograms", {
  id: int("id").autoincrement().primaryKey(),
  issuerType: mysqlEnum("issuerType", ["manufacturer", "retailer"]).notNull(),
  issuerId: int("issuerId").notNull(),
  programName: varchar("programName", { length: 128 }).notNull(),
  pointsPerUnit: int("pointsPerUnit").notNull().default(1),
  creditThreshold: int("creditThreshold").notNull().default(1000),
  creditLimitMinor: int("creditLimitMinor").notNull().default(0),
  active: int("active").notNull().default(1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const loyaltyBalances = mysqlTable("loyaltyBalances", {
  id: int("id").autoincrement().primaryKey(),
  programId: int("programId").notNull(),
  beneficiaryType: mysqlEnum("beneficiaryType", ["retailer", "customer"]).notNull(),
  beneficiaryId: int("beneficiaryId").notNull(),
  points: int("points").notNull().default(0),
  creditEligible: int("creditEligible").notNull().default(0),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({ loyaltyBeneficiaryIdx: uniqueIndex("loyalty_program_beneficiary_idx").on(table.programId, table.beneficiaryType, table.beneficiaryId) }));

export const loyaltyTransactions = mysqlTable("loyaltyTransactions", {
  id: int("id").autoincrement().primaryKey(),
  programId: int("programId").notNull(),
  beneficiaryType: mysqlEnum("beneficiaryType", ["retailer", "customer"]).notNull(),
  beneficiaryId: int("beneficiaryId").notNull(),
  pointsDelta: int("pointsDelta").notNull(),
  source: varchar("source", { length: 128 }).notNull(),
  sourceReference: varchar("sourceReference", { length: 160 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});


export const loyaltyPartnerRules = mysqlTable("loyaltyPartnerRules", {
  id: int("id").autoincrement().primaryKey(),
  issuerType: mysqlEnum("issuerType", ["manufacturer", "retailer"]).notNull(),
  issuerId: int("issuerId").notNull(),
  beneficiaryType: mysqlEnum("beneficiaryType", ["retailer", "customer"]).notNull(),
  beneficiaryId: int("beneficiaryId").notNull(),
  pointsPerOrder: int("pointsPerOrder").notNull().default(10),
  pointsPerRepayment: int("pointsPerRepayment").notNull().default(25),
  creditThreshold: int("creditThreshold").notNull().default(1000),
  creditLimitMinor: int("creditLimitMinor").notNull().default(250000),
  active: int("active").notNull().default(1),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({ loyaltyPartnerIdx: uniqueIndex("loyalty_partner_rule_key_idx").on(table.issuerType, table.issuerId, table.beneficiaryType, table.beneficiaryId) }));

export const loyaltyRedemptionItems = mysqlTable("loyaltyRedemptionItems", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  description: varchar("description", { length: 255 }).notNull(),
  pointsCost: int("pointsCost").notNull(),
  rewardType: mysqlEnum("rewardType", ["discount", "delivery", "cashback"]).notNull(),
  rewardValueMinor: int("rewardValueMinor").notNull().default(0),
  active: int("active").notNull().default(1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const loyaltyRedemptions = mysqlTable("loyaltyRedemptions", {
  id: int("id").autoincrement().primaryKey(),
  programId: int("programId").notNull(),
  beneficiaryType: mysqlEnum("beneficiaryType", ["retailer", "customer"]).notNull(),
  beneficiaryId: int("beneficiaryId").notNull(),
  itemId: int("itemId").notNull(),
  pointsSpent: int("pointsSpent").notNull(),
  status: mysqlEnum("status", ["requested", "fulfilled", "cancelled"]).notNull().default("requested"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/* sourceReference is used by award procedures to make order and repayment rewards idempotent. */


export const creditFacilityRequests = mysqlTable("creditFacilityRequests", {
  id: int("id").autoincrement().primaryKey(),
  issuerType: mysqlEnum("issuerType", ["manufacturer", "retailer"]).notNull(),
  issuerId: int("issuerId").notNull(),
  beneficiaryType: mysqlEnum("beneficiaryType", ["retailer", "customer"]).notNull(),
  beneficiaryId: int("beneficiaryId").notNull(),
  pointsAtRequest: int("pointsAtRequest").notNull(),
  requestedLimitMinor: int("requestedLimitMinor").notNull().default(0),
  status: mysqlEnum("status", ["pending", "approved", "rejected"]).notNull().default("pending"),
  reviewedBy: int("reviewedBy"),
  reviewNote: varchar("reviewNote", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  reviewedAt: timestamp("reviewedAt"),
});

export const productionBatches = mysqlTable("productionBatches", {
  id: int("id").autoincrement().primaryKey(),
  companyId: int("companyId").notNull(),
  batchNumber: varchar("batchNumber", { length: 64 }).notNull().unique(),
  productHandle: varchar("productHandle", { length: 128 }).notNull(),
  territory: varchar("territory", { length: 128 }).notNull().default("National"),
  plannedQuantity: int("plannedQuantity").notNull().default(0),
  producedQuantity: int("producedQuantity").notNull().default(0),
  stage: mysqlEnum("stage", ["planned", "raw_material", "mixing", "filling", "packaging", "completed", "delayed"]).notNull().default("planned"),
  startedAt: timestamp("startedAt"),
  completedAt: timestamp("completedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
