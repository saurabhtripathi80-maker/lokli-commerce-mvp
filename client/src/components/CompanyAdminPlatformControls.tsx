import React, { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type Control = { control_key:string; display_name:string; description:string; is_enabled:boolean; updated_at:string; change_reason:string };
type Request = { id:string; control_key:string; display_name:string; proposed_value:boolean; reason:string; requested_by:string; requested_at:string };

const developmentAreas = [
  { title:"Account & onboarding", description:"Document checks, profile completion and account eligibility rules." },
  { title:"Marketplace access", description:"Customer, retailer, supplier and manufacturer workspace availability." },
  { title:"Commerce operations", description:"Catalogue, inventory, ordering, checkout, payments and delivery workflows." },
  { title:"Promotions & campaigns", description:"Campaign publication, coupon eligibility, redemption and budget controls." },
  { title:"Approvals & verification", description:"Business verification, supplier documents and operational approval steps." },
  { title:"Platform availability", description:"Feature availability, maintenance messaging and rollout configuration." },
];

export default function CompanyAdminPlatformControls() {
  const [controls,setControls]=useState<Control[]>([]);
  const [requests,setRequests]=useState<Request[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [requestReasons,setRequestReasons]=useState<Record<string,string>>({});
  const [reviewReasons,setReviewReasons]=useState<Record<string,string>>({});
  const [busyKey,setBusyKey]=useState("");

  const refresh=useCallback(async()=>{
    setLoading(true);setError("");
    try {
      const {data,error:rpcError}=await getSupabaseClient().rpc("list_lokli_company_admin_platform_controls");
      if(rpcError)throw rpcError;
      setControls((data?.controls??[]) as Control[]);
      setRequests((data?.requests??[]) as Request[]);
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Platform control catalogue could not be loaded.");
    } finally {
      setLoading(false);
    }
  },[]);
  useEffect(()=>{void refresh();},[refresh]);

  async function requestChange(control:Control) {
    const reason=(requestReasons[control.control_key]??"").trim();
    if(reason.length<5){setError("Enter a reason of at least 5 characters before requesting a change.");return;}
    setBusyKey(control.control_key);setError("");setNotice("");
    try {
      const {error:rpcError}=await getSupabaseClient().rpc("request_lokli_company_admin_platform_control",{
        p_control_key:control.control_key,
        p_proposed_value:!control.is_enabled,
        p_reason:reason,
      });
      if(rpcError)throw rpcError;
      setNotice("Change request submitted for a different Super Admin to review. It will not change development or live platform behaviour.");
      setRequestReasons(current=>({...current,[control.control_key]:""}));
      await refresh();
    } catch(cause) {
      const errorCode = typeof cause === "object" && cause !== null && "code" in cause
        ? String((cause as { code?: unknown }).code ?? "")
        : "";
      setError(errorCode === "23505"
        ? "A pending request already exists for this control. Refresh the governance queue before submitting another."
        : cause instanceof Error ? cause.message : "Platform control request could not be submitted.");
    } finally {setBusyKey("");}
  }

  async function reviewRequest(item:Request,approve:boolean) {
    const reason=(reviewReasons[item.id]??"").trim();
    if(reason.length<5){setError("Enter a review reason of at least 5 characters.");return;}
    setBusyKey(item.id);setError("");setNotice("");
    try {
      const {error:rpcError}=await getSupabaseClient().rpc("review_lokli_company_admin_platform_control",{
        p_request_id:item.id,p_approve:approve,p_reason:reason,
      });
      if(rpcError)throw rpcError;
      setNotice(approve
        ?"Request approved and recorded for live-launch planning only. No platform setting was changed."
        :"Request rejected and audit logged. No platform setting was changed.");
      setReviewReasons(current=>({...current,[item.id]:""}));
      await refresh();
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"The request could not be reviewed. A different Super Admin may be required.");
    } finally {setBusyKey("");}
  }

  return <section className="mt-5 space-y-4">
    <div className="rounded-2xl border border-[#dce9dc] bg-[#f6faf5] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#63846a]">Development mode · Non-enforcing</p><h2 className="mt-1 text-base font-semibold">Platform controls & configuration catalogue</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-[#718174]">All Lokli business workflows remain available for development and testing. This catalogue documents future policy decisions; it does not block users, require documents, force approvals, disable modules or change checkout and onboarding behaviour.</p></div>
        <button type="button" onClick={()=>void refresh()} disabled={loading||Boolean(busyKey)} className="rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50">{loading?"Refreshing…":"Refresh"}</button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {developmentAreas.map(area=><article key={area.title} className="rounded-xl border border-[#e5eee4] bg-white p-4">
          <h3 className="text-xs font-semibold text-[#334d39]">{area.title}</h3>
          <p className="mt-2 text-[11px] leading-5 text-[#849087]">{area.description}</p>
          <p className="mt-3 inline-flex rounded-full bg-[#edf6ee] px-2.5 py-1 text-[9px] font-bold text-[#347048]">Open in development</p>
        </article>)}
      </div>
    </div>

    {error?<p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
    {notice?<p role="status" className="rounded-xl bg-[#edf6ee] p-3 text-xs text-[#315e45]">{notice}</p>:null}

    <div className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
      <h2 className="text-sm font-semibold">Platform control catalogue</h2>
      <p className="mt-1 text-xs leading-5 text-[#87948a]">A Super Admin can submit a proposed change with a reason. Another Super Admin must review it. Approval is recorded for launch planning only and never changes runtime settings in this development phase.</p>
      {loading?<p className="py-5 text-xs text-[#87948a]">Loading configuration records…</p>:controls.length===0?<p className="mt-4 rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#87948a]">No existing control records. Development remains open by default.</p>:<div className="mt-4 grid gap-3 lg:grid-cols-2">
        {controls.map(control=><article key={control.control_key} className="rounded-xl border border-[#edf1ec] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{control.display_name}</h3><span className="rounded-full bg-[#edf6ee] px-2.5 py-1 text-[10px] font-bold text-[#347048]">Not enforced in development</span></div>
          <p className="mt-2 text-xs leading-5 text-[#7e8b80]">{control.description}</p>
          <p className="mt-2 text-[10px] text-[#99a49a]">Recorded baseline: {control.is_enabled?"Enabled":"Disabled"} · Updated: {new Date(control.updated_at).toLocaleString("en-IN")}</p>
          {control.change_reason?<p className="mt-1 text-[10px] text-[#99a49a]">Note: {control.change_reason}</p>:null}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input aria-label={`Reason to request ${control.display_name} change`} value={requestReasons[control.control_key]??""} onChange={event=>setRequestReasons(current=>({...current,[control.control_key]:event.target.value}))} placeholder="Reason for proposed change" maxLength={1000} className="min-w-0 flex-1 rounded-lg border border-[#dfe7df] px-3 py-2 text-xs"/>
            <button type="button" disabled={Boolean(busyKey)||(requestReasons[control.control_key]??"").trim().length<5} onClick={()=>void requestChange(control)} className="rounded-lg bg-[#1d4932] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busyKey===control.control_key?"Submitting…":`Request ${control.is_enabled?"disable":"enable"}`}</button>
          </div>
        </article>)}
      </div>}
    </div>

    <div className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Two-person governance review</h2><span className="rounded-full bg-[#f4f5f2] px-2.5 py-1 text-[9px] font-bold text-[#788579]">{requests.length} pending</span></div>
      <p className="mt-1 text-xs leading-5 text-[#87948a]">The requester cannot approve their own request. Approved decisions are deferred to a separately reviewed production-launch change; current platform behaviour remains unchanged.</p>
      <div className="mt-4 space-y-3">{requests.map(item=><article key={item.id} className="rounded-xl border border-[#edf1ec] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold">{item.display_name}</p><span className="rounded-full bg-[#fff6e8] px-2.5 py-1 text-[9px] font-semibold text-[#916a2c]">Awaiting independent review</span></div>
        <p className="mt-1 text-[10px] text-[#87948a]">Proposed: {item.proposed_value?"Enable":"Disable"} · Requested {new Date(item.requested_at).toLocaleString("en-IN")} · By {item.requested_by}</p>
        <p className="mt-2 text-xs text-[#526156]">{item.reason}</p>
        <input aria-label={`Review reason for ${item.display_name}`} value={reviewReasons[item.id]??""} onChange={event=>setReviewReasons(current=>({...current,[item.id]:event.target.value}))} placeholder="Review reason (required)" maxLength={1000} className="mt-3 w-full rounded-lg border border-[#dfe7df] px-3 py-2 text-xs"/>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={Boolean(busyKey)||(reviewReasons[item.id]??"").trim().length<5} onClick={()=>void reviewRequest(item,true)} className="rounded-lg bg-[#1d4932] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busyKey===item.id?"Saving…":"Approve for launch planning"}</button>
          <button type="button" disabled={Boolean(busyKey)||(reviewReasons[item.id]??"").trim().length<5} onClick={()=>void reviewRequest(item,false)} className="rounded-lg border border-[#efd8d4] px-3 py-2 text-xs font-semibold text-[#a04b40] disabled:opacity-50">Reject request</button>
        </div>
      </article>)}
      {requests.length===0?<p className="rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#87948a]">No pending live-launch control requests.</p>:null}</div>
      <p className="mt-4 rounded-xl bg-[#f7f8f5] p-4 text-[10px] leading-5 text-[#788579]">Industry-standard approach: keep development permissive, require a second approver, preserve an audit trail, and activate only explicitly approved, tested and reversible controls at production launch. Runtime restrictions must be enforced by backend policy—not by a UI switch.</p>
    </div>
  </section>;
}
