// Regression coverage for the existing supplier-to-retailer procurement workflow.
import { describe, expect, it } from "vitest";
import fs from "node:fs";

const read = (path: string) =>
  fs.readFileSync(new URL(path, import.meta.url), "utf8");

const procurement = read("../supabase/migrations/20261207000700_supplier_purchase_orders_dispatch_goods_receipts.sql");
const grnHardening = read("../supabase/migrations/20261207000800_fix_supplier_dispatch_and_grn_idempotency.sql");
const grnRetryHardening = read("../supabase/migrations/20261212180000_allow_idempotent_grn_retry_after_receipt.sql");
const grnRetryDispatchValidation = read("../supabase/migrations/20261212200000_validate_all_grn_retry_dispatch_lines.sql");
const invoice = read("../supabase/migrations/20261207001300_supplier_tax_invoice_reconciliation.sql");
const payment = read("../supabase/migrations/20261207001500_supplier_invoice_payment_ledger.sql");
const paymentDisputeHardening = read("../supabase/migrations/20261208135641_supplier_invoice_dispute_resolution_and_payment_lock.sql");
const invoiceScopeHardening = read("../supabase/migrations/20261208141413_harden_supplier_invoice_review_dispute_path.sql");
const multiLot = read("../supabase/migrations/20261207002400_grn_multiple_lot_splits.sql");
const supplierPanel = read("../client/src/components/SupplierProcurementPanel.tsx");
const invoicePayments = read("../client/src/components/SupplierInvoicePayments.tsx");
const reconciliation = read("../client/src/components/SupplierInvoiceReconciliation.tsx");

describe("Supplier-to-retailer procurement security", () => {
  it("restricts PO, dispatch and GRN reads to the supplier and buying retailer parties", () => {
    expect(procurement).toContain("private.can_read_lokli_purchase_order");
    expect(procurement).toContain("private.is_lokli_org_member(v_supplier,'supplier')");
    expect(procurement).toContain("private.is_lokli_org_member(v_buyer,'retailer')");
    expect(procurement).toContain("create policy purchase_orders_read_party");
    expect(procurement).toContain("create policy purchase_goods_receipts_read_party");
    expect(procurement).toContain("revoke insert,update,delete on public.purchase_orders");
  });

  it("binds GRN receipt retries to the original dispatch and PO delivery store", () => {
    expect(grnRetryHardening).toContain("v_po.delivery_store_id is distinct from p_store_id");
    expect(grnRetryHardening).toContain("gr.store_id=p_store_id and gr.dispatch_id=v_receipt_dispatch_id");
    expect(grnRetryHardening).toContain("Idempotency key has already been used for a different store or dispatch");
    const replayLookup = grnRetryHardening.indexOf("select id into v_receipt_id from public.purchase_goods_receipts");
    const lifecycleGuard = grnRetryHardening.indexOf("if v_po.status not in ('dispatched','partially_dispatched','partially_received')");
    expect(replayLookup).toBeGreaterThan(-1);
    expect(lifecycleGuard).toBeGreaterThan(replayLookup);
  });

  it("validates every GRN dispatch line before returning an idempotent retry", () => {
    const allLineValidation = grnRetryDispatchValidation.indexOf("for v_line in select value from jsonb_array_elements(p_items) loop");
    const retryLookup = grnRetryDispatchValidation.indexOf("select id into v_receipt_id from public.purchase_goods_receipts");
    const sameDispatchGuard = grnRetryDispatchValidation.indexOf("if v_line_dispatch_id is distinct from v_receipt_dispatch_id");
    expect(allLineValidation).toBeGreaterThan(-1);
    expect(sameDispatchGuard).toBeGreaterThan(allLineValidation);
    expect(retryLookup).toBeGreaterThan(sameDispatchGuard);
  });

  it("keeps purchase-order confirmation and dispatch supplier-only", () => {
    const respond = procurement.split("create or replace function private.respond_lokli_purchase_order")[1]?.split("create or replace function private.dispatch_lokli_purchase_order")[0] ?? "";
    const dispatch = procurement.split("create or replace function private.dispatch_lokli_purchase_order")[1]?.split("create or replace function private.receive_lokli_purchase_order")[0] ?? "";
    expect(respond).toContain("private.is_lokli_org_member(v_po.supplier_organization_id,'supplier')");
    expect(respond).toContain("v_po.status='pending_supplier_confirmation'");
    expect(respond).toContain("status='confirmed'");
    expect(respond).toContain("status='rejected'");
    expect(dispatch).toContain("private.is_lokli_org_member(v_po.supplier_organization_id,'supplier')");
    expect(dispatch).toContain("v_po.status not in ('confirmed','partially_dispatched')");
    expect(dispatch).toContain("Dispatch quantity exceeds ordered balance");
    expect(dispatch).toContain("^[0-9]{12}$");
  });

  it("limits GRN to the buying retailer's permitted store and dispatched quantities", () => {
    expect(grnHardening).toContain("private.has_store_permission(p_store_id,'inventory.adjust')");
    expect(grnHardening).toContain("v_store_org is distinct from v_po.buyer_organization_id");
    expect(grnHardening).toContain("v_po.status not in ('dispatched','partially_dispatched','partially_received')");
    expect(grnHardening).toContain("Received quantity exceeds dispatched quantity");
    expect(grnHardening).toContain("Create one GRN per supplier dispatch");
    expect(grnHardening).toContain("duplicate_request',true");
    expect(multiLot).toContain("batch_number");
    expect(multiLot).toContain("expires_on");
    expect(multiLot).toContain("insert into public.inventory_batches");
  });
});

