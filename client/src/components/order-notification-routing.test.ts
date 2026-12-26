import { describe, expect, it } from "vitest";
import { resolveNotificationTargetPath } from "./SupabaseNotificationCenter";
import { getOrderActionErrorMessage } from "./SupabaseOrderManagement";

describe("customer order notification routing", () => {
  it("keeps customer order tracking inside the customer workspace and focuses the order", () => {
    expect(resolveNotificationTargetPath({
      source: "orders",
      target_path: "/retailer/orders",
      store_order_id: "order-123",
    }, "customer")).toBe("/customer/orders?orderId=order-123");
  });

  it("uses the customer order list if a legacy notification has no order id", () => {
    expect(resolveNotificationTargetPath({
      source: "orders",
      target_path: "/retailer/orders",
      store_order_id: null,
    }, "customer")).toBe("/customer/orders");
  });

  it("preserves supplier workflow links for retailer notifications", () => {
    expect(resolveNotificationTargetPath({
      source: "supplier",
      target_path: "/retailer/purchasing",
      store_order_id: null,
    }, "retailer")).toBe("/retailer/purchasing");
  });
});

describe("retailer order action errors", () => {
  it("surfaces the backend message from Supabase errors", () => {
    expect(getOrderActionErrorMessage({ message: "Create the POS bill before dispatching this order" }))
      .toBe("Create the POS bill before dispatching this order");
  });

  it("uses a safe fallback for unknown errors", () => {
    expect(getOrderActionErrorMessage(null)).toContain("order status could not be updated");
  });
});
