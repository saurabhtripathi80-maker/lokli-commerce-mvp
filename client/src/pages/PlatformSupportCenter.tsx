import React, { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, LifeBuoy, RefreshCw, Send, ShieldCheck } from "lucide-react";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";
import WorkspaceFeedbackForm from "@/components/WorkspaceFeedbackForm";
import { usePlatformRole } from "@/contexts/PlatformRoleContext";

type OrganizationOption = {
  id: string;
  name: string;
  organization_type: "retailer" | "supplier";
  status: string;
};
type MembershipRow = {
  organization_id: string;
  status: string;
  organizations: OrganizationOption | OrganizationOption[] | null;
};
type SupportCase = {
  id: string;
  case_number: string;
  claimant_role: string;
  category: string;
  subject: string;
  status: string;
  priority: string;
  claimant_organization_name: string | null;
  respondent_organization_name: string | null;
  reference_type: string | null;
  reference_id: string | null;
  created_at: string;
  updated_at: string;
};
type SupportMessage = {
  id: string;
  author_user_id: string | null;
  author_role: string;
  visibility: "participants" | "internal";
  body: string;
  created_at: string;
};
const categories = [
  ["order", "Order issue"],
  ["payment", "Payment issue"],
  ["delivery", "Delivery issue"],
  ["product", "Product or catalogue issue"],
  ["account", "Account or sign-in"],
  ["supplier_invoice", "Supplier invoice"],
  ["store_service", "Store service"],
  ["other", "Other"],
] as const;
const panel = "rounded-2xl border border-[#dce3d8] bg-white p-4 sm:p-5";
const input = "mt-1 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-sm text-[#203e31] outline-none focus:border-[#6b9275]";

