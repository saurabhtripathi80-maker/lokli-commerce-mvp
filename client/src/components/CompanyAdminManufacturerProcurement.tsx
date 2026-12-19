import React, { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type PurchaseOrder = {
  id: string; po_number: string; status: string; buyer_name_snapshot: string | null;
  delivery_store_name_snapshot: string | null; expected_delivery_date: string | null;
  grand_total_paise: number; created_at: string; dispatched_at: string | null;
  received_at: string | null; dispatch_number: string | null; supplier_invoice_number: string | null;
  transporter_name: string | null; lr_number: string | null;
};
type Invoice = {
  id: string; purchase_order_id: string; po_number: string; invoice_number: string;
  invoice_date: string; invoice_total_paise: number; paid_amount_paise: number;
  payment_status: string; reconciliation_status: string; due_date: string | null;
  submitted_at: string | null; reviewed_at: string | null; review_note: string | null;
};
type Dispute = {
  id: string; invoice_id: string; purchase_order_id: string; status: string;
  reason: string; supplier_response: string | null; resolution_note: string | null;
  created_at: string; responded_at: string | null; resolved_at: string | null;
};
type Operations = {
  summary: {
    purchase_order_count: number; purchase_order_value_paise: number;
    invoice_count: number; invoice_value_paise: number; paid_amount_paise: number;
    outstanding_amount_paise: number; open_dispute_count: number;
  };
  purchase_orders: PurchaseOrder[];
  invoices: Invoice[];
  disputes: Dispute[];
};

const money = (paise: number) => "₹" + (Number(paise ?? 0) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const date = (value: string | null) => value ? new Date(value).toLocaleDateString("en-IN") : "—";
const statusClass = (status: string) => ["paid", "received", "resolved", "closed", "approved"].includes(status.toLowerCase())
  ? "bg-[#eaf3e8] text-[#356b45]" : ["rejected", "overdue", "disputed", "cancelled"].includes(status.toLowerCase())
  ? "bg-red-50 text-red-700" : "bg-[#f3f5f2] text-[#68776b]";

export default function CompanyAdminManufacturerProcurement({
  manufacturerOrganizationId,
  manufacturerName,
}: {
  manufacturerOrganizationId: string;
  manufacturerName: string;
}) {
  const [data, setData] = useState<Operations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: result, error: rpcError } = await getSupabaseClient().rpc(
        "get_lokli_company_admin_manufacturer_operations",
        { p_manufacturer_organization_id: manufacturerOrganizationId },
      );
      if (rpcError) throw rpcError;
      setData(result as Operations);
    } catch (cause) {
      setData(null);
      setError(cause instanceof Error ? cause.message : "Manufacturer procurement records could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [manufacturerOrganizationId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const summary = data?.summary;
  const cards = summary ? [
    ["Purchase orders", summary.purchase_order_count.toLocaleString("en-IN"), money(summary.purchase_order_value_paise) + " total value"],
    ["Supplier invoices", summary.invoice_count.toLocaleString("en-IN"), money(summary.invoice_value_paise) + " invoiced"],
    ["Payments recorded", money(summary.paid_amount_paise), "Against submitted invoices"],
    ["Outstanding", money(summary.outstanding_amount_paise), "Invoice balance due"],
    ["Open disputes", summary.open_dispute_count.toLocaleString("en-IN"), "Needs follow-up"],
  ] : [];

  return <section className="rounded-xl border border-[#e6ebe4] bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h3 className="text-sm font-semibold">Procurement & fulfilment</h3><p className="mt-1 text-[10px] text-[#87948a]">Live purchase orders, dispatches, invoices, payments and disputes for {manufacturerName}. Uses existing retailer/supplier transaction records.</p></div>
      <button type="button" onClick={() => void refresh()} disabled={loading} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold disabled:opacity-50">{loading ? "Refreshing…" : "Refresh"}</button>
    </div>
    {error ? <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-800">{error}</p> : null}
    {loading ? <p className="py-5 text-xs text-[#87948a]">Loading manufacturer transactions…</p> : data ? <>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map(([label,value,hint]) => <article key={label} className="rounded-xl border border-[#edf1ec] bg-[#fbfdfb] p-3"><p className="text-[9px] font-bold uppercase tracking-wide text-[#87948a]">{label}</p><p className="mt-2 text-lg font-semibold text-[#1d4932]">{value}</p><p className="mt-1 text-[9px] text-[#9aa69c]">{hint}</p></article>)}
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <div className="min-w-0"><h4 className="text-xs font-semibold">Recent purchase orders & dispatch</h4><div className="mt-2 space-y-2">
          {data.purchase_orders.map(po => <article key={po.id} className="rounded-lg border border-[#edf1ec] p-3">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-semibold">{po.po_number}</p><p className="mt-1 text-[10px] text-[#87948a]">{po.buyer_name_snapshot || "Buyer"} · {po.delivery_store_name_snapshot || "Store not specified"}</p></div><span className={"rounded-full px-2 py-1 text-[9px] font-semibold capitalize " + statusClass(po.status)}>{po.status.replaceAll("_"," ")}</span></div>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-[10px] text-[#718176]"><span>{money(po.grand_total_paise)}</span><span>Expected {date(po.expected_delivery_date)}</span></div>
            {po.dispatch_number ? <p className="mt-2 text-[10px] text-[#718176]">Dispatch {po.dispatch_number} · {po.transporter_name || "Transporter pending"} · LR {po.lr_number || "—"}</p> : <p className="mt-2 text-[10px] text-[#9aa69c]">No dispatch recorded yet.</p>}
          </article>)}
          {!data.purchase_orders.length ? <p className="rounded-lg bg-[#f7faf6] p-3 text-[10px] text-[#87948a]">No purchase orders recorded for this manufacturer.</p> : null}
        </div></div>
        <div className="min-w-0"><h4 className="text-xs font-semibold">Invoices & payment status</h4><div className="mt-2 space-y-2">
          {data.invoices.map(invoice => <article key={invoice.id} className="rounded-lg border border-[#edf1ec] p-3">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-semibold">{invoice.invoice_number}</p><p className="mt-1 text-[10px] text-[#87948a]">PO {invoice.po_number} · {date(invoice.invoice_date)}</p></div><span className={"rounded-full px-2 py-1 text-[9px] font-semibold capitalize " + statusClass(invoice.payment_status)}>{invoice.payment_status.replaceAll("_"," ")}</span></div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-[10px]"><p>Total <b>{money(invoice.invoice_total_paise)}</b></p><p>Paid <b>{money(invoice.paid_amount_paise)}</b></p><p>Balance <b>{money(Math.max(0,invoice.invoice_total_paise-invoice.paid_amount_paise))}</b></p><p>Due <b>{date(invoice.due_date)}</b></p></div>
            <p className="mt-2 text-[9px] text-[#87948a]">Reconciliation: {invoice.reconciliation_status.replaceAll("_"," ")}{invoice.review_note ? " · " + invoice.review_note : ""}</p>
          </article>)}
          {!data.invoices.length ? <p className="rounded-lg bg-[#f7faf6] p-3 text-[10px] text-[#87948a]">No supplier invoices recorded for this manufacturer.</p> : null}
        </div></div>
      </div>
      <div className="mt-4"><h4 className="text-xs font-semibold">Invoice disputes & claims</h4><div className="mt-2 space-y-2">
        {data.disputes.map(dispute => <article key={dispute.id} className="rounded-lg border border-[#edf1ec] p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold">Dispute · {date(dispute.created_at)}</p><span className={"rounded-full px-2 py-1 text-[9px] font-semibold capitalize " + statusClass(dispute.status)}>{dispute.status.replaceAll("_"," ")}</span></div><p className="mt-2 text-[10px] text-[#657468]">{dispute.reason}</p>{dispute.supplier_response ? <p className="mt-1 text-[10px] text-[#87948a]">Supplier response: {dispute.supplier_response}</p> : null}{dispute.resolution_note ? <p className="mt-1 text-[10px] text-[#87948a]">Resolution: {dispute.resolution_note}</p> : null}</article>)}
        {!data.disputes.length ? <p className="rounded-lg bg-[#f7faf6] p-3 text-[10px] text-[#87948a]">No invoice disputes recorded for this manufacturer.</p> : null}
      </div></div>
      <p className="mt-3 text-[9px] text-[#9aa69c]">Read-only Admin oversight. PO acceptance, dispatch, invoice review and payment recording remain in their existing authorized operational workflows.</p>
    </> : null}
  </section>;
}
