import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, Truck } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

type DeliveryBatch = { id: string; batch_number: number; status: string; items?: Array<{ product_title: string; quantity: number; delivered_quantity: number; quantity_unit: string }> };

export function RetailerDeliveryCompletionPanel({ orderId, onCompleted }: { orderId: string; onCompleted: () => void | Promise<void> }) {
  const [batches, setBatches] = useState<DeliveryBatch[]>([]);
  const [recipientName, setRecipientName] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("get_lokli_order_delivery_batches", { p_store_order_id: orderId });
      if (rpcError) throw rpcError;
      setBatches(Array.isArray(data) ? data as DeliveryBatch[] : []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Delivery completion details could not be loaded."); }
    finally { setLoading(false); }
  }, [orderId]);
  useEffect(() => { void load(); }, [load]);
  const markDelivered = async () => {
    setBusy(true); setError(""); setSuccess("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("complete_lokli_delivery_test_mode", {
        p_store_order_id: orderId, p_recipient_name: recipientName.trim() || null, p_note: note.trim() || null,
      });
      if (rpcError) throw rpcError;
      const result = data as { error?: string } | null;
      if (result?.error) throw new Error(result.error);
      setSuccess("Testing mode: order marked delivered.");
      await onCompleted(); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Order delivery could not be completed."); }
    finally { setBusy(false); }
  };
  return <section className="mt-4 rounded-xl border border-[#cbdcc8] bg-white p-4">
    <div className="flex items-center justify-between gap-2">
      <h4 className="flex items-center gap-2 text-sm font-semibold"><Truck className="h-4 w-4 text-[#315e45]" />Complete delivery</h4>
      <button type="button" onClick={() => void load()} disabled={loading || busy} className="inline-flex items-center gap-1 rounded-full border border-[#dbe0d7] px-3 py-1.5 text-[10px] font-semibold disabled:opacity-50"><RefreshCw className="h-3 w-3" />Refresh</button>
    </div>
    <p className="mt-1 rounded-lg bg-[#fff7e8] p-2 text-xs text-[#89652b]">Testing mode: OTP verification is temporarily disabled. Use the button below to update the delivery status.</p>
    {error ? <p role="alert" className="mt-3 rounded-lg bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p> : null}
    {success ? <p role="status" className="mt-3 flex items-center gap-2 rounded-lg bg-[#eff6ec] p-3 text-xs font-semibold text-[#315e45]"><CheckCircle2 className="h-4 w-4" />{success}</p> : null}
    {loading ? <p className="mt-3 text-xs text-[#718176]">Loading delivery details…</p> : <>
      {batches.length ? <div className="mt-3 space-y-2">{batches.map(batch => <div key={batch.id} className="rounded-lg border border-[#e3e8e1] bg-[#fbfcf9] p-3">
        <div className="flex items-center justify-between gap-2"><strong className="text-xs">Delivery batch #{batch.batch_number}</strong><span className="text-[10px] capitalize text-[#718176]">{batch.status.replaceAll("_", " ")}</span></div>
        {batch.items?.map((item,index) => <p key={index} className="mt-1 text-[11px] text-[#68736a]">{item.product_title} · {Number(item.delivered_quantity)} / {Number(item.quantity)} {item.quantity_unit}</p>)}
      </div>)}</div> : null}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-[#68736a]">Received by (optional)<input value={recipientName} onChange={event => setRecipientName(event.target.value)} maxLength={120} placeholder="Person receiving the order" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-3 text-sm" /></label>
        <label className="text-xs font-semibold text-[#68736a]">Delivery note (optional)<input value={note} onChange={event => setNote(event.target.value)} maxLength={500} placeholder="Handover note" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-3 text-sm" /></label>
        <button type="button" onClick={() => void markDelivered()} disabled={busy} className="rounded-full bg-[#1d4837] px-4 py-3 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2">{busy ? "Updating status…" : "Mark as delivered"}</button>
      </div>
    </>}
  </section>;
}