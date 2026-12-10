import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261210042338_order_item_billed_quantity_ledger.sql", import.meta.url),
  "utf8",
);

describe("order item billed quantity ledger foundation", () => {
  it("adds a bounded per-item billed quantity with a safe zero default", () => {
    expect(migration).toContain("add column billed_quantity numeric not null default 0");
    expect(migration).toContain("billed_quantity >= 0 and billed_quantity <= accepted_quantity");
    expect(migration).toContain("sum(psi.quantity)");
    expect(migration).toContain("psi.source_store_order_item_id = oi.id");
  });

  it("supports a distinct partially billed order state without enabling multi-invoice yet", () => {
    expect(migration).toContain("'not_billed'::text, 'partially_billed'::text, 'billed'::text");
    expect(migration).toContain("pos_sale_items_one_order_item_per_invoice");
    expect(migration).toContain("on public.pos_sale_items (sale_id, source_store_order_item_id)");
  });

  it("tracks invoice line quantities atomically and rejects overbilling or cross-order links", () => {
    expect(migration).toContain("after insert on public.pos_sale_items");
    expect(migration).toContain("ps.source_store_order_id");
    expect(migration).toContain("oi.store_order_id = v_source_order_id");
    expect(migration).toContain("oi.billed_quantity + new.quantity <= oi.accepted_quantity");
    expect(migration).toContain("Invoice quantity exceeds the remaining accepted order quantity");
  });

  it("recalculates billing state when accepted quantities change after an invoice", () => {
    expect(migration).toContain("after update of accepted_quantity on public.store_order_items");
    expect(migration).toContain("oi.accepted_quantity > oi.billed_quantity");
    expect(migration).toContain("then 'partially_billed'");
  });

  it("keeps trigger functions private with fixed search paths", () => {
    expect(migration.match(/security definer/g)?.length).toBe(2);
    expect(migration.match(/set search_path = ''/g)?.length).toBe(2);
    expect(migration).toContain("revoke all on function private.track_lokli_order_item_billed_quantity() from public, anon, authenticated");
    expect(migration).toContain("revoke all on function private.refresh_lokli_order_billing_status_after_acceptance() from public, anon, authenticated");
  });
});
