import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, Truck } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

type DeliveryBatch = {
  id: string;
  batch_number: number;
  status: string;
  assignee_name?: string;
  items?: Array<{ product_title: string; quantity: number; delivered_quantity: number; quantity_unit: string }>;
};

export function RetailerDeliveryCompletionPanel({ orderId, onCompleted }: {
  orderId: string;
  onCompleted: () => void | Promise<void>;
}) {
  const [batches, setBatches] = useState<DeliveryBatch[]>([]);
  const [code, setCode] = useState("");
  const [batchCodes, setBatchCodes] = useState<Record<string, string>>({});
  const [recipientName, setRecipientName] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("get_lokli_order_delivery_batches", {
        p_store_order_id: orderId,
      });
      if (rpcError) throw rpcError;
      setBatches(Array.isArray(data) ? data as DeliveryBatch[] : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Delivery completion details could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => { void load(); }, [load]);

  const completeOrder = async () => {
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the customer's six-digit delivery code.");
      return;
    }
    setBusyId(orderId);
    setError("");
    setSuccess("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("complete_lokli_delivery_verified", {
        p_store_order_id: orderId,
        p_otp: code,
        p_proof_storage_path: null,
        p_recipient_name: recipientName.trim() || null,
        p_note: note.trim() || null,
      });
      if (rpcError) throw rpcError;
      const result = data as { error?: string } | null;
      if (result?.error) throw new Error(result.error);
      setSuccess("Delivery verified and order marked delivered.");
      setCode("");
      await onCompleted();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Order delivery could not be completed.");
    } finally {
      setBusyId(null);
    }
  };

  const completeBatch = async (batch: DeliveryBatch) => {
    const otp = batchCodes[batch.id] ?? "";
    if (!/^\d{6}$/.test(otp)) {
      setError(`Enter the six-digit customer code for batch #${batch.batch_number}.`);
      return;
    }
    setBusyId(batch.id);
    setError("");
    setSuccess("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("complete_lokli_delivery_batch_verified", {
        p_batch_id: batch.id,
        p_otp: otp,
        p_proof_storage_path: null,
        p_recipient_name: recipientName.trim() || null,
        p_note: note.trim() || null,
      });
      if (rpcError) throw rpcError;
      const result = data as { error?: string; order_fully_delivered?: boolean } | null;
      if (result?.error) throw new Error(result.error);
      setSuccess(result?.order_fully_delivered
        ? "All delivery batches are verified. Order marked delivered."
        : `Delivery batch #${batch.batch_number} verified.`);
      setBatchCodes(current => ({ ...current, [batch.id]: "" }));
      await onCompleted();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Delivery batch could not be completed.");
    } finally {
      setBusyId(null);
    }
  };

  return <section className="mt-4 rounded-xl border border-[#cbdcc8] bg-white p-4">
    <div className="flex items-center justify-between gap-2">
      <h4 className="flex items-center gap-2 text-sm font-semibold"><Truck className="h-4 w-4 text-[#315e45]" />Complete delivery</h4>
      <button type="button" onClick={() => void load()} disabled={loading || Boolean(busyId)} className="inline-flex items-center gap-1 rounded-full border border-[#dbe0d7] px-3 py-1.5 text-[10px] font-semibold disabled:opacity-50"><RefreshCw className="h-3 w-3" />Refresh</button>
    </div>
    <p className="mt-1 text-xs text-[#68736a]">Verify the customer's one-time code before marking delivery complete.</p>
    {error ? <p role="alert" className="mt-3 rounded-lg bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p> : null}
    {success ? <p role="status" className="mt-3 flex items-center gap-2 rounded-lg bg-[#eff6ec] p-3 text-xs font-semibold text-[#315e45]"><CheckCircle2 className="h-4 w-4" />{success}</p> : null}
    {loading ? <p className="mt-3 text-xs text-[#718176]">Loading delivery details…</p> : batches.length === 0 ? <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="text-xs font-semibold text-[#68736a]">Customer delivery code
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-3 text-sm tracking-[.2em]" />
      </label>
      <label className="text-xs font-semibold text-[#68736a]">Received by (optional)
        <input value={recipientName} onChange={event => setRecipientName(event.target.value)} maxLength={120} placeholder="Recipient name" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-3 text-sm" />
      </label>
      <label className="text-xs font-semibold text-[#68736a] sm:col-span-2">Delivery note (optional)
        <input value={note} onChange={event => setNote(event.target.value)} maxLength={300} placeholder="Add delivery confirmation note" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-3 text-sm" />
      </label>
      <button type="button" onClick={() => void completeOrder()} disabled={Boolean(busyId) || code.length !== 6} className="rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2">{busyId === orderId ? "Verifying…" : "Verify code & mark delivered"}</button>
    </div> : <div className="mt-3 space-y-3">
      {batches.map(batch => <div key={batch.id} className="rounded-lg border border-[#e3e8e1] bg-[#fbfcf9] p-3">
        <div className="flex items-center justify-between gap-2"><strong className="text-xs">Delivery batch #{batch.batch_number}</strong><span className="text-[10px] capitalize text-[#718176]">{batch.status.replaceAll("_", " ")}</span></div>
        {batch.items?.map((item,index) => <p key={index} className="mt-1 text-[11px] text-[#68736a]">{item.product_title} · {Number(item.delivered_quantity)} / {Number(item.quantity)} {item.quantity_unit}</p>)}
        {batch.status === "out_for_delivery" ? <div className="mt-3 flex flex-wrap gap-2">
          <input inputMode="numeric" maxLength={6} value={batchCodes[batch.id] ?? ""} onChange={event => setBatchCodes(current => ({ ...current, [batch.id]: event.target.value.replace(/\D/g, "").slice(0, 6) }))} placeholder="Customer code" className="min-w-0 flex-1 rounded-lg border border-[#dbe0d7] bg-white p-2 text-xs tracking-[.15em]" />
          <button type="button" onClick={() => void completeBatch(batch)} disabled={Boolean(busyId) || (batchCodes[batch.id] ?? "").length !== 6} className="rounded-full bg-[#1d4837] px-3 py-2 text-[11px] font-semibold text-white disabled:opacity-50">{busyId === batch.id ? "Verifying…" : "Verify & complete batch"}</button>
        </div> : null}
      </div>)}
      <label className="block text-xs font-semibold text-[#68736a]">Received by (optional)
        <input value={recipientName} onChange={event => setRecipientName(event.target.value)} maxLength={120} placeholder="Recipient name" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-3 text-sm" />
      </label>
      <label className="block text-xs font-semibold text-[#68736a]">Delivery note (optional)
        <input value={note} onChange={event => setNote(event.target.value)} maxLength={500} placeholder="Add delivery confirmation note" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-3 text-sm" />
      </label>
    </div>}
  </section>;
}
