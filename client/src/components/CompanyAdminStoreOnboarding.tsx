import React, { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type OnboardingStore = {
  store_id: string | null;
  store_name: string | null;
  store_code: string | null;
  organization_id: string;
  address_line1: string | null;
  address_line2: string | null;
  locality: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  latitude: number | null;
  longitude: number | null;
  delivery_radius_km: number | null;
  store_status: string | null;
  store_created_at: string | null;
  organization_name: string;
  legal_name: string | null;
  gstin: string | null;
  organization_status: string;
  owner_user_id: string | null;
  owner_name: string | null;
  owner_phone: string | null;
  owner_email: string | null;
  review_status: "pending" | "in_review" | "changes_requested" | "rejected" | "approved";
  review_note: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  owner_verified: boolean;
  location_complete: boolean;
  legal_name_provided: boolean;
  gstin_provided: boolean;
};
type OnboardingDocument = { id:string; document_type:string; storage_path:string; original_filename:string; mime_type:string; byte_size:number; review_status:"pending"|"verified"|"rejected"; review_note:string|null; uploaded_at:string; reviewed_at:string|null };
type QueueData = {
  summary: { total_queue: number; pending: number; in_review: number; changes_requested: number; rejected: number; approved: number };
  stores: OnboardingStore[];
};

const field = "rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-xs outline-none focus:border-[#65866c]";
const card = "rounded-2xl border border-[#e5ece4] bg-white p-4";
const statusStyle: Record<string,string> = {
  pending: "bg-[#f1f5f0] text-[#647267]",
  in_review: "bg-blue-50 text-blue-700",
  changes_requested: "bg-amber-50 text-amber-800",
  rejected: "bg-red-50 text-red-700",
  approved: "bg-[#e8f3e8] text-[#356844]",
};

export default function CompanyAdminStoreOnboarding() {
  const [data,setData] = useState<QueueData|null>(null);
  const [reasons,setReasons] = useState<Record<string,string>>({});
  const [busy,setBusy] = useState("");
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [documents,setDocuments] = useState<Record<string,OnboardingDocument[]>>({});
  const [documentsBusy,setDocumentsBusy] = useState("");

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const {data:result,error:rpcError} = await getSupabaseClient().rpc("get_lokli_company_admin_store_onboarding_queue");
      if(rpcError) throw rpcError;
      setData(result as QueueData);
    } catch(cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load store onboarding queue.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, []);

  async function act(store:OnboardingStore, action:"start_review"|"request_changes"|"reject"|"approve") {
    if(!store.store_id) {
      setError("This retailer has not submitted a store location yet. Store review actions are unavailable until a store profile exists.");
      return;
    }
    const reason = (reasons[store.store_id] ?? "").trim() || "Testing phase action";
    setBusy(store.store_id);
    setError("");
    setNotice("");
    try {
      const {data:result,error:rpcError} = await getSupabaseClient().rpc("review_lokli_company_admin_store_onboarding", {
        p_store_id:store.store_id,
        p_action:action,
        p_reason:reason,
      });
      if(rpcError) throw rpcError;
      setNotice((store.store_name ?? store.organization_name) + ": " + String(result?.review_status ?? action).replaceAll("_"," ") + ". The decision is audit logged.");
      setReasons(current => ({...current,[store.store_id as string]:""}));
      await refresh();
    } catch(cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update onboarding review.");
    } finally { setBusy(""); }
  }

  async function loadDocuments(storeId:string) {
    setDocumentsBusy(storeId); setError("");
    try {
      const {data:result,error:rpcError}=await getSupabaseClient().rpc("get_lokli_company_admin_store_documents",{p_store_id:storeId});
      if(rpcError) throw rpcError;
      setDocuments(current=>({...current,[storeId]:(result ?? []) as OnboardingDocument[]}));
    } catch(cause) { setError(cause instanceof Error ? cause.message : "Unable to load store documents."); }
    finally { setDocumentsBusy(""); }
  }

  async function reviewDocument(document:OnboardingDocument,decision:"verified"|"rejected",storeId:string) {
    const reason=(reasons[storeId] ?? "").trim();
    if(reason.length<5) { setError("Enter a review reason of at least 5 characters before verifying or rejecting a document."); return; }
    setDocumentsBusy(document.id); setError(""); setNotice("");
    try {
      const {error:rpcError}=await getSupabaseClient().rpc("review_lokli_store_onboarding_document",{
        p_document_id:document.id,p_decision:decision,p_reason:reason
      });
      if(rpcError) throw rpcError;
      setNotice(document.original_filename+": "+decision+". Decision audit logged.");
      await loadDocuments(storeId);
    } catch(cause) { setError(cause instanceof Error ? cause.message : "Unable to review document."); }
    finally { setDocumentsBusy(""); }
  }

  async function openDocument(document:OnboardingDocument) {
    setError("");
    try {
      const {data:result,error:storageError}=await getSupabaseClient().storage.from("retailer-onboarding-documents").createSignedUrl(document.storage_path,60);
      if(storageError)throw storageError;
      if(!result?.signedUrl)throw new Error("Unable to create secure document link.");
      window.open(result.signedUrl,"_blank","noopener,noreferrer");
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Unable to open this retailer document. Please retry.");
    }
  }

  const summary = data?.summary;
  return <section className="mt-5 space-y-4">
    <div className="rounded-2xl border border-[#e3eae2] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7e9181]">Retailer onboarding</p>
          <h2 className="mt-1 text-lg font-semibold">Store applications & verification readiness</h2>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-[#87948a]">Review pending retailer organisations and new store branches. Every review action requires a reason and is recorded in the Company Admin audit log.</p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading} className={field}>{loading ? "Refreshing…" : "Refresh queue"}</button>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {[
          ["In queue",summary?.total_queue ?? "—"],
          ["Pending",summary?.pending ?? "—"],
          ["In review",summary?.in_review ?? "—"],
          ["Changes requested",summary?.changes_requested ?? "—"],
          ["Rejected",summary?.rejected ?? "—"],
          ["Approved",summary?.approved ?? "—"],
        ].map(([label,value]) => <div key={String(label)} className="rounded-xl border border-[#e5ece4] bg-[#fbfdfb] p-3"><p className="text-[9px] font-bold uppercase tracking-wide text-[#839187]">{label}</p><p className="mt-2 text-xl font-semibold text-[#1d4932]">{value}</p></div>)}
      </div>
    </div>

    {error ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p> : null}
    {notice ? <p role="status" className="rounded-xl bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p> : null}

    <div className="rounded-2xl border border-[#e3eae2] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Applications requiring attention</h3><span className="text-[10px] text-[#87948a]">{data?.stores.length ?? 0} records</span></div>
      {loading ? <p className="py-8 text-center text-xs text-[#87948a]">Loading retailer applications…</p> : (
        <div className="mt-4 space-y-3">
          {(data?.stores ?? []).map(store => {
            const rowKey = store.store_id ?? store.organization_id;
            const ready = Boolean(store.store_id) && store.owner_verified && store.location_complete && store.store_status === "draft" && store.organization_status !== "suspended";
            return <article key={rowKey} className={card}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><h4 className="text-sm font-semibold">{store.store_name ?? (store.organization_name + " · store profile pending")}</h4><span className={"rounded-full px-2.5 py-1 text-[9px] font-semibold " + (statusStyle[store.review_status] ?? statusStyle.pending)}>{store.review_status.replaceAll("_"," ")}</span></div>
                  <p className="mt-1 text-xs text-[#53665a]">{store.organization_name} · {store.store_code ?? (store.store_id ? "Store code not assigned" : "No store record yet")}</p>
                  <p className="mt-1 text-[10px] text-[#87948a]">{[store.locality,store.city,store.state,store.postal_code].filter(Boolean).join(", ") || "Store address not provided"}</p>
                  <p className="mt-1 text-[10px] text-[#87948a]">Owner: {store.owner_name ?? "No active owner"}{store.owner_email ? " · " + store.owner_email : ""}{store.owner_phone ? " · " + store.owner_phone : ""}</p>
                </div>
                <div className="text-right text-[10px] text-[#87948a]"><p>Organisation: <b className="capitalize text-[#53665a]">{store.organization_status}</b></p><p className="mt-1">Store: <b className="capitalize text-[#53665a]">{store.store_status ?? "not submitted"}</b></p></div>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  ["Active owner signal",store.owner_verified],
                  ["Legal business name",store.legal_name_provided],
                  ["Address & map pin",store.location_complete],
                  ["GSTIN provided",store.gstin_provided],
                ].map(([label,ok]) => <div key={String(label)} className="flex items-center justify-between gap-2 rounded-lg bg-[#f8faf7] px-3 py-2"><span className="text-[10px] text-[#68776d]">{label}</span><span className={"text-[9px] font-semibold " + (ok ? "text-[#356844]" : "text-[#a16c24]")}>{ok ? "Available" : "Missing"}</span></div>)}
              </div>

              <div className="mt-3 rounded-lg bg-[#fbf8ef] p-3 text-[10px] leading-4 text-[#776743]">
                {store.store_id ? (ready ? "Basic owner and location checks passed. Documents and address checks are optional during testing; you can still activate this store." : "Readiness signals are informational during testing. Missing documents, GSTIN or location details will not block the available review actions.") : "This retailer organisation has not submitted a store location yet. It remains visible for tracking, but store-level review actions are unavailable until a store profile exists."}
              </div>
              {store.review_note ? <p className="mt-2 text-[10px] text-[#87948a]">Latest review note: {store.review_note}</p> : null}
              {store.store_id ? <div className="mt-3 rounded-xl border border-[#e5ece4] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold">Business documents</p>
                  <button type="button" onClick={()=>void loadDocuments(store.store_id as string)} disabled={documentsBusy===store.store_id} className={field}>{documentsBusy===store.store_id ? "Loading…" : "Load documents"}</button>
                </div>
                {(documents[store.store_id] ?? []).length ? <div className="mt-3 space-y-2">
                  {(documents[store.store_id] ?? []).map(document=><div key={document.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#f8faf7] p-3">
                    <div className="min-w-0"><p className="text-[10px] font-semibold">{document.document_type.replaceAll("_"," ")}</p><p className="text-[10px] text-[#87948a]">{document.original_filename} · {(document.byte_size/1024).toFixed(0)} KB</p><p className="text-[9px] font-semibold capitalize text-[#53665a]">{document.review_status}</p>{document.review_note ? <p className="text-[9px] text-[#87948a]">{document.review_note}</p> : null}</div>
                    <div className="flex flex-wrap gap-1">
                      <button type="button" onClick={()=>void openDocument(document)} className={field}>Secure view</button>
                      {document.review_status==="pending" ? <>
                        <button type="button" disabled={documentsBusy===document.id} onClick={()=>void reviewDocument(document,"verified",store.store_id as string)} className={field}>Verify</button>
                        <button type="button" disabled={documentsBusy===document.id} onClick={()=>void reviewDocument(document,"rejected",store.store_id as string)} className={field}>Reject</button>
                      </> : null}
                    </div>
                  </div>)}
                </div> : documents[store.store_id] ? <p className="mt-2 text-[10px] text-[#87948a]">No documents uploaded for this store yet.</p> : <p className="mt-2 text-[10px] text-[#87948a]">Load the secure document list to review submitted files.</p>}
              </div> : null}

              {store.store_id ? <div className="mt-4 flex flex-col gap-2 border-t border-[#edf1ec] pt-3">
                <input aria-label={"Review reason for " + (store.store_name ?? store.organization_name)} value={reasons[rowKey] ?? ""} onChange={event => setReasons(current => ({...current,[rowKey]:event.target.value}))} placeholder="Review reason / evidence inspected (minimum 5 characters)" className={field + " w-full"} />
                <div className="flex flex-wrap gap-2">
                  {store.review_status !== "approved" ? <button type="button" disabled={busy === store.store_id} onClick={() => void act(store,"start_review")} className={field + " disabled:opacity-50"}>{busy === store.store_id ? "Saving…" : "Start review (optional)"}</button> : null}
                  {store.review_status === "in_review" ? <>
                    <button type="button" disabled={busy === store.store_id} onClick={() => void act(store,"request_changes")} className={field + " disabled:opacity-50"}>Request changes</button>
                    
                    <button type="button" disabled={busy === store.store_id} onClick={() => void act(store,"reject")} className={field + " disabled:opacity-50"}>Reject application</button>
                  </> : null}
                  {store.review_status !== "approved" ? <button type="button" disabled={busy === store.store_id} onClick={() => void act(store,"approve")} className={field + " disabled:opacity-50"}>{busy === store.store_id ? "Saving…" : "Approve & activate (testing)"}</button> : <span className="self-center text-[10px] font-semibold text-[#356844]">Approved and activated</span>}
                </div>
              </div> : null}
            </article>;
          })}
          {!data?.stores.length ? <p className="py-8 text-center text-xs text-[#87948a]">No pending retailer onboarding applications or draft store branches.</p> : null}
        </div>
      )}
    </div>
  </section>;
}