describe("Supplier invoice reconciliation and payment controls", () => {
  it("accepts tax invoices only from the supplier party and prevents duplicate dispatch invoices", () => {
    expect(invoice).toContain("private.is_lokli_org_member(v_po.supplier_organization_id,'supplier')");
    expect(invoice).toContain("A tax invoice has already been submitted for this dispatch");
    expect(invoice).toContain("Supplier GSTIN format is invalid");
    expect(invoice).toContain("Buyer GSTIN format is invalid");
    expect(invoice).toContain("purchase_supplier_invoice_total_check");
    expect(invoice).toContain("purchase_supplier_invoice_tax_mode_check");
  });

  it("requires the buying retailer to review invoices and flags quantities above accepted GRN", () => {
    expect(invoice).toContain("private.is_lokli_org_member(v_po.buyer_organization_id,'retailer')");
    expect(invoice).toContain("v_invoice.reconciliation_status<>'pending_review'");
    expect(invoice).toContain("v_item.accepted_quantity < v_item.invoiced_quantity");
    expect(invoice).toContain("invoice_quantity_exceeds_accepted_grn:");
    expect(invoiceScopeHardening).toContain("private.is_lokli_org_member");
  });

  it("records only reviewed, in-balance payments with idempotency and dispute locks", () => {
    expect(paymentDisputeHardening).toContain("Payment is locked while this supplier invoice has an open dispute or pending credit note");
    expect(paymentDisputeHardening).toContain("Idempotency key has already been used for another invoice");
    expect(paymentDisputeHardening).toContain("p_payment_date>current_date");
    expect(paymentDisputeHardening).toContain("Payment exceeds the outstanding invoice balance");
    expect(paymentDisputeHardening).toContain("payment_status=case when v_new_paid=invoice_total_paise then 'paid' else 'partially_paid' end");
    expect(payment).toContain("p_payment_method in ('upi','neft','rtgs','imps')");
    expect(payment).toContain("Add the UPI reference or bank UTR number");
  });
});

describe("Supplier procurement workspace integration", () => {
  it("uses the protected RPCs for supplier confirmation, dispatch and retailer GRN", () => {
    expect(supplierPanel).toContain('rpc("respond_lokli_purchase_order"');
    expect(supplierPanel).toContain('rpc("dispatch_lokli_purchase_order"');
    expect(supplierPanel).toContain('rpc("receive_lokli_purchase_order"');
    expect(supplierPanel).toContain("crypto.randomUUID()");
    expect(supplierPanel).toContain("The total quantity across lots must exactly match the accepted quantity");
  });

  it("protects the supplier payment ledger from stale scope loads and failed network or storage operations", () => {
    expect(invoicePayments).toContain("const loadSequence=useRef(0)");
    expect(invoicePayments).toContain("if(sequence!==loadSequence.current)return;");
    expect(invoicePayments).toContain("Supplier invoice payment records could not be loaded.");
    expect(invoicePayments).toContain("finally{setBusy(null);}");
    expect(invoicePayments).toContain("Browser storage is unavailable.");
    expect(invoicePayments).toContain("Retry using the same payment details; the request key is retained.");
    expect(invoicePayments).toContain("The ledger write succeeded; storage cleanup is best-effort.");
    expect(invoicePayments).toContain("Invoice dispute could not be resolved.");
  });

  it("keeps invoice review and payment actions on dedicated RPC workflows", () => {
    expect(reconciliation).toContain('rpc("review_lokli_supplier_tax_invoice"');
    expect(invoicePayments).toContain('rpc("record_lokli_supplier_invoice_payment"');
    expect(invoicePayments).toContain('rpc("set_lokli_supplier_invoice_due_date"');
    expect(invoicePayments).toContain('rpc("open_lokli_supplier_invoice_dispute"');
    expect(invoicePayments).toContain("No WhatsApp or SMS was sent.");
  });
});
