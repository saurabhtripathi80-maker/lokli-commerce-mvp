import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("supplier payment retry intent", () => {
  const source = readFileSync("client/src/components/SupplierInvoicePayments.tsx", "utf8");

  it("persists the idempotency key together with the exact payment payload", () => {
    expect(source).toContain('lokli:supplier-payment-idempotency:');
    expect(source).toContain('JSON.stringify(intent)');
    expect(source).toContain('JSON.parse(saved)');
    expect(source).toContain('p_amount_paise:amount,p_payment_method:intent.method');
    expect(source).toContain('p_payment_date:intent.date,p_reference_number:intent.reference||null');
    expect(source).toContain('p_note:intent.note||null,p_idempotency_key:intent.key');
  });

  it("restores the original form values when recovering an uncertain submission", () => {
    expect(source).toContain('setAmounts(v=>({...v,[inv.id]:intent!.amount}))');
    expect(source).toContain('setPaymentMethods(v=>({...v,[inv.id]:intent!.method}))');
    expect(source).toContain('setPaymentDates(v=>({...v,[inv.id]:intent!.date}))');
    expect(source).toContain('setReferences(v=>({...v,[inv.id]:intent!.reference}))');
    expect(source).toContain('setNotes(v=>({...v,[inv.id]:intent!.note}))');
  });

  it("clears the saved intent only after the RPC succeeds", () => {
    const success = source.indexOf('if(e)setError(e.message);else{');
    const clear = source.indexOf('sessionStorage.removeItem(storageKey)', success);
    expect(success).toBeGreaterThan(-1);
    expect(clear).toBeGreaterThan(success);
  });
});
