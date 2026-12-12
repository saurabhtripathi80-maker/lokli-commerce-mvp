import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Clock3, Image as ImageIcon, Truck } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

type CustomerBatchItem = { product_title: string; quantity_unit: string; quantity: number; delivered_quantity: number };
type CustomerBatch = {
  id: string;
  batch_number: number;
  status: string;
  dispatched_at: string | null;
  delivered_at: string | null;
  proof_storage_path: string | null;
  recipient_name: string | null;
  delivery_note: string | null;
  items: CustomerBatchItem[];
};
const when = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export function CustomerDeliveryBatchPanel({ orderId, onBatchesChange }: { orderId: string; onBatchesChange: (orderId: string, count: number) => void }) {
  const [batches, setBatches] = useState<CustomerBatch[]>([]);
  const [codes, setCodes] = useState<Record<string, { code: string; expiresAt: string }>>({});
  const [proofUrls, setProofUrls] = useState<Record<string, string>>({});
  const [proofErrors, setProofErrors] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setBatches([]);
    setProofUrls({});
    setProofErrors({});
    setCodes({});
    setError("");
    try {
      const supabase = getSupabaseClient();
      const { data, error: rpcError } = await supabase.rpc("get_lokli_customer_delivery_batches", { p_store_order_id: orderId });
      if (sequence !== loadSequence.current) return;
      if (rpcError) throw rpcError;
      const rows = (data ?? []) as CustomerBatch[];
      setBatches(rows);
      onBatchesChange(orderId, rows.length);

      const proofResults = await Promise.all(rows
        .filter(batch => Boolean(batch.proof_storage_path))
        .map(async batch => {
          const { data: signed, error: signedError } = await supabase.storage
            .from("delivery-proofs")
            .createSignedUrl(batch.proof_storage_path as string, 300);
          return { batchId: batch.id, url: signed?.signedUrl ?? "", error: signedError?.message ?? "" };
        }));
      if (sequence !== loadSequence.current) return;
      setProofUrls(Object.fromEntries(proofResults.filter(result => result.url).map(result => [result.batchId, result.url])));
      setProofErrors(Object.fromEntries(proofResults.filter(result => result.error).map(result => [result.batchId, "Proof photo is temporarily unavailable."])));
    } catch (e) {
      if (sequence === loadSequence.current) {
        setBatches([]);
        setProofUrls({});
        setProofErrors({});
        setError(e instanceof Error ? e.message : "Delivery batches could not be loaded.");
        onBatchesChange(orderId, 0);
      }
    }
  }, [orderId, onBatchesChange]);
  useEffect(() => {
    void load();
    return () => { loadSequence.current += 1; };
  }, [load]);

  const generate = async (batchId: string) => {
    const sequence = loadSequence.current;
    setBusyId(batchId); setError("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("issue_lokli_delivery_batch_otp", { p_batch_id: batchId });
      if (sequence !== loadSequence.current) return;
      if (rpcError) throw rpcError;
      const result = data as { code: string; expires_at: string };
      setCodes(current => ({ ...current, [batchId]: { code: result.code, expiresAt: result.expires_at } }));
    } catch (e) {
      if (sequence === loadSequence.current) setError(e instanceof Error ? e.message : "Delivery code could not be generated.");
    } finally { if (sequence === loadSequence.current) setBusyId(null); }
  };

  if (!batches.length && !error) return null;
  return <section className="mt-4 rounded-xl border border-[#cbdcc8] bg-white p-4">
    <div className="flex items-center gap-2"><Truck className="h-4 w-4 text-[#6253c1]"/><h4 className="text-sm font-semibold">Separate delivery trips</h4></div>
    <p className="mt-1 text-xs text-[#68736a]">Each batch has its own delivery status and one-time verification code.</p>
    {error ? <p role="alert" className="mt-3 rounded-lg bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p> : null}
    <div className="mt-3 space-y-3">{batches.map(batch => <article key={batch.id} className="rounded-lg border border-[#e3e8f1] bg-[#fbfcff] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-xs">Delivery batch #{batch.batch_number}</strong><span className="rounded-full bg-[#eaf3e7] px-2.5 py-1 text-[10px] font-semibold capitalize text-[#55705b]">{batch.status.replaceAll("_"," ")}</span></div>
      <div className="mt-2 space-y-1">{(batch.items ?? []).map((item,index) => <div key={index} className="flex justify-between gap-2 text-xs"><span>{item.product_title}</span><span className="text-[#68736a]">{Number(item.delivered_quantity)} / {Number(item.quantity)} {item.quantity_unit}</span></div>)}</div>
      {batch.dispatched_at ? <p className="mt-2 flex items-center gap-1 text-[10px] text-[#8792a8]"><Clock3 className="h-3 w-3"/>On the way since {when(batch.dispatched_at)}</p> : null}
      {batch.status === "out_for_delivery" ? <div className="mt-3 rounded-lg bg-[#eff6ec] p-3"><p className="text-xs font-semibold text-[#315e45]">Your delivery is on the way</p><p className="mt-1 text-[11px] text-[#55705b]">Generate this batch's code and share it only when these items reach you.</p>{codes[batch.id] ? <><p className="mt-3 text-center text-2xl font-bold tracking-[.35em] text-[#6253c1]">{codes[batch.id].code}</p><p className="mt-1 text-center text-[10px] text-[#718176]">Expires {when(codes[batch.id].expiresAt)}</p></> : null}<button type="button" disabled={busyId===batch.id} onClick={()=>void generate(batch.id)} className="mt-3 rounded-full bg-[#202c46] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{busyId===batch.id?"Generating…":codes[batch.id]?"Generate a new code":"Generate delivery code"}</button></div> : null}
      {batch.status === "delivered" ? <div className="mt-2 rounded-lg bg-[#f4f8f1] p-3">
        <p className="flex items-center gap-2 text-xs font-semibold text-[#55705b]"><CheckCircle2 className="h-4 w-4"/>This batch was delivered{batch.delivered_at ? " · "+when(batch.delivered_at) : ""}.</p>
        {batch.recipient_name ? <p className="mt-2 text-xs text-[#68736a]">Received by: <strong>{batch.recipient_name}</strong></p> : null}
        {batch.delivery_note ? <p className="mt-1 text-xs text-[#68736a]">Delivery note: {batch.delivery_note}</p> : null}
        {batch.proof_storage_path ? <div className="mt-3">
          {proofUrls[batch.id] ? <a href={proofUrls[batch.id]} target="_blank" rel="noopener noreferrer" className="inline-flex flex-col gap-2 text-xs font-semibold text-[#315e45]"><img src={proofUrls[batch.id]} alt={`Delivery proof for batch ${batch.batch_number}`} loading="lazy" className="max-h-48 max-w-full rounded-lg border border-[#dbe5d5] object-contain"/><span className="inline-flex items-center gap-1"><ImageIcon className="h-3.5 w-3.5"/>View delivery proof photo</span></a> : <p className="text-[11px] text-[#718176]">{proofErrors[batch.id] ?? "Loading delivery proof photo…"}</p>}
        </div> : null}
      </div> : null}
    </article>)}</div>
  </section>;
}
