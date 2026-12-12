import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Package, RefreshCw, Truck, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type OrderLine = {
  id: string; product_title_snapshot: string; sku_code_snapshot: string;
  quantity_unit_snapshot: string; accepted_quantity: number; fulfilment_status: string;
};
type BatchLine = {
  id: string; store_order_item_id: string; product_title: string; sku_code: string;
  quantity_unit: string; quantity: number; delivered_quantity: number; status: string;
};
type DeliveryBatch = {
  id: string; store_order_id: string; batch_number: number; status: string;
  delivery_assignee_user_id: string; assignee_name: string; assignee_phone: string | null;
  note: string | null; dispatched_at: string | null; delivered_at: string | null;
  items: BatchLine[];
};
type DeliveryMember = { user_id: string; full_name: string; phone: string | null; role: string };

const when = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const proofMimeExtensions: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
};
const proofMaxBytes = 5 * 1024 * 1024;

export function SupabaseDeliveryBatchManager({
  storeId, orderId, orderStatus, billingStatus, team, canManage, defaultAssignee, onRefresh, onBatchesChange,
}: {
  storeId: string; orderId: string; orderStatus: string; billingStatus: string;
  team: DeliveryMember[]; canManage: boolean; defaultAssignee: string | null;
  onRefresh: () => void; onBatchesChange: (orderId: string, count: number) => void;
}) {
  const { user } = useSupabaseAuth();
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [batches, setBatches] = useState<DeliveryBatch[]>([]);
  const [assignee, setAssignee] = useState(defaultAssignee ?? "");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [otp, setOtp] = useState<Record<string, string>>({});
  const [proofFiles, setProofFiles] = useState<Record<string, File | null>>({});
  const [recipientNames, setRecipientNames] = useState<Record<string, string>>({});
  const [deliveryNotes, setDeliveryNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const loadSequence = useRef(0);
  const loadedScope = useRef("");
  const currentScope = storeId + ":" + orderId;
  const currentScopeRef = useRef(currentScope);
  currentScopeRef.current = currentScope;

  const load = useCallback(async () => {
    const scope = storeId + ":" + orderId;
    // An action started for a previous order may finish after the component has
    // switched orders. Do not let its recovery refresh invalidate the new load.
    if (scope !== currentScopeRef.current) return;
    const sequence = ++loadSequence.current;
    if (scope !== loadedScope.current) {
      loadedScope.current = scope;
      setLines([]); setBatches([]); setQuantities({}); setOtp({}); setProofFiles({});
      setRecipientNames({}); setDeliveryNotes({}); setNote(""); setBusy(false); setError("");
      setAssignee(defaultAssignee ?? "");
    }
    setLoading(true); setError("");
    try {
      const supabase = getSupabaseClient();
      const [lineResult, batchResult] = await Promise.all([
        supabase.from("store_order_items")
          .select("id,product_title_snapshot,sku_code_snapshot,quantity_unit_snapshot,accepted_quantity,fulfilment_status")
          .eq("store_id", storeId).eq("store_order_id", orderId).order("created_at"),
        supabase.rpc("get_lokli_order_delivery_batches", { p_store_order_id: orderId }),
      ]);
      if (sequence !== loadSequence.current) return;
      if (lineResult.error) throw lineResult.error;
      if (batchResult.error) throw batchResult.error;
      const batchRows = (batchResult.data ?? []) as DeliveryBatch[];
      setLines((lineResult.data ?? []) as OrderLine[]);
      setBatches(batchRows);
      onBatchesChange(orderId, batchRows.length);
    } catch (e) {
      if (sequence === loadSequence.current) {
        const message = e instanceof Error ? e.message : "Delivery batches could not be loaded.";
        setLines([]); setBatches([]); setError(message); onBatchesChange(orderId, 0);
      }
    } finally { if (sequence === loadSequence.current) setLoading(false); }
  }, [storeId, orderId, onBatchesChange, defaultAssignee]);

  useEffect(() => {
    void load();
    return () => { loadSequence.current += 1; };
  }, [load]);
  const allocated = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const batch of batches) {
      if (batch.status === "cancelled") continue;
      for (const item of batch.items ?? []) totals[item.store_order_item_id] = (totals[item.store_order_item_id] ?? 0) + Number(item.quantity);
    }
    return totals;
  }, [batches]);
  const remaining = (line: OrderLine) => Math.max(0, Number(line.accepted_quantity) - (allocated[line.id] ?? 0));
  const canCreate = canManage && billingStatus === "billed" && ["ready_for_dispatch", "out_for_delivery"].includes(orderStatus);
  const create = async () => {
    const enteredLines = lines.filter(line => (quantities[line.id] ?? "").trim() !== "");
    if (!enteredLines.length || !assignee) { toast.error("Choose at least one quantity and a delivery team member."); return; }
    const selected = enteredLines.map(line => ({ store_order_item_id: line.id, quantity: Number(quantities[line.id]) }));
    if (selected.some(line => !Number.isFinite(line.quantity) || line.quantity <= 0)) {
      toast.error("Every entered batch quantity must be a positive number."); return;
    }
    const invalid = selected.some(line => {
      const source = lines.find(item => item.id === line.store_order_item_id);
      return !source || line.quantity > remaining(source);
    });
    if (invalid) { toast.error("A batch quantity exceeds the remaining accepted quantity."); return; }
    setBusy(true);
    try {
      const { error } = await getSupabaseClient().rpc("create_lokli_order_delivery_batch", {
        p_store_order_id: orderId, p_assignee_user_id: assignee, p_items: selected, p_note: note.trim() || null,
      });
      if (error) throw error;
      toast.success("Delivery batch created.");
      setQuantities({}); setNote(""); await load(); onRefresh();
    } catch (e) {
      toast.error((e instanceof Error ? e.message : "Delivery batch could not be created.") + " Refreshing delivery state to check whether the request was saved.");
      await load(); onRefresh();
    }
    finally { setBusy(false); }
  };

  const dispatch = async (batchId: string) => {
    setBusy(true);
    try {
      const { error } = await getSupabaseClient().rpc("dispatch_lokli_order_delivery_batch", { p_batch_id: batchId });
      if (error) throw error;
      toast.success("Batch dispatched. Customer can now generate its delivery OTP.");
      await load(); onRefresh();
    } catch (e) {
      toast.error((e instanceof Error ? e.message : "Batch could not be dispatched.") + " Refreshing delivery state to check whether the request was saved.");
      await load(); onRefresh();
    }
    finally { setBusy(false); }
  };

  const cancelBatch = async (batchId: string) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { data, error } = await getSupabaseClient().rpc("cancel_lokli_order_delivery_batch", { p_batch_id: batchId });
      if (error) throw error;
      const result = data as { status?: string; reallocation_allowed?: boolean };
      if (result?.status !== "cancelled" || !result?.reallocation_allowed) {
        throw new Error("Batch cancellation could not be confirmed.");
      }
      toast.success("Staged batch cancelled. Its quantities are available for a new batch.");
      await load();
      onRefresh();
    } catch (e) {
      toast.error((e instanceof Error ? e.message : "Delivery batch could not be cancelled.") + " Refreshing delivery state to reconcile the result.");
      await load(); onRefresh();
    } finally { setBusy(false); }
  };

  const failDeliveryAttempt = async (batchId: string) => {
    if (!canManage && batches.find(batch => batch.id === batchId)?.delivery_assignee_user_id !== user?.id) return;
    const reason = window.prompt("Briefly record why this delivery attempt could not be completed (max 500 characters):");
    if (reason === null) return;
    const trimmedReason = reason.trim();
    if (!trimmedReason || trimmedReason.length > 500) {
      toast.error("Enter a reason of 1–500 characters.");
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await getSupabaseClient().rpc("fail_lokli_order_delivery_batch", {
        p_batch_id: batchId,
        p_reason: trimmedReason,
      });
      if (error) throw error;
      const result = data as { delivery_attempt_failed?: boolean; reallocation_allowed?: boolean };
      if (!result?.delivery_attempt_failed || !result?.reallocation_allowed) {
        throw new Error("Failed delivery attempt could not be confirmed.");
      }
      toast.success("Failed attempt recorded. The quantities are available for a new delivery batch.");
      await load();
      onRefresh();
    } catch (e) {
      toast.error((e instanceof Error ? e.message : "Delivery attempt could not be recorded.") + " Refreshing delivery state to reconcile the result.");
      await load(); onRefresh();
    } finally { setBusy(false); }
  };

  const selectProof = (batchId: string, file: File | null) => {
    if (!file) {
      setProofFiles(current => ({ ...current, [batchId]: null }));
      return;
    }
    if (!proofMimeExtensions[file.type]) {
      toast.error("Choose a JPG, PNG or WebP photo.");
      return;
    }
    if (file.size > proofMaxBytes) {
      toast.error("Delivery proof photo must be 5 MB or smaller.");
      return;
    }
    setProofFiles(current => ({ ...current, [batchId]: file }));
  };

  const complete = async (batchId: string) => {
    const code = otp[batchId] ?? "";
    if (!/^\d{6}$/.test(code)) { toast.error("Enter the customer's six-digit delivery code."); return; }
    const recipient = (recipientNames[batchId] ?? "").trim();
    const deliveryNote = (deliveryNotes[batchId] ?? "").trim();
    if (recipient.length > 120 || deliveryNote.length > 500) {
      toast.error("Recipient name or delivery note is too long.");
      return;
    }
    setBusy(true);
    const supabase = getSupabaseClient();
    let proofPath: string | null = null;
    try {
      const file = proofFiles[batchId];
      if (file) {
        const extension = proofMimeExtensions[file.type];
        proofPath = `${storeId}/${orderId}/${batchId}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("delivery-proofs").upload(proofPath, file, {
          cacheControl: "3600", contentType: file.type, upsert: false,
        });
        if (uploadError) throw uploadError;
      }
      const { data, error } = await supabase.rpc("complete_lokli_delivery_batch_verified", {
        p_batch_id: batchId, p_otp: code, p_proof_storage_path: proofPath,
        p_recipient_name: recipient || null, p_note: deliveryNote || null,
      });
      if (error) throw error;
      const result = data as { error?: string; batch_status?: string; order_fully_delivered?: boolean } | null;
      if (result?.error) throw new Error(result.error);
      if (result?.batch_status !== "delivered") {
        throw new Error("Delivery confirmation could not be verified. Refresh the order before trying again.");
      }
      toast.success(result.order_fully_delivered ? "All batches delivered. Order completed." : "This delivery batch is verified.");
      setOtp(current => ({ ...current, [batchId]: "" }));
      setProofFiles(current => ({ ...current, [batchId]: null }));
      setRecipientNames(current => ({ ...current, [batchId]: "" }));
      setDeliveryNotes(current => ({ ...current, [batchId]: "" }));
      await load(); onRefresh();
    } catch (e) {
      // A timed-out RPC may already have committed delivery and linked this object.
      // Never delete proof after an ambiguous response: that could erase the evidence
      // referenced by a successfully delivered batch. Refresh to reconcile server state.
      const message = e instanceof Error ? e.message : "Delivery verification failed.";
      toast.error(proofPath
        ? message + " The uploaded proof was retained safely; refresh the order before retrying."
        : message);
      await load();
      onRefresh();
    } finally { setBusy(false); }
  };

  return <section className="mt-5 border-t border-[#edf0ea] pt-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-sm font-semibold">Split delivery batches</h4><p className="mt-1 text-[11px] text-[#718176]">Deliver billed and accepted quantities in separate trips. The order closes only after every accepted quantity is delivered.</p></div><button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50"><RefreshCw className="h-3 w-3"/>Refresh</button></div>
    {error ? <p role="alert" className="mt-3 rounded-lg bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p> : null}
    {loading ? <p className="mt-3 text-xs text-[#718176]">Loading delivery batches…</p> : batches.length ? <div className="mt-3 space-y-3">{batches.map(batch => <article key={batch.id} className="rounded-xl border border-[#dbe0d7] bg-[#fbfcf9] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Package className="h-4 w-4 text-[#55705b]"/><strong className="text-sm">Batch #{batch.batch_number}</strong></div><span className="rounded-full bg-[#eff6ec] px-2.5 py-1 text-[10px] font-semibold capitalize text-[#315e45]">{batch.status.replaceAll("_"," ")}</span></div>
      <p className="mt-1 text-[11px] text-[#68736a]">Assigned to {batch.assignee_name}{batch.assignee_phone ? " · "+batch.assignee_phone : ""}</p>
      <div className="mt-2 space-y-1">{(batch.items ?? []).map(item => <div key={item.id} className="flex justify-between gap-2 text-xs"><span>{item.product_title}</span><span className="font-semibold">{Number(item.delivered_quantity)} / {Number(item.quantity)} {item.quantity_unit}</span></div>)}</div>
      {batch.dispatched_at ? <p className="mt-2 text-[10px] text-[#8792a8]">Dispatched {when(batch.dispatched_at)}</p> : null}
      {batch.delivered_at ? <p className="mt-1 text-[10px] text-[#8792a8]">Delivered {when(batch.delivered_at)}</p> : null}
      {batch.status === "staged" && (canManage || batch.delivery_assignee_user_id === user?.id) ? <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void dispatch(batch.id)} className="inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-4 py-2 text-[11px] font-semibold text-white disabled:opacity-50"><Truck className="h-3.5 w-3.5"/>Dispatch this batch</button>
        {canManage ? <button type="button" disabled={busy} onClick={() => void cancelBatch(batch.id)} className="rounded-full border border-[#d7a49a] px-4 py-2 text-[11px] font-semibold text-[#9a4934] disabled:opacity-50">Cancel staged batch</button> : null}
      </div> : null}
      {batch.status === "cancelled" ? <p className="mt-2 rounded-lg bg-[#f3f5f1] p-2 text-[10px] text-[#68736a]">Batch cancelled. Its quantities are released and can be allocated to another delivery batch.</p> : null}
      {batch.status === "out_for_delivery" && (canManage || batch.delivery_assignee_user_id === user?.id) ? <div className="mt-3 space-y-2">
        <button type="button" disabled={busy} onClick={() => void failDeliveryAttempt(batch.id)} className="rounded-full border border-[#d7a49a] px-3 py-2 text-[11px] font-semibold text-[#9a4934] disabled:opacity-50">Record failed delivery attempt</button>
        <div className="flex flex-wrap gap-2"><input aria-label={`OTP for batch ${batch.batch_number}`} value={otp[batch.id] ?? ""} onChange={e => setOtp(current => ({ ...current, [batch.id]: e.target.value.replace(/\D/g,"").slice(0,6) }))} inputMode="numeric" maxLength={6} placeholder="Customer 6-digit OTP" className="min-w-0 flex-1 rounded-lg border border-[#dbe0d7] bg-white px-3 py-2 text-xs tracking-[.2em]"/><button type="button" disabled={busy || (otp[batch.id] ?? "").length !== 6} onClick={() => void complete(batch.id)} className="rounded-full bg-[#1d4837] px-4 py-2 text-[11px] font-semibold text-white disabled:opacity-50"><CheckCircle2 className="mr-1 inline h-3.5 w-3.5"/>Verify delivery</button></div>
        <label className="block text-[11px] font-semibold text-[#68736a]">Recipient name (optional)<input value={recipientNames[batch.id] ?? ""} onChange={e => setRecipientNames(current => ({ ...current, [batch.id]: e.target.value.slice(0,120) }))} maxLength={120} placeholder="Who received the order?" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-2.5 text-xs"/></label>
        <label className="block text-[11px] font-semibold text-[#68736a]">Delivery note (optional)<input value={deliveryNotes[batch.id] ?? ""} onChange={e => setDeliveryNotes(current => ({ ...current, [batch.id]: e.target.value.slice(0,500) }))} maxLength={500} placeholder="Handover note" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-2.5 text-xs"/></label>
        <div className="rounded-lg border border-dashed border-[#cbd5c8] bg-white p-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#315e45]"><Upload className="h-4 w-4"/>Attach delivery proof photo (optional)<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e => selectProof(batch.id, e.target.files?.[0] ?? null)}/></label>
          <p className="mt-1 text-[10px] text-[#718176]">JPG, PNG or WebP · up to 5 MB · private to this order and batch.</p>
          {proofFiles[batch.id] ? <div className="mt-2 flex items-center justify-between gap-2 rounded-md bg-[#f3f6f0] px-2.5 py-2 text-[11px]"><span className="min-w-0 truncate">{proofFiles[batch.id]?.name}</span><button type="button" aria-label="Remove selected proof photo" onClick={() => selectProof(batch.id,null)} className="rounded-full p-1 text-[#718176]"><X className="h-3.5 w-3.5"/></button></div> : null}
        </div>
      </div> : null}
    </article>)}</div> : <p className="mt-3 rounded-xl border border-dashed border-[#dbe0d7] p-3 text-xs text-[#718176]">No delivery batches yet. Create the first batch after billing to start split delivery.</p>}
    {canCreate ? <div className="mt-4 rounded-xl border border-[#dbe0d7] bg-white p-3">
      <h5 className="text-xs font-semibold">Create another delivery batch</h5>
      <label className="mt-3 block text-xs font-semibold text-[#68736a]">Delivery team member<select value={assignee} onChange={e => setAssignee(e.target.value)} className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-2.5 text-xs"><option value="">Select active team member</option>{team.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name} · {member.role}</option>)}</select></label>
      <div className="mt-3 space-y-2">{lines.map(line => { const left = remaining(line); return <label key={line.id} className="grid grid-cols-[1fr_100px] items-center gap-3 text-xs"><span><strong>{line.product_title_snapshot}</strong><span className="block text-[10px] text-[#718176]">{line.sku_code_snapshot} · Remaining to allocate: {left} {line.quantity_unit_snapshot}</span></span><input type="number" min="0" max={left} step="0.001" value={quantities[line.id] ?? ""} onChange={e => setQuantities(current => ({ ...current, [line.id]: e.target.value }))} disabled={left <= 0} placeholder="Qty" className="w-full rounded-lg border border-[#dbe0d7] p-2 text-xs disabled:bg-[#f3f5f1]"/></label>; })}</div>
      <label className="mt-3 block text-xs font-semibold text-[#68736a]">Batch note (optional)<input value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="Trip / handover note" className="mt-1 w-full rounded-lg border border-[#dbe0d7] p-2.5 text-xs"/></label>
      <button type="button" disabled={busy || !assignee || !lines.some(line => Number(quantities[line.id] ?? 0) > 0)} onClick={() => void create()} className="mt-3 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Create delivery batch"}</button>
      {billingStatus !== "billed" ? <p className="mt-2 text-[10px] text-[#a14a33]">POS bill complete hone ke baad batch create hoga.</p> : null}
    </div> : null}
  </section>;
}
