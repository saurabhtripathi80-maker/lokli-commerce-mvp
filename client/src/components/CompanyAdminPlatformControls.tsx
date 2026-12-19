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

  return <section className="mt-5 space-y-4">
    <div className="rounded-2xl border border-[#dce9dc] bg-[#f6faf5] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#63846a]">Development mode · Non-enforcing</p><h2 className="mt-1 text-base font-semibold">Platform controls & configuration catalogue</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-[#718174]">All Lokli business workflows remain available for development and testing. This screen is a planning and visibility catalogue only: it does not block users, require documents, force approvals, disable modules or change checkout and onboarding behavior.</p></div>
        <button type="button" onClick={()=>void refresh()} disabled={loading} className="rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50">{loading?"Refreshing…":"Refresh"}</button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {developmentAreas.map(area=><article key={area.title} className="rounded-xl border border-[#e5eee4] bg-white p-4">
          <h3 className="text-xs font-semibold text-[#334d39]">{area.title}</h3>
          <p className="mt-2 text-[11px] leading-5 text-[#849087]">{area.description}</p>
          <p className="mt-3 inline-flex rounded-full bg-[#edf6ee] px-2.5 py-1 text-[9px] font-bold text-[#347048]">Open in development</p>
        </article>)}
      </div>
    </div>

    <div className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
      <h2 className="text-sm font-semibold">Existing control records</h2>
      <p className="mt-1 text-xs leading-5 text-[#87948a]">Previously created configuration records are shown for visibility only. Their saved Enabled/Disabled value is not an instruction to enforce a restriction in the development environment.</p>
      {error?<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
      {loading?<p className="py-5 text-xs text-[#87948a]">Loading configuration records…</p>:controls.length===0?<p className="mt-4 rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#87948a]">No existing control records. Development remains open by default.</p>:<div className="mt-4 grid gap-3 lg:grid-cols-2">
        {controls.map(control=><article key={control.control_key} className="rounded-xl border border-[#edf1ec] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{control.display_name}</h3><span className="rounded-full bg-[#edf6ee] px-2.5 py-1 text-[10px] font-bold text-[#347048]">Not enforced in development</span></div>
          <p className="mt-2 text-xs leading-5 text-[#7e8b80]">{control.description}</p>
          <p className="mt-2 text-[10px] text-[#99a49a]">Stored configuration: {control.is_enabled?"Enabled":"Disabled"} · Last updated: {new Date(control.updated_at).toLocaleString("en-IN")}</p>
          {control.change_reason?<p className="mt-1 text-[10px] text-[#99a49a]">Recorded note: {control.change_reason}</p>:null}
        </article>)}
      </div>}
    </div>

    <div className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Deferred live-launch governance</h2><span className="rounded-full bg-[#f4f5f2] px-2.5 py-1 text-[9px] font-bold text-[#788579]">Not active in development</span></div>
      <p className="mt-1 text-xs leading-5 text-[#87948a]">Any pending two-person control requests are retained as historical planning records and are not applied here. At live launch, the company can decide which rules should become mandatory, which workflows should require approval, and which roles should have restricted access.</p>
      <div className="mt-4 space-y-2">{requests.map(item=><article key={item.id} className="rounded-xl border border-[#edf1ec] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold">{item.display_name}</p><span className="rounded-full bg-[#f4f5f2] px-2 py-1 text-[9px] font-semibold text-[#788579]">Deferred · no action taken</span></div>
        <p className="mt-1 text-[10px] text-[#87948a]">Proposed value: {item.proposed_value?"Enabled":"Disabled"} · Requested {new Date(item.requested_at).toLocaleString("en-IN")}</p>
        <p className="mt-1 text-xs text-[#7e8b80]">{item.reason}</p>
      </article>)}
      {requests.length===0?<p className="rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#87948a]">No pending live-launch control requests.</p>:null}</div>
      <p className="mt-4 rounded-xl bg-[#f7f8f5] p-4 text-[10px] leading-5 text-[#788579]">Industry-standard approach: keep development permissive, use this catalogue to document intended policy, and activate only explicitly approved, tested and reversible controls at production launch. Do not rely on UI-only switches; live restrictions must be enforced consistently in the backend and audited.</p>
    </div>
  </section>;
}
