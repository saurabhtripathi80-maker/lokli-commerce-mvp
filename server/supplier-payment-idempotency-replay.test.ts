import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("supplier payment idempotency replay ordering", () => {
  const migration = readFileSync(
    "supabase/migrations/20261210190000_supplier_invoice_payment_reversal_ledger.sql",
    "utf8",
  );
  const normalized = migration.replace(/\s+/g, " ").toLowerCase();

  it("checks the original payment key before mutable invoice eligibility and dispute state", () => {
    const existingLookup = normalized.indexOf("from public.purchase_supplier_invoice_payments where idempotency_key=p_idempotency_key");
    const eligibilityCheck = normalized.indexOf("if v_invoice.reconciliation_status not in");
    const disputeCheck = normalized.indexOf("if exists( select 1 from public.supplier_invoice_disputes");
    expect(existingLookup).toBeGreaterThan(-1);
    expect(eligibilityCheck).toBeGreaterThan(existingLookup);
    expect(disputeCheck).toBeGreaterThan(existingLookup);
  });

  it("keeps invoice locking and verifies a replay belongs to the same invoice", () => {
    expect(normalized).toContain("from public.purchase_supplier_invoices where id=p_invoice_id for update");
    expect(normalized).toContain("if v_existing_invoice is distinct from v_invoice.id");
    expect(normalized).toContain("idempotency key has already been used for another invoice");
  });

  it("retains payment ledger integrity, reservation, dispute lock, and hardened execution", () => {
    expect(normalized).toContain("payment ledger mismatch: reconcile recorded payments before adding another payment");
    expect(normalized).toContain("status='applied'");
    expect(normalized).toContain("status='issued'");
    expect(normalized).toContain("payment is locked while this supplier invoice has an open dispute or pending credit note");
    expect(normalized).toContain("security definer");
    expect(normalized).toContain("set search_path = ''");
    expect(normalized).toContain("from public,anon,authenticated");
    expect(normalized).toContain("to authenticated");
  });
});