export default function PlatformSupportCenter() {
  const { user, loading: authLoading } = useSupabaseAuth();
  const { activeRole } = usePlatformRole();
  const supportQuery = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const rawReferenceId = supportQuery.get("referenceId") ?? "";
  const referenceType = supportQuery.get("referenceType") === "store_order"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawReferenceId)
    ? "store_order"
    : null;
  const referenceId = referenceType ? rawReferenceId : null;
  const [organizations, setOrganizations] = useState<OrganizationOption[]>([]);
  const [selectedOrganization, setSelectedOrganization] = useState("");
  const [cases, setCases] = useState<SupportCase[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState("");
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [category, setCategory] = useState<(typeof categories)[number][0]>("order");
  const [subject, setSubject] = useState(referenceType ? "Order issue" : "");
  const [description, setDescription] = useState("");
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!user) {
      setOrganizations([]);
      setCases([]);
      setMessages([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const db = getSupabaseClient();
      const [membershipResult, caseResult] = await Promise.all([
        db.from("organization_memberships")
          .select("organization_id,status,organizations(id,name,organization_type,status)")
          .eq("user_id", user.id)
          .eq("status", "active"),
        db.rpc("list_my_lokli_platform_disputes"),
      ]);
      if (membershipResult.error) throw membershipResult.error;
      if (caseResult.error) throw caseResult.error;
      const orgRows = (membershipResult.data ?? []) as MembershipRow[];
      const orgOptions = orgRows.flatMap(row => {
        const value = row.organizations;
        const list = Array.isArray(value) ? value : value ? [value] : [];
        return list.filter(org => org.status === "active" && ["retailer", "supplier"].includes(org.organization_type));
      });
      setOrganizations(orgOptions);
      const rows = (caseResult.data ?? []) as SupportCase[];
      setCases(rows);
      setSelectedCaseId(current => rows.some(item => item.id === current) ? current : rows[0]?.id ?? "");
      setSelectedOrganization(current => current === "" || orgOptions.some(org => org.id === current) ? current : "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Support cases could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  const loadMessages = useCallback(async () => {
    if (!user || !selectedCaseId) {
      setMessages([]);
      return;
    }
    setMessagesLoading(true);
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("get_lokli_platform_dispute_messages", {
        p_dispute_id: selectedCaseId,
      });
      if (rpcError) throw rpcError;
      setMessages((data ?? []) as SupportMessage[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Case conversation could not be loaded.");
      setMessages([]);
    } finally {
      setMessagesLoading(false);
    }
  }, [user, selectedCaseId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void loadMessages(); }, [loadMessages]);

  const selectedCase = cases.find(item => item.id === selectedCaseId) ?? null;

  const submitCase = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("create_lokli_platform_dispute", {
        p_category: category,
        p_subject: subject.trim(),
        p_description: description.trim(),
        p_claimant_organization_id: referenceType ? null : selectedOrganization || null,
        p_reference_type: referenceType,
        p_reference_id: referenceId,
      });
      if (rpcError) throw rpcError;
      if (typeof data !== "string") throw new Error("The support service returned an invalid case reference.");
      setSubject("");
      setDescription("");
      setNotice("Your case has been submitted. Lokli Support can now review it.");
      await load();
      setSelectedCaseId(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your support case could not be submitted.");
    } finally {
      setSaving(false);
    }
  };

  const submitReply = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !selectedCase || !reply.trim() || replying) return;
    setReplying(true);
    setError("");
    setNotice("");
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("reply_lokli_platform_dispute", {
        p_dispute_id: selectedCase.id,
        p_message: reply.trim(),
      });
      if (rpcError) throw rpcError;
      setReply("");
      setNotice("Your reply has been added to the case.");
      await Promise.all([load(), loadMessages()]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your reply could not be saved.");
    } finally {
      setReplying(false);
    }
  };

  if (authLoading) return <div className="grid min-h-screen place-items-center bg-[#f7f8f2] text-sm text-[#526258]">Verifying your Lokli account…</div>;

  return (
    <main className="min-h-screen bg-[#f7f8f2] px-4 py-6 text-[#203e31] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8efe5] text-[#315e45]"><LifeBuoy className="h-5 w-5" /></div><div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#66806a]">Lokli Support</p><h1 className="text-2xl font-semibold tracking-[-.04em]">Help & disputes</h1></div></div>
          <Link href={user ? "/" : "/"} className="inline-flex items-center gap-2 text-xs font-semibold text-[#617267]"><ArrowLeft className="h-4 w-4" />Home</Link>
        </header>

        {!user ? (
          <section className={`${panel} mt-6`}>
            <h2 className="text-base font-semibold">Sign in to contact Lokli Support</h2>
            <p className="mt-2 text-sm text-[#68756b]">Your support cases are private and linked to your verified Lokli account.</p>
            <Link href="/auth?next=/support" className="mt-4 inline-flex rounded-full bg-[#203e31] px-5 py-2.5 text-sm font-semibold text-white">Sign in to Lokli</Link>
          </section>
        ) : (
          <>
            <div className="mt-5 flex items-start gap-3 rounded-xl border border-[#dce3d8] bg-white p-4 text-xs leading-5 text-[#617267]"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#315e45]" /><p>Only you, verified members of the related organization, and authorized Lokli Support staff can access a case. Do not include passwords, OTPs or sensitive payment credentials in messages.</p></div>
            <div className="mt-5 grid gap-5 lg:grid-cols-[.85fr_1.15fr]">
              <section className={panel}>
                <div className="flex items-center justify-between gap-2"><h2 className="text-base font-semibold">Open a support case</h2><button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-[#617267] disabled:opacity-50"><RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />Refresh</button></div>
                <form onSubmit={submitCase} className="mt-4 space-y-3">
                  {referenceType ? (
                    <div className="rounded-xl border border-[#dce3d8] bg-[#f7f8f2] p-3 text-xs text-[#617267]">
                      This case will be linked to your selected Lokli store order. The server checks that you are a customer or an authorized member of that retailer before accepting it.
                    </div>
                  ) : (
                    <label className="block text-xs font-semibold text-[#617267]">Raise this as
                      <select value={selectedOrganization} onChange={event => setSelectedOrganization(event.target.value)} className={input}>
                        <option value="">Customer / personal account</option>
                        {organizations.map(org => <option key={org.id} value={org.id}>{org.organization_type === "retailer" ? "Retailer" : "Supplier"} · {org.name}</option>)}
                      </select>
                    </label>
                  )}
                  <label className="block text-xs font-semibold text-[#617267]">Category
                    <select value={category} onChange={event => setCategory(event.target.value as typeof category)} className={input}>
                      {categories.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-[#617267]">Subject
                    <input required minLength={5} maxLength={160} value={subject} onChange={event => setSubject(event.target.value)} placeholder="Briefly describe the issue" className={input} />
                  </label>
                  <label className="block text-xs font-semibold text-[#617267]">Description
                    <textarea required minLength={10} maxLength={5000} rows={5} value={description} onChange={event => setDescription(event.target.value)} placeholder="Explain what happened and what help you need." className={input} />
                  </label>
                  <button type="submit" disabled={saving || !subject.trim() || !description.trim()} className="inline-flex items-center gap-2 rounded-full bg-[#203e31] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Send className="h-3.5 w-3.5" />{saving ? "Submitting…" : "Submit case"}</button>
                </form>
              </section>

              <section className={panel}>
                <div className="flex items-center justify-between gap-2"><h2 className="text-base font-semibold">Your cases</h2><span className="text-[10px] text-[#788279]">{cases.length} case{cases.length === 1 ? "" : "s"}</span></div>
                {loading ? <p className="mt-4 text-sm text-[#788279]">Loading your cases…</p> : cases.length ? (
                  <div className="mt-4 grid gap-3 md:grid-cols-[.8fr_1.2fr]">
                    <div className="space-y-2">
                      {cases.map(item => <button key={item.id} type="button" onClick={() => setSelectedCaseId(item.id)} className={`w-full rounded-xl border p-3 text-left ${selectedCase?.id === item.id ? "border-[#6b9275] bg-[#edf4e9]" : "border-[#e7ece4] bg-white"}`}>
                        <p className="font-mono text-[10px] text-[#788279]">{item.case_number}</p><p className="mt-1 text-sm font-semibold">{item.subject}</p><p className="mt-1 text-[10px] capitalize text-[#788279]">{item.status.replaceAll("_"," ")} · {item.priority}</p>
                      </button>)}
                    </div>
                    {selectedCase ? <div className="min-w-0 rounded-xl border border-[#e7ece4] p-3">
                      <p className="font-mono text-[10px] text-[#788279]">{selectedCase.case_number}</p><h3 className="mt-1 text-sm font-semibold">{selectedCase.subject}</h3><p className="mt-2 text-xs leading-5 text-[#68756b]">{selectedCase.category.replaceAll("_"," ")} · {selectedCase.claimant_organization_name ?? "Personal account"}{selectedCase.reference_type ? ` · Linked ${selectedCase.reference_type.replaceAll("_"," ")}` : ""}</p>
                      <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                        {messagesLoading ? <p className="text-xs text-[#788279]">Loading conversation…</p> : messages.map(message => <div key={message.id} className="rounded-lg bg-[#f7f8f2] p-3"><div className="flex justify-between gap-2"><span className="text-[10px] font-semibold capitalize text-[#617267]">{message.author_role.replaceAll("_"," ")}</span><time className="text-[10px] text-[#8a948b]">{new Date(message.created_at).toLocaleString()}</time></div><p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[#526258]">{message.body}</p></div>)}
                      </div>
                      {selectedCase.status !== "closed" ? <form onSubmit={submitReply} className="mt-3 space-y-2"><label className="block text-[10px] font-semibold text-[#617267]">Add a reply<textarea required minLength={2} maxLength={5000} rows={3} value={reply} onChange={event => setReply(event.target.value)} className={input} /></label><button type="submit" disabled={replying || !reply.trim()} className="rounded-full border border-[#dce3d8] px-4 py-2 text-xs font-semibold text-[#315e45] disabled:opacity-50">{replying ? "Sending…" : "Send reply"}</button></form> : <p className="mt-3 text-xs text-[#788279]">This case is closed. Contact Lokli Support with a new case if you need further help.</p>}
                    </div> : null}
                  </div>
                ) : <p className="mt-4 text-sm text-[#788279]">You have not submitted a support case yet.</p>}
              </section>
            </div>
            <div className="mt-5"><WorkspaceFeedbackForm workspace={activeRole ?? (organizations.find(org => org.id === selectedOrganization)?.organization_type ?? "customer")} /></div>
          </>
        )}
        {error ? <p role="alert" className="mt-4 rounded-xl bg-[#fff0e9] p-3 text-xs text-[#9a4934]">{error}</p> : null}
        {notice ? <p role="status" className="mt-4 rounded-xl bg-[#edf4e9] p-3 text-xs text-[#315e45]">{notice}</p> : null}
      </div>
    </main>
  );
}
