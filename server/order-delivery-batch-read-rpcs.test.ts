import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261210040100_order_delivery_batch_read_rpcs.sql", import.meta.url),
  "utf8",
);

describe("delivery batch read RPC authorization", () => {
  it("limits retailer batch reads to managers or assigned delivery members", () => {
    expect(migration).toContain("private.has_store_permission(v_order.store_id,'orders.manage')");
    expect(migration).toContain("b.delivery_assignee_user_id=v_user");
    expect(migration).toContain("Delivery batch access denied");
  });
  it("limits customer batch reads to the order owner", () => {
    expect(migration).toContain("where id=p_store_order_id and customer_id=v_user");
  });
  it("returns only batch-level item and status details", () => {
    expect(migration).toContain("'batch_number',b.batch_number");
    expect(migration).toContain("'delivered_quantity',bi.delivered_quantity");
    expect(migration).toContain("'product_title',oi.product_title_snapshot");
    expect(migration).not.toContain("'otp_hash'");
    expect(migration).not.toContain("'otp_salt'");
  });
  it("uses fixed search paths and blocks public and anonymous execution", () => {
    expect(migration.match(/set search_path = ''/g)?.length).toBe(2);
    expect(migration).toContain("revoke all on function public.get_lokli_order_delivery_batches(uuid) from public,anon");
    expect(migration).toContain("revoke all on function public.get_lokli_customer_delivery_batches(uuid) from public,anon");
  });
});
