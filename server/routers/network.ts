import { z } from "zod";
import {
  getDeliveryMetrics,
  getDemandMetrics,
  getInventorySignals,
  getOrderByReference,
  getOrderMetrics,
  getPaymentMetrics,
  getManufacturerProductionSummary,
  listManufacturerProductionBatches,
  createManufacturerProductionBatch,
  updateManufacturerProductionStage,
  listRecentDemandEvents,
  listRecentOrderActivity,
  recordDemandEvent,
} from "../db";
import { listProducts } from "../_core/shopify";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";

const demandEventInput = z.object({
  productHandle: z.string().min(1).max(128),
  eventType: z.enum(["catalog_view", "cart_add", "checkout_handoff"]),
  quantity: z.number().int().min(1).max(20).optional(),
});

const overviewInput = z.object({ role: z.enum(["manufacturer", "retailer"]).optional(), startDate: z.coerce.date().optional(), endDate: z.coerce.date().optional(), territory: z.string().trim().max(128).optional() }).optional();

export const networkRouter = router({
  overview: publicProcedure.input(overviewInput).query(async ({ input }) => {
    const role = input?.role ?? "manufacturer";
    const [products, demand, demandActivity, inventory, orders, payments, orderActivity, delivery] = await Promise.all([
      listProducts({ first: 24 }),
      getDemandMetrics(),
      listRecentDemandEvents(),
      getInventorySignals(role),
      getOrderMetrics(),
      getPaymentMetrics(),
      listRecentOrderActivity(),
      getDeliveryMetrics(),
    ]);

    const demandByHandle = new Map(demand.map(item => [item.productHandle, Number(item.actions ?? 0)]));
    const inventoryByHandle = new Map(inventory.map(item => [item.productHandle, item]));
    const demandActions = demand.reduce((total, item) => total + Number(item.actions ?? 0), 0);
    const productSignals = products.map(product => {
      const inventorySignal = inventoryByHandle.get(product.handle);
      return {
        handle: product.handle,
        title: product.title,
        demandActions: demandByHandle.get(product.handle) ?? 0,
        inventoryStatus: inventorySignal?.status ?? "unreported",
        availableQuantity: inventorySignal?.availableQuantity ?? null,
        incomingQuantity: inventorySignal?.incomingQuantity ?? null,
        reorderPoint: inventorySignal?.reorderPoint ?? null,
      } as const;
    });

    const stockAtRisk = inventory.filter(signal => signal.status === "reorder" || signal.status === "critical").length;
    const insights = stockAtRisk > 0
      ? [{ tone: "action" as const, title: `${stockAtRisk} inventory signal${stockAtRisk === 1 ? " needs" : "s need"} attention`, detail: "The role-specific inventory record is below its planned threshold." }]
      : orders.orderCount > 0
        ? [{ tone: "observe" as const, title: `${orders.orderCount} shared order${orders.orderCount === 1 ? " is" : "s are"} on record`, detail: `${delivery.inTransitCount} delivery handoff${delivery.inTransitCount === 1 ? " is" : "s are"} currently in transit.` }]
        : demandActions > 0
          ? [{ tone: "observe" as const, title: `${demandActions} customer demand action${demandActions === 1 ? "" : "s"} recorded`, detail: "Browsing and bag additions are now visible before an order is confirmed." }]
          : [{ tone: "observe" as const, title: "Awaiting inventory or sales signals", detail: "Once partner inventory is reported or a customer order is confirmed, LOKLI will surface the shared operating signal here." }];

    return {
      summary: { catalogCount: products.length, demandActions, stockAtRisk, orderActivity: orders.orderCount, paymentEvents: payments.paymentCount, paidEvents: payments.paidCount, inTransitCount: delivery.inTransitCount },
      products: productSignals,
      activity: [
        ...orderActivity.map(order => ({ id: `order-${order.id}`, productHandle: order.productHandle, eventType: `order_${order.orderStatus}`, createdAt: order.createdAt, detail: order.orderReference })),
        ...demandActivity.map(event => ({ id: `demand-${event.id}`, productHandle: event.productHandle, eventType: event.eventType, createdAt: event.createdAt, detail: event.source })),
      ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 8),
      insights,
    };
  }),
  productionSummary: protectedProcedure.input(overviewInput).query(({ input }) => getManufacturerProductionSummary({ startDate: input?.startDate, endDate: input?.endDate, territory: input?.territory })),
  productionBatches: protectedProcedure.input(z.object({ territory: z.string().optional() }).optional()).query(({ input }) => listManufacturerProductionBatches({ territory: input?.territory })),
  createProductionBatch: protectedProcedure.input(z.object({ companyId: z.number().int().positive(), batchNumber: z.string().min(2).max(64), productHandle: z.string().min(2).max(128), territory: z.string().min(2).max(128), plannedQuantity: z.number().int().positive() })).mutation(({ input }) => createManufacturerProductionBatch(input)),
  updateProductionStage: protectedProcedure.input(z.object({ id: z.number().int().positive(), stage: z.enum(["planned", "raw_material", "mixing", "filling", "packaging", "completed", "delayed"]), producedQuantity: z.number().int().min(0).optional() })).mutation(({ input }) => updateManufacturerProductionStage(input)),
  orderStatus: publicProcedure.input(z.object({ orderReference: z.string().min(2).max(64) })).query(async ({ input }) => {
    return getOrderByReference(input.orderReference);
  }),
  recordDemand: publicProcedure.input(demandEventInput).mutation(async ({ input }) => {
    await recordDemandEvent({ ...input, source: "customer" });
    return { success: true } as const;
  }),
});
