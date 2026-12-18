import React, { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type Product = {id:string;title:string;brand_name:string|null;status:string;category_name:string|null;sku_count:number;created_at:string};
type Store = {id:string;name:string;organization_name:string|null;city:string|null;locality:string|null;postal_code:string|null;status:string};

export default function CompanyAdminOperations({tab}:{tab:"Product Management"|"Store Management"}) {
 const [products,setProducts]=useState<Product[]>([]);
 const [stores,setStores]=useState<Store[]>([]);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [reason,setReason]=useState<Record<string,string>>({});
 const [query,setQuery]=useState("");
 async function refresh(){
  setLoading(true);setError("");
  try {
   const {data,error}=await getSupabaseClient().rpc("get_lokli_company_admin_workspace_snapshot");
   if(error) throw error;
   setProducts((data?.products??[]) as Product[]);
   setStores((data?.stores??[]) as Store[]);
  } catch(cause) {
   setError(cause instanceof Error?cause.message:"Unable to load Admin catalogue and store records.");
  } finally { setLoading(false); }
 }
 useEffect(()=>{void refresh();},[]);
 async function changeStatus(id:string,status:string){
  const note=(reason[id]??"").trim();
  if(note.length<5){setError("Please enter a reason (at least 5 characters) before saving.");return;}
  setBusy(id);setError("");setNotice("");
  const fn=tab==="Product Management"?"admin_set_lokli_product_status":"admin_set_lokli_store_status";
  const args=tab==="Product Management"?{p_product_id:id,p_status:status,p_reason:note}:{p_store_id:id,p_status:status,p_reason:note};
  try {
   const {error}=await getSupabaseClient().rpc(fn,args);
   if(error) throw error;
   setNotice("Status updated and recorded in the Admin audit log.");
   setReason(current=>({...current,[id]:""}));
   await refresh();
  } catch(cause) {
   setError(cause instanceof Error?cause.message:"Unable to update this Admin status. Please retry.");
  } finally { setBusy(""); }
 }
 const filteredProducts=products.filter(p=>[p.title,p.brand_name,p.category_name,p.status].some(x=>(x??"").toLowerCase().includes(query.toLowerCase())));
 const filteredStores=stores.filter(s=>[s.name,s.organization_name,s.city,s.locality,s.status].some(x=>(x??"").toLowerCase().includes(query.toLowerCase())));
 const field="rounded-lg border border-[#dce3d8] px-3 py-2 text-xs outline-none focus:border-[#65866c]";
 const card="rounded-xl border border-[#e8eee6] p-4";
 return <section className="mt-7 rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold">{tab==="Product Management"?"Shared product catalogue controls":"Retailer store operations"}</h2><p className="mt-1 text-xs text-[#87948a]">{tab==="Product Management"?"Review catalogue records and publish, return to draft, or archive products.":"Review retailer stores and activate, suspend, or return stores to draft."} Every status change requires a reason and is audited.</p></div><button type="button" onClick={()=>void refresh()} className={field}>Refresh</button></div>
  <div className="mt-4"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={tab==="Product Management"?"Search product, brand, category…":"Search store, retailer, locality…"} className={field+" w-full sm:max-w-sm"}/></div>
  {error?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
  {notice?<p role="status" className="mt-3 rounded-lg bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p>:null}
  {loading?<p className="py-8 text-xs text-[#87948a]">Loading live records…</p>:tab==="Product Management"?<div className="mt-4 space-y-3">{filteredProducts.map(p=><article key={p.id} className={card}><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold">{p.title}</h3><p className="mt-1 text-[10px] text-[#87948a]">{p.brand_name??"No brand"} · {p.category_name??"Uncategorised"} · {p.sku_count} SKUs</p><p className="mt-1 text-[10px] text-[#9aa69c]">Created {new Date(p.created_at).toLocaleDateString("en-IN")}</p></div><span className="rounded-full bg-[#f1f5f0] px-3 py-1 text-[10px] capitalize">{p.status}</span></div><div className="mt-3 flex flex-col gap-2 sm:flex-row"><input aria-label="Reason for product status change" value={reason[p.id]??""} onChange={e=>setReason({...reason,[p.id]:e.target.value})} placeholder="Reason for change (required)" className={field+" flex-1"}/><div className="flex flex-wrap gap-2">{(["active","draft","archived"] as const).filter(s=>s!==p.status).map(s=><button key={s} type="button" disabled={busy===p.id} onClick={()=>void changeStatus(p.id,s)} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold capitalize disabled:opacity-50">{busy===p.id?"Saving…":s==="active"?"Publish":s==="draft"?"Return to draft":"Archive"}</button>)}</div></div></article>)}{filteredProducts.length===0?<p className="py-6 text-xs text-[#87948a]">No matching catalogue products found.</p>:null}</div>:<div className="mt-4 space-y-3">{filteredStores.map(s=><article key={s.id} className={card}><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold">{s.name}</h3><p className="mt-1 text-[10px] text-[#87948a]">{s.organization_name??"Organisation not linked"} · {[s.locality,s.city,s.postal_code].filter(Boolean).join(", ")||"Location not configured"}</p><p className="mt-1 font-mono text-[9px] text-[#a0aaa1]">{s.id}</p></div><span className="rounded-full bg-[#f1f5f0] px-3 py-1 text-[10px] capitalize">{s.status}</span></div><div className="mt-3 flex flex-col gap-2 sm:flex-row"><input aria-label="Reason for store status change" value={reason[s.id]??""} onChange={e=>setReason({...reason,[s.id]:e.target.value})} placeholder="Reason for change (required)" className={field+" flex-1"}/><div className="flex flex-wrap gap-2">{(["active","suspended","draft"] as const).filter(x=>x!==s.status).map(status=><button key={status} type="button" disabled={busy===s.id} onClick={()=>void changeStatus(s.id,status)} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold capitalize disabled:opacity-50">{busy===s.id?"Saving…":status==="active"?"Activate":status==="suspended"?"Suspend":"Return to draft"}</button>)}</div></div></article>)}{filteredStores.length===0?<p className="py-6 text-xs text-[#87948a]">No matching retailer stores found.</p>:null}</div>}
  <p className="mt-4 text-[10px] text-[#87948a]">Showing up to 100 records from the Admin workspace snapshot. Retailer inventory, store staff, and customer data remain managed in their respective workspaces.</p>
 </section>;
}
