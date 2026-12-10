import { describe, expect, it } from "vitest";
import fs from "node:fs";

const retailerOrderManagement = fs.readFileSync(
  new URL("../client/src/components/SupabaseOrderManagement.tsx", import.meta.url),
  "utf8",
);

const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261209185425_prevent_incomplete_order_delivery.sql", import.meta.url),
  "utf8",
);

describe("online order delivery completion guard", () => {
  it("blocks delivery completion when any ordered quantity remains unavailable", () => {
    expect(migration).toContain("new.status = 'delivered'");
    expect(migration).toContain("coalesce(sum(oi.unavailable_quantity), 0)");
    expect(migration).toContain("if v_unavailable > 0 then");
    expect(migration).toContain("Order still has unavailable items");
  });

  it("requires every accepted line to be billed before delivery completion", () => {
    expect(migration).toContain("oi.accepted_quantity > 0");
    expect(migration).toContain("oi.fulfilment_status not in ('billed', 'fulfilled')");
    expect(migration).toContain("new.billing_status <> 'billed' or v_unbilled > 0");
  });

  it("fails closed for empty orders and applies to every status-update path", () => {
    expect(migration).toContain("if v_item_count = 0 then");
    expect(migration).toContain("before update of status on public.store_orders");
    expect(migration).toContain("execute function private.guard_lokli_order_delivery_completion()");
  });

  it("keeps the trigger function private and non-callable by client roles", () => {
    expect(migration).toContain("security definer");
    expect(migration).toContain("set search_path = ''");
    expect(migration).toContain("revoke all on function private.guard_lokli_order_delivery_completion() from public, anon, authenticated");
  });
});

describe("retailer order delivery controls", () => {
  it("disables Mark delivered while unavailable quantities remain", () => {
    expect(retailerOrderManagement).toContain("const hasUnavailableItems = selectedItems.some");
    expect(retailerOrderManagement).toContain('action.action === "delivered"');
    expect(retailerOrderManagement).toContain("hasUnavailableItems || hasUnbilledAcceptedItems");
    expect(retailerOrderManagement).toContain("Delivery completion is locked:");
    expect(retailerOrderManagement).toContain("Resolve every unavailable item before marking this order delivered.");
  });

  it("explains the billing requirement before delivery completion", () => {
    expect(retailerOrderManagement).toContain("const hasUnbilledAcceptedItems = selectedItems.some");
    expect(retailerOrderManagement).toContain("Delivery completion is locked until every accepted item is billed.");
  });
});
