import React, { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type FeedbackRow = {
  id: string;
  submitted_by: string;
  source_workspace: string;
  category: string;
  rating: number | null;
  subject: string;
  message: string;
  status: string;
  admin_note: string | null;
  created_at: string;
};

export default function CompanyAdminFeedbackInbox() {
  const [items, setItems] = useState<FeedbackRow[]>([]);
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("list_lokli_company_admin_feedback", { p_limit: 100 });
      if (rpcError) throw rpcError;
      setItems((data ?? []) as FeedbackRow[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Feedback inbox could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function save(item: FeedbackRow) {
    setBusy(item.id);
    setError("");
    setNotice("");
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("admin_update_lokli_company_admin_feedback", {
        p_feedback_id: item.id,
        p_status: statuses[item.id] ?? item.status,
        p_admin_note: notes[item.id] ?? item.admin_note ?? "",
      });
      if (rpcError) throw rpcError;
      setNotice("Feedback triage saved and audit logged.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Feedback triage could not be saved.");
    } finally {
      setBusy("");
    }
  }

  return <section className="mt-7 rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-base font-semibold">Marketplace feedback inbox</h2><p className="mt-1 text-xs text-[#87948a]">Customer, retailer and supplier feedback with permission-checked triage.</p></div>
      <span className="rounded-full bg-[#eef4ed] px-3 py-1 text-[10px] font-semibold text-[#47704e]">{items.length} records</span>
    </div>
    {error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p> : null}
    {notice ? <p role="status" className="mt-4 rounded-xl bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p> : null}
    {loading ? <p className="py-6 text-xs text-[#89958b]">Loading feedback…</p> : <div className="mt-4 space-y-3">
      {items.map(item => <article key={item.id} className="rounded-xl border border-[#edf1ec] p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold">{item.subject}</p><p className="mt-1 text-[10px] capitalize text-[#87948a]">{item.source_workspace} · {item.category} · {item.rating === null ? "No rating" : item.rating + "/5"} · {new Date(item.created_at).toLocaleString("en-IN")}</p></div><span className="rounded-full bg-[#f1f5f0] px-2.5 py-1 text-[10px] capitalize">{item.status}</span></div>
        <p className="mt-3 whitespace-pre-wrap text-xs leading-5 text-[#526258]">{item.message}</p>
        <p className="mt-2 break-all text-[9px] text-[#9aa69c]">Submitted by {item.submitted_by}</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-[170px_minmax(0,1fr)_auto]">
          <select aria-label="Feedback status" value={statuses[item.id] ?? item.status} onChange={event => setStatuses(prev => ({ ...prev, [item.id]: event.target.value }))} className="rounded-lg border border-[#dfe7df] px-3 py-2 text-xs">{["new", "reviewing", "resolved", "dismissed"].map(value => <option key={value} value={value}>{value}</option>)}</select>
          <input aria-label="Admin note" value={notes[item.id] ?? item.admin_note ?? ""} onChange={event => setNotes(prev => ({ ...prev, [item.id]: event.target.value }))} placeholder="Internal note (optional)" maxLength={1000} className="rounded-lg border border-[#dfe7df] px-3 py-2 text-xs"/>
          <button type="button" disabled={Boolean(busy)} onClick={() => void save(item)} className="rounded-lg bg-[#1d4932] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy === item.id ? "Saving…" : "Save triage"}</button>
        </div>
      </article>)}
      {items.length === 0 ? <p className="rounded-xl bg-[#f6f8f5] p-4 text-xs leading-5 text-[#788579]">No feedback has been submitted yet. New submissions from Customer, Retailer and Supplier workspaces will appear here.</p> : null}
    </div>}
  </section>;
}
