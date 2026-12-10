import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("supplier adjustment pending invoice balance reservation", () => {
  const migration = readFileSync(
    "supabase/migrations/20261210120000_supplier_adjustment_pending_balance_cap.sql",
    "utf8",
  );

  it("counts both applied and issued notes before allowing another note", () => {
    expect(migration).toContain("where invoice_id=v_inv.id and status='applied'");
    expect(migration).toContain("where invoice_id=v_inv.id and status='issued'");
    expect(migration).toContain("v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied-v_pending");
  });

  it("serializes note issuance by locking the supplier invoice row", () => {
    const normalizedMigration = migration.replace(/\\s+/g, " ").toLowerCase();
    expect(normalizedMigration).toContain("from public.purchase_supplier_invoices where id=p_invoice_id for update");
  });

  it("retains function hardening and authenticated-only execution", () => {
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path TO ''");
    expect(migration).toContain("FROM PUBLIC, anon");
    expect(migration).toContain("TO authenticated");
  });

  it("returns a clear balance-reservation validation error", () => {
    expect(migration).toContain("Adjustment exceeds available invoice balance after existing pending and applied notes");
  });
});
