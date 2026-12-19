import React, { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type Control = { control_key:string; display_name:string; description:string; is_enabled:boolean; updated_at:string; change_reason:string };
type Request = { id:string; control_key:string; display_name:string; proposed_value:boolean; reason:string; requested_by:string; requested_at:string };

export default function CompanyAdminPlatformControls() {
  const [controls,setControls]=useState<Control[]>([]);
  const [requests,setRequests]=useState<Request[]>([]);
  const [reasons,setReasons]=useState<Record<string,string>>({});
  const [reviewReasons,setReviewReasons]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const refresh=useCallback(async()=>{
    setLoading(true);setError("");
    const {data,error:rpcError}=await getSupabaseClient().rpc("list_lokli_company_admin_platform_controls");
    if(rpcError)setError(rpcError.message);
    else {setControls((data?.controls??[]) as Control[]);setRequests((data?.requests??[]) as Request[]);}
    setLoading(false);
  },[]);
  useEffect(()=>{void refresh();},[refresh]);

  async function requestChange(control:Control){
    const reason=(reasons[control.control_key]??"").trim();
    if(reason.length<5){setError("Please enter a reason of at least 5 characters.");return;}
    setBusy(control.control_key);setError("");setNotice("");
    const {error:rpcError}=await getSupabaseClient().rpc("request_lokli_company_admin_platform_control",{
      p_control_key:control.control_key,p_proposed_value:!control.is_enabled,p_reason:reason
    });
    if(rpcError)setError(rpcError.message);
    else {setNotice("Change request submitted. A different Super Admin must review it.");setReasons(v=>({...v,[control.control_key]:""}));await refresh();}
    setBusy("");
  }

  async function review(item:Request,approve:boolean){
    const reason=(reviewReasons[item.id]??"").trim();
    if(reason.length<5){setError("Please enter a review reason of at least 5 characters.");return;}
    setBusy(item.id);setError("");setNotice("");
    const {error:rpcError}=await getSupabaseClient().rpc("review_lokli_company_admin_platform_control",{
      p_request_id:item.id,p_approve:approve,p_reason:reason
    });
    if(rpcError)setError(rpcError.message);
    else {setNotice(approve?"Control change approved and recorded.":"Control change rejected and recorded.");setReviewReasons(v=>({...v,[item.id]:""}));await refresh();}
    setBusy("");
  }

  return <section className="mt-5 space-y-4">
    <div className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold">Governed platform controls</h2><p className="mt-1 text-xs text-[#87948a]">Critical changes require a request by one Super Admin and approval by a different Super Admin. Current values are preserved by default.</p></div><button type="button" onClick={()=>void refresh()} disabled={loading} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-xs font-semibold">Refresh</button></div>
      {error?<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
      {notice?<p role="status" className="mt-4 rounded-xl bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p>:null}
      {loading?<p className="py-5 text-xs text-[#87948a]">Loading governed controls…</p>:<div className="mt-4 grid gap-3 lg:grid-cols-2">
        {controls.map(control=><article key={control.control_key} className="rounded-xl border border-[#edf1ec] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{control.display_name}</h3><span className={control.is_enabled?"rounded-full bg-[#eaf4e9] px-2.5 py-1 text-[10px] font-bold text-[#347048]":"rounded-full bg-[#fff1ee] px-2.5 py-1 text-[10px] font-bold text-[#a24b3f]"}>{control.is_enabled?"Enabled":"Disabled"}</span></div>
          <p className="mt-2 text-xs leading-5 text-[#7e8b80]">{control.description}</p>
          <p className="mt-2 text-[10px] text-[#99a49a]">Last reason: {control.change_reason}</p>
          <input aria-label={`Reason for ${control.display_name} change`} value={reasons[control.control_key]??""} onChange={e=>setReasons(v=>({...v,[control.control_key]:e.target.value}))} maxLength={1000} placeholder="Reason required (min. 5 characters)" className="mt-3 w-full rounded-lg border border-[#dce3d8] px-3 py-2 text-xs"/>
          <button type="button" disabled={Boolean(busy)||requests.some(r=>r.control_key===control.control_key)} onClick={()=>void requestChange(control)} className="mt-2 rounded-lg bg-[#1d4932] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy===control.control_key?"Submitting…":control.is_enabled?"Request disable":"Request enable"}</button>
          {requests.some(r=>r.control_key===control.control_key)?<p className="mt-2 text-[10px] font-semibold text-[#9a7439]">A change request is already awaiting review.</p>:null}
        </article>)}
        {controls.length===0?<p className="text-xs text-[#87948a]">No platform controls are configured.</p>:null}
      </div>}
    </div>
    <div className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
      <h2 className="text-base font-semibold">Pending two-person approvals</h2><p className="mt-1 text-xs text-[#87948a]">The requester cannot approve their own change. Approval or rejection requires a separate reason and is audit logged.</p>
      <div className="mt-4 space-y-3">{requests.map(item=><article key={item.id} className="rounded-xl border border-[#e8ece7] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{item.display_name}</h3><span className="rounded-full bg-[#fff5e7] px-2.5 py-1 text-[10px] font-bold text-[#936a2e]">Approval pending</span></div>
        <p className="mt-2 text-xs">Requested state: <b>{item.proposed_value?"Enabled":"Disabled"}</b></p><p className="mt-1 text-xs text-[#7e8b80]">{item.reason}</p><p className="mt-1 text-[10px] text-[#9aa69c]">Requested by {item.requested_by} · {new Date(item.requested_at).toLocaleString("en-IN")}</p>
        <input aria-label="Approval or rejection reason" value={reviewReasons[item.id]??""} onChange={e=>setReviewReasons(v=>({...v,[item.id]:e.target.value}))} maxLength={1000} placeholder="Review reason required (min. 5 characters)" className="mt-3 w-full rounded-lg border border-[#dce3d8] px-3 py-2 text-xs"/>
        <div className="mt-2 flex flex-wrap gap-2"><button type="button" disabled={Boolean(busy)} onClick={()=>void review(item,true)} className="rounded-lg bg-[#1d4932] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Approve & apply</button><button type="button" disabled={Boolean(busy)} onClick={()=>void review(item,false)} className="rounded-lg border border-[#efd8d4] px-3 py-2 text-xs font-semibold text-[#a04b40] disabled:opacity-50">Reject</button></div>
      </article>)}{requests.length===0?<p className="rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#87948a]">No pending control approvals.</p>:null}</div>
    </div>
    <p className="rounded-xl bg-[#f7f8f5] p-4 text-[10px] leading-5 text-[#788579]">Control registry and two-person approval workflow are active. The listed switches are configuration records; their runtime enforcement at checkout, onboarding and promotion entry points must be connected and tested before using them to pause live operations. All controls remain enabled by default.</p>
  </section>;
}
