import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261210050750_multi_invoice_payment_refund_reconciliation.sql", import.meta.url),
  "utf8",
);

describe("multi-invoice payment and refund reconciliation foundation", () => {
  it("calculates COD collections across every invoice belonging to the order", () => {
    expect(migration).toContain("join public.pos_sales ps on ps.id=pp.sale_id and ps.store_id=pp.store_id");
    expect(migration).toContain("ps.source_store_order_id=p_store_order_id");
    expect(migration).toContain("Complete all POS invoices before collecting COD");
    expect(migration).toContain("order by s.created_at asc,s.id asc");
  });

  it("keeps COD collection idempotent and bounded by the order-level outstanding balance", () => {
    expect(migration).toContain("pg_advisory_xact_lock");
    expect(migration).toContain("v_balance:=v_order.billed_total_paise-v_paid");
    expect(migration).toContain("Collection exceeds the remaining COD balance");
    expect(migration).toContain("v_existing.request_fingerprint");
  });

  it("calculates refunds across every invoice while retaining per-payment refund caps", () => {
    expect(migration).toContain("v_refunded_for_payment");
    expect(migration).toContain("v_order_refunded");
    expect(migration).toContain("v_order_paid");
    expect(migration).toContain("s.source_store_order_id=v_order.id");
    expect(migration).toContain("v_order_refunded>=v_order_paid");
  });

  it("keeps public RPCs protected and search paths fixed", () => {
    expect(migration.match(/security definer/gi)?.length).toBe(2);
    expect(migration.match(/set search_path = ''/gi)?.length).toBe(2);
  });
});
