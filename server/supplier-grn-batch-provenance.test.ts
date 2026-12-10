import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("supplier GRN batch movement provenance", () => {
  it("links each GRN batch to its matching inward movement", () => {
    const sql = readFileSync("supabase/migrations/20261210150000_inventory_batch_source_movement_link.sql", "utf8");
    expect(sql).toContain("new.movement_type <> 'inward'");
    expect(sql).toContain("new.reference_type is distinct from 'supplier_grn'");
    expect(sql).toContain("ri.goods_receipt_id = new.reference_id");
    expect(sql).toContain("ri.store_id = new.store_id");
    expect(sql).toContain("ri.sku_id = new.sku_id");
    expect(sql).toContain("b.goods_receipt_item_id = ri.id");
    expect(sql).toContain("b.source_movement_id is null");
    expect(sql).toContain("after insert on public.inventory_movements");
    expect(sql).toContain("set search_path = ''");
    expect(sql).toContain("from public, anon, authenticated");
  });
});
