import React, { useState } from "react";
import { Link } from "wouter";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type Workspace = "customer" | "retailer" | "supplier";
const categories = [
  ["product", "Product / catalogue"],
  ["store", "Store / mart"],
  ["delivery", "Delivery"],
  ["payment", "Payment"],
  ["supplier", "Supplier"],
  ["app", "App / experience"],
  ["other", "Other"],
] as const;

export default function WorkspaceFeedbackForm({ workspace }: { workspace: Workspace }) {
  const { user, loading } = useOptionalSupabaseAuth();
  const [category, setCategory] = useState<string>("app");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [rating, setRating] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) { setError("Sign in to submit feedback."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("submit_lokli_platform_feedback", {
        p_source_workspace: workspace,
        p_category: category,
        p_subject: subject.trim(),
        p_message: message.trim(),
        p_rating: rating ? Number(rating) : null,
      });
      if (rpcError) throw rpcError;
      if (!data) throw new Error("Feedback was not saved. Please try again.");
      setSubject(""); setMessage(""); setRating(""); setCategory("app");
      setNotice("Thank you. Your feedback has been sent to Lokli Support.");
    } catch (cause) {
      const backendMessage = typeof cause === "object" && cause !== null && "message" in cause && typeof (cause as { message?: unknown }).message === "string" ? (cause as { message: string }).message : null;
      setError(cause instanceof Error ? cause.message : backendMessage ?? "Feedback could not be submitted. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  return <section aria-labelledby={`workspace-feedback-${workspace}`} className="mt-6 rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
    <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#6d836f]">Lokli support</p><h2 id={`workspace-feedback-${workspace}`} className="mt-1 text-base font-semibold">Share feedback</h2><p className="mt-1 text-xs leading-5 text-[#788579]">Tell us what worked or what needs attention. Your message goes to the Lokli Admin feedback inbox.</p></div>
    {loading ? <p className="mt-4 text-xs text-[#788579]">Checking your secure session…</p> : !user ? <p className="mt-4 text-xs text-[#788579]">Please <Link className="font-semibold text-[#315e45] underline" href={`/auth?next=${workspace === "customer" ? "/customer" : workspace === "retailer" ? "/retailer" : "/supplier"}`}>sign in</Link> to send feedback.</p> : <form onSubmit={submit} className="mt-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-[#526258]">Category<select value={category} onChange={e=>setCategory(e.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-sm">{categories.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <label className="text-xs font-semibold text-[#526258]">Rating (optional)<select value={rating} onChange={e=>setRating(e.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-sm"><option value="">No rating</option>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label>
      </div>
      <label className="block text-xs font-semibold text-[#526258]">Subject<input required minLength={5} maxLength={160} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="What is your feedback about?" className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
      <label className="block text-xs font-semibold text-[#526258]">Message<textarea required minLength={10} maxLength={4000} rows={4} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Share details so our team can investigate." className="mt-1 w-full resize-y rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
      {error ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p> : null}
      {notice ? <p role="status" className="rounded-xl bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p> : null}
      <button type="submit" disabled={busy || subject.trim().length<5 || message.trim().length<10} className="rounded-xl bg-[#1d4932] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Sending…" : "Send feedback"}</button>
    </form>}
  </section>;
}
