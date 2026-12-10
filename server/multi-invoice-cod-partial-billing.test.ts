import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261210120000_multi_invoice_cod_partial_billing.sql", import.meta.url),
  "utf8",
);

describe("COD multi-invoice partial billing foundation", () => {
  it("removes the one-invoice-per-order restriction while retaining per-invoice line uniqueness", () => {
    expect(migration).toContain("drop index if exists public.pos_sales_one_sale_per_store_order");
    expect(migration).toContain("pos_sales_store_request_unique");
  });

  it("reconciles cumulative invoice totals and keeps delivery fee on the first invoice only", () => {
    expect(migration).toContain("sum(ps.grand_total_paise)");
    expect(migration).toContain("v_delivery_fee := 0");
    expect(migration).toContain("v_delivery_fee := v_order.delivery_fee_paise");
  });

  it("limits the new partial invoice workflow to authenticated COD orders", () => {
    expect(migration).toContain("v_order.payment_status <> 'cod_due'");
    expect(migration).toContain("grant execute on function public.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text) to authenticated");
    expect(migration).toContain("from public, anon");
  });

  it("locks the order, order items, and inventory before consuming reserved quantities", () => {
    expect(migration).toContain("for update");
    expect(migration).toContain("for update of oi");
    expect(migration).toContain("on_hand_quantity = on_hand_quantity -");
    expect(migration).toContain("reserved_quantity = reserved_quantity -");
  });

  it("rejects duplicate, non-positive, cross-order, unreserved, and over-billed quantities", () => {
    expect(migration).toContain("v_item_count <> v_distinct_count");
    expect(migration).toContain("x.quantity <= 0");
    expect(migration).toContain("One or more selected items do not belong to this store order");
    expect(migration).toContain("Selected quantity exceeds the remaining reserved accepted quantity");
  });

  it("keeps function security-definer search paths fixed", () => {
    expect(migration.match(/security definer/gi)?.length).toBe(3);
    expect(migration.match(/set search_path = ''/gi)?.length).toBe(3);
  });
});
