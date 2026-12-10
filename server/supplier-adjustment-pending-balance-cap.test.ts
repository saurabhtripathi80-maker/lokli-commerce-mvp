import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("supplier adjustment pending invoice balance reservation", () => {
  const migration = readFileSync(
    "supabase/migrations/20261210160000_supplier_adjustment_note_financial_role_gates.sql",
    "utf8",
  );

  it("counts both applied and issued notes before allowing another note", () => {
    expect(migration).toContain("where invoice_id=v_inv.id and status='applied'");
    expect(migration).toContain("where invoice_id=v_inv.id and status='issued'");
    expect(migration).toContain("v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied-v_pending");
    expect(migration).toContain("status='issued' and id<>v.id");
    expect(migration).toContain("private.has_org_role");
  });

  it("serializes note issuance by locking the supplier invoice row", () => {
    const normalizedMigration = migration.replace(/\s+/g, " ").toLowerCase();
    expect(normalizedMigration).toContain("from public.purchase_supplier_invoices where id=p_invoice_id for update");
  });

  it("retains function hardening and authenticated-only execution", () => {
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path TO ''");
    expect(migration).toMatch(/revoke all on function private\.create_lokli_supplier_adjustment_note[\s\S]*?from public,anon,authenticated/i);
    expect(migration).toContain("TO authenticated");
  });

  it("returns a clear balance-reservation validation error", () => {
    expect(migration).toContain("Adjustment exceeds available invoice balance after existing pending and applied notes");
    expect(migration).toContain("available balance after other pending notes");
  });
});
