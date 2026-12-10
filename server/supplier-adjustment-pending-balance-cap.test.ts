import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("supplier adjustment pending invoice balance reservation", () => {
  const migration = readFileSync("supabase/migrations/20261210160000_supplier_adjustment_note_financial_role_gates.sql", "utf8");
  const normalized = migration.replace(/\s+/g, " ").toLowerCase();

  it("counts applied and issued notes before allowing another note", () => {
    expect(normalized).toContain("where invoice_id=v_inv.id and status='applied'");
    expect(normalized).toContain("where invoice_id=v_inv.id and status='issued'");
    expect(normalized).toContain("v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied-v_pending");
  });
  it("reserves other pending notes when one note is accepted", () => {
    expect(normalized).toContain("status='issued' and id<>v.id");
    expect(normalized).toContain("v.total_amount_paise>v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied-v_pending");
  });
  it("serializes note issuance and acceptance by locking the invoice row", () => {
    expect(normalized).toContain("from public.purchase_supplier_invoices where id=p_invoice_id for update");
    expect(normalized).toContain("from public.purchase_supplier_invoices where id=v.invoice_id for update");
  });
  it("retains owner/admin authorization and hardened execution", () => {
    expect(normalized).toContain("private.has_org_role");
    expect(normalized).toContain("security definer");
    expect(normalized).toMatch(/set search_path\s*=\s*''/);
    expect(normalized).toContain("revoke all on function private.create_lokli_supplier_adjustment_note");
    expect(normalized).toContain("from public,anon,authenticated");
    expect(normalized).toContain("to authenticated");
  });
  it("returns clear balance-reservation validation errors", () => {
    expect(normalized).toContain("adjustment exceeds available invoice balance after existing pending and applied notes");
    expect(normalized).toContain("available balance after other pending notes");
  });
});
