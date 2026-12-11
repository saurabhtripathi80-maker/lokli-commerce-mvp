import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Wallet, ArrowDownToLine, ArrowUpFromLine, LockKeyhole, Clock3 } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";

type Shift = {
  id: string; store_id: string; cashier_id: string; opening_cash_paise: number;
  opened_at: string; status: "open" | "closed"; closing_cash_paise: number | null;
  expected_cash_paise: number | null; variance_paise: number | null;
  closed_at: string | null; close_note: string | null;
};
type Snapshot = {
  shift: Shift | null; cash_sales_paise: number; khata_cash_paise: number;
  cash_refunds_paise: number; paid_in_paise: number; paid_out_paise: number;
  expected_cash_paise: number;
};
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(paise || 0) / 100);
const stamp = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
const rupeesToPaise = (value: string) => {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value.trim())) return null;
  const amount = Math.round(Number(value) * 100);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
};
const panel = "rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5";
const field = "mt-1 w-full rounded-xl border border-[#dbe0d7] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#78977d]";

export function SupabaseCashRegister({ storeId, storeName }: { storeId: string; storeName: string }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState("0");
  const [counted, setCounted] = useState("");
  const [closeNote, setCloseNote] = useState("");
  const [direction, setDirection] = useState<"paid_in" | "paid_out">("paid_out");
  const [movementAmount, setMovementAmount] = useState("");
  const [movementReason, setMovementReason] = useState("");
  const [saving, setSaving] = useState(false);\n  const [pendingMovement, setPendingMovement] = useState<{ shiftId: string; direction: "paid_in" | "paid_out"; amount: number; reason: string; requestId: string } | null>(null);
  const [lastClosed, setLastClosed] = useState<Shift | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await getSupabaseClient().rpc("get_lokli_cash_register", { p_store_id: storeId });
      if (error) throw error;
      setSnapshot(data as Snapshot);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Cash register could not be loaded.");
    } finally { setLoading(false); }
  }, [storeId]);
  useEffect(() => { void load(); }, [load]);

  const expected = Number(snapshot?.expected_cash_paise || 0);
  const countedPaise = useMemo(() => rupeesToPaise(counted), [counted]);
  const variance = countedPaise === null ? null : countedPaise - expected;

  const startShift = async () => {
    const amount = rupeesToPaise(opening);
    if (amount === null) { toast.error("Opening cash amount is invalid."); return; }
    setSaving(true);
    try {
      const { error } = await getSupabaseClient().rpc("start_lokli_cash_register", {
        p_store_id: storeId, p_opening_cash_paise: amount, p_request_id: crypto.randomUUID(), p_note: null
      });
      if (error) throw error;
      toast.success("Cash shift opened. Opening float recorded.");
      setLastClosed(null);
      await load();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not open the shift."); }
    finally { setSaving(false); }
  };

  const recordMovement = async () => {
    const shift = snapshot?.shift;
    const amount = rupeesToPaise(movementAmount);
    if (!shift || amount === null || amount <= 0 || movementReason.trim().length < 3) {
      toast.error("Enter a valid amount and reason (at least 3 characters)."); return;
    }
    const reason = movementReason.trim();
    if (pendingMovement && (pendingMovement.shiftId !== shift.id || pendingMovement.direction !== direction || pendingMovement.amount !== amount || pendingMovement.reason !== reason)) {
      toast.error("A previous cash movement is awaiting retry. Keep its original details until it succeeds.");
      return;
    }
    const request = pendingMovement ?? { shiftId: shift.id, direction, amount, reason, requestId: crypto.randomUUID() };
    if (!pendingMovement) setPendingMovement(request);
    setSaving(true);
    try {
      const { error } = await getSupabaseClient().rpc("record_lokli_cash_register_movement", {
        p_shift_id: request.shiftId, p_direction: request.direction, p_amount_paise: request.amount,
        p_reason: request.reason, p_request_id: request.requestId
      });
      if (error) throw error;
      toast.success(request.direction === "paid_in" ? "Cash added to register." : "Cash paid out recorded.");
      setPendingMovement(null);
      setMovementAmount(""); setMovementReason("");
      await load();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Cash movement could not be saved. Retry without changing its details."); }
    finally { setSaving(false); }
  };

  const closeShift = async () => {
    const shift = snapshot?.shift;
    if (!shift || countedPaise === null) { toast.error("Enter the physical cash counted at the counter."); return; }
    if (variance !== 0 && closeNote.trim().length < 3) { toast.error("Explain the cash difference before closing."); return; }
    setSaving(true);
    try {
      const { data, error } = await getSupabaseClient().rpc("close_lokli_cash_register", {
        p_shift_id: shift.id, p_counted_cash_paise: countedPaise,
        p_close_note: closeNote.trim() || null, p_request_id: crypto.randomUUID()
      });
      if (error) throw error;
      const result = data as Snapshot;
      setLastClosed(result.shift);
      toast.success("Shift closed and cash reconciliation saved.");
      setCounted(""); setCloseNote("");
      await load();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Shift could not be closed."); }
    finally { setSaving(false); }
  };

  if (loading && !snapshot) return <div className={panel}>Loading your cash register…</div>;
  const shift = snapshot?.shift;
  const rows = [
    ["Opening float", Number(shift?.opening_cash_paise || 0), "base"],
    ["Cash POS / COD receipts", Number(snapshot?.cash_sales_paise || 0), "in"],
    ["Khata cash repayments", Number(snapshot?.khata_cash_paise || 0), "in"],
    ["Cash paid-in", Number(snapshot?.paid_in_paise || 0), "in"],
    ["Cash refunds", Number(snapshot?.cash_refunds_paise || 0), "out"],
    ["Cash paid-out", Number(snapshot?.paid_out_paise || 0), "out"],
  ] as const;

  return <main className="min-h-screen bg-[#f4f6f1] text-[#20382c]">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#6d836f]">Retailer · Cash control</p><h2 className="mt-1 text-2xl font-semibold">{storeName} Cash Register</h2><p className="mt-1 text-sm text-[#718176]">One cashier shift at a time · India timezone · Amounts in INR</p></div>
      <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button>
    </header>

    {!shift ? <section className={panel + " mt-5 max-w-2xl"}>
      <div className="flex items-center gap-2"><Wallet className="h-5 w-5 text-[#47724f]"/><h3 className="font-semibold">Open a new cashier shift</h3></div>
      <p className="mt-2 text-sm text-[#718176]">Count the cash already present in your drawer before accepting cash collections. This becomes the opening float.</p>
      <label className="mt-4 block text-xs font-semibold text-[#68736a]">Opening cash (₹)<input className={field} inputMode="decimal" value={opening} onChange={e=>setOpening(e.target.value)} placeholder="e.g. 2000.00"/></label>
      <button type="button" disabled={saving} onClick={()=>void startShift()} className="mt-4 rounded-full bg-[#1d4837] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{saving?"Opening…":"Open shift"}</button>
      {lastClosed ? <div className="mt-5 rounded-xl bg-[#f1f5ee] p-3 text-sm"><strong>Last shift closed</strong><p className="mt-1 text-xs text-[#718176]">{stamp(lastClosed.closed_at!)} · Closing cash {money(Number(lastClosed.closing_cash_paise))} · Variance {money(Number(lastClosed.variance_paise))}</p></div> : null}
    </section> : <>
      <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <article className={panel}><p className="text-xs text-[#718176]">Expected drawer cash</p><p className="mt-2 text-2xl font-semibold">{money(expected)}</p><p className="mt-1 text-[11px] text-[#718176]">Calculated from existing ledgers</p></article>
        <article className={panel}><p className="text-xs text-[#718176]">Opening float</p><p className="mt-2 text-2xl font-semibold">{money(Number(shift.opening_cash_paise))}</p><p className="mt-1 text-[11px] text-[#718176]">Opened {stamp(shift.opened_at)}</p></article>
        <article className={panel}><p className="text-xs text-[#718176]">Cash received</p><p className="mt-2 text-2xl font-semibold">{money(Number(snapshot?.cash_sales_paise||0)+Number(snapshot?.khata_cash_paise||0)+Number(snapshot?.paid_in_paise||0))}</p><p className="mt-1 text-[11px] text-[#718176]">POS / COD + Khata + paid-in</p></article>
        <article className={panel}><p className="text-xs text-[#718176]">Cash outflow</p><p className="mt-2 text-2xl font-semibold">{money(Number(snapshot?.cash_refunds_paise||0)+Number(snapshot?.paid_out_paise||0))}</p><p className="mt-1 text-[11px] text-[#718176]">Refunds + paid-out</p></article>
      </section>
      <section className={panel+" mt-5"}>
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">Shift cash summary</h3><p className="mt-1 text-xs text-[#718176]">Only cash entries recorded by your signed-in cashier account are included.</p></div><span className="inline-flex items-center gap-1 rounded-full bg-[#e8f2e6] px-3 py-1.5 text-[11px] font-semibold text-[#315e45]"><Clock3 className="h-3.5 w-3.5"/>Shift open</span></div>
        <div className="mt-4 divide-y divide-[#edf0ea]">{rows.map(([label,amount,type])=><div key={label} className="flex items-center justify-between gap-3 py-3 text-sm"><span className="text-[#68756b]">{label}</span><strong className={type==="out"?"text-[#a14a33]":""}>{type==="out"?"− ":""}{money(amount)}</strong></div>)}</div>
        <div className="mt-3 flex items-center justify-between border-t border-[#dbe0d7] pt-4"><strong>Expected cash in drawer</strong><strong className="text-xl">{money(expected)}</strong></div>
      </section>
      <section className={panel+" mt-5"}>
        <h3 className="font-semibold">Cash movement · Paid-in / Paid-out</h3><p className="mt-1 text-xs text-[#718176]">Record non-sale cash movement with a reason. These entries are append-only.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-[#68736a]">Movement<select className={field} value={direction} disabled={saving || !!pendingMovement} onChange={e=>setDirection(e.target.value as "paid_in"|"paid_out")}><option value="paid_out">Paid-out / expense</option><option value="paid_in">Paid-in / cash added</option></select></label>
          <label className="text-xs font-semibold text-[#68736a]">Amount (₹)<input className={field} value={movementAmount} disabled={saving || !!pendingMovement} onChange={e=>setMovementAmount(e.target.value)} inputMode="decimal" placeholder="e.g. 250"/></label>
          <label className="text-xs font-semibold text-[#68736a] sm:col-span-2">Reason<input className={field} value={movementReason} disabled={saving || !!pendingMovement} onChange={e=>setMovementReason(e.target.value)} maxLength={240} placeholder="e.g. local delivery expense"/></label>
        </div>
        <button type="button" disabled={saving} onClick={()=>void recordMovement()} className="mt-3 rounded-full border border-[#b7cbb9] px-4 py-2.5 text-xs font-semibold text-[#315e45] disabled:opacity-50">{saving?"Saving…":pendingMovement?"Retry pending cash movement":"Save cash movement"}</button>{pendingMovement?<p className="mt-2 text-[11px] text-[#8b652b]">A previous request may have reached the server. Retry with the same details; do not edit them until the result is confirmed.</p>:null}
      </section>
      <section className={panel+" mt-5"}>
        <div className="flex items-center gap-2"><LockKeyhole className="h-4 w-4 text-[#47724f]"/><h3 className="font-semibold">Close shift & reconcile drawer</h3></div>
        <p className="mt-1 text-xs text-[#718176]">Count physical cash after the counter is closed. A shortage or excess requires an explanation.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-[#68736a]">Physical cash counted (₹)<input className={field} value={counted} onChange={e=>setCounted(e.target.value)} inputMode="decimal" placeholder="Enter actual drawer cash"/></label>
          <div className="rounded-xl bg-[#f4f6f1] p-3"><p className="text-xs text-[#718176]">Difference · counted minus expected</p><p className={"mt-1 text-xl font-semibold "+(variance===null?"text-[#718176]":variance===0?"text-[#315e45]":"text-[#a14a33]")}>{variance===null?"—":money(variance)}</p></div>
          {variance!==null&&variance!==0?<label className="text-xs font-semibold text-[#68736a] sm:col-span-2">Reason for difference<input className={field} value={closeNote} onChange={e=>setCloseNote(e.target.value)} maxLength={240} placeholder="Explain shortage / excess"/></label>:null}
        </div>
        <button type="button" disabled={saving||countedPaise===null||(variance!==0&&closeNote.trim().length<3)} onClick={()=>void closeShift()} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50"><LockKeyhole className="h-3.5 w-3.5"/>{saving?"Closing…":"Close shift"}</button>
      </section>
    </>}
    <p className="mt-4 text-[11px] leading-5 text-[#7b877c]">Cash Register does not move money or independently verify bank/UPI settlement. UPI, card and bank transfers are excluded from drawer cash. POS receipts, COD cash collected through POS, Khata cash repayments and recorded cash refunds are counted from their existing source ledgers.</p>
  </main>;
}
