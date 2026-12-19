import React, { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import CompanyAdminProductGovernance from "@/components/CompanyAdminProductGovernance";
import CompanyAdminStoreManagement from "@/components/CompanyAdminStoreManagement";

type Product = {
 id:string; title:string; brand_name:string|null; status:string; category_name:string|null;
 category_id:string|null; sku_count:number; created_at:string; owner_store_id:string|null;
 store_name:string|null; retailer_name:string|null;
};
type Store = {id:string;name:string;organization_name:string|null;city:string|null;locality:string|null;postal_code:string|null;status:string};
type Breakdown = {label:string;product_count:number};
type ProductInsights = {
 summary:{total_unique_products:number;total_product_listings:number;retailer_product_listings:number;duplicate_listings:number;filtered_unique_products:number;filtered_listings:number};
 categories:Breakdown[]; brands:Breakdown[]; products:Product[];
};

export default function CompanyAdminOperations({tab}:{tab:"Product Management"|"Store Management"}) {
 const [products,setProducts]=useState<Product[]>([]);
 const [stores,setStores]=useState<Store[]>([]);
 const [insights,setInsights]=useState<ProductInsights|null>(null);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [reason,setReason]=useState<Record<string,string>>({});
 const [query,setQuery]=useState("");
 const [category,setCategory]=useState("");
 const [brand,setBrand]=useState("");
 const [page,setPage]=useState(0);
 const pageSize=50;

 async function refresh(){
  setLoading(true);setError("");
  try {
   if(tab==="Product Management"){
    const {data,error}=await getSupabaseClient().rpc("get_lokli_company_admin_product_catalogue",{
     p_query:query.trim()||null,p_category_name:category||null,p_brand_name:brand||null,
     p_limit:pageSize,p_offset:page*pageSize,
    });
    if(error) throw error;
    setInsights(data as ProductInsights);
    setProducts((data?.products??[]) as Product[]);
   } else {
    const {data,error}=await getSupabaseClient().rpc("get_lokli_company_admin_workspace_snapshot");
    if(error) throw error;
    setStores((data?.stores??[]) as Store[]);
   }
  } catch(cause) {
   setError(cause instanceof Error?cause.message:"Unable to load Admin catalogue and store records.");
  } finally { setLoading(false); }
 }
 useEffect(()=>{if(tab==="Product Management") void refresh();},[tab,query,category,brand,page]);

 if (tab === "Store Management") return <CompanyAdminStoreManagement/>;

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

 const filteredStores=stores.filter(s=>[s.name,s.organization_name,s.city,s.locality,s.status].some(x=>(x??"").toLowerCase().includes(query.toLowerCase())));
 const field="rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-xs outline-none focus:border-[#65866c]";
 const card="rounded-xl border border-[#e8eee6] p-4";
 const maxCategory=Math.max(1,...(insights?.categories??[]).map(x=>x.product_count));
 const maxBrand=Math.max(1,...(insights?.brands??[]).map(x=>x.product_count));
 const pageCount=Math.ceil((insights?.summary.filtered_listings??0)/pageSize);

 return <section className="mt-7 rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold">{tab==="Product Management"?"Unified product catalogue & retailer inventory":"Retailer store operations"}</h2><p className="mt-1 text-xs text-[#87948a]">{tab==="Product Management"?"Retailer-added products appear here automatically alongside the shared catalogue. Identical normalized product name + brand combinations count once in the unique-product total; store listings remain individually traceable.":"Review retailer stores and activate, suspend, or return stores to draft."} Status changes require a reason and are audit logged.</p></div><button type="button" onClick={()=>void refresh()} disabled={loading} className={field}>{loading?"Refreshing…":"Refresh"}</button></div>

  {tab==="Product Management"&&insights?<>
   <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {[
     ["Total unique products",insights.summary.total_unique_products,"Duplicate retailer entries counted once"],
     ["Retailer product listings",insights.summary.retailer_product_listings,"Products added by retailer stores"],
     ["All product listings",insights.summary.total_product_listings,"Master catalogue + retailer entries"],
     ["Duplicate listings",insights.summary.duplicate_listings,"Same normalized name & brand"],
    ].map(([label,value,hint])=><article key={String(label)} className="rounded-xl border border-[#e5ece4] bg-[#fbfdfb] p-4"><p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#839187]">{label}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-[#1d4932]">{Number(value).toLocaleString("en-IN")}</p><p className="mt-1 text-[10px] text-[#94a095]">{hint}</p></article>)}
   </div>

   <div className="mt-4 grid gap-4 xl:grid-cols-2">
    <section className="rounded-xl border border-[#e8eee6] p-4"><div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Category-wise products</h3><p className="mt-1 text-[10px] text-[#87948a]">Unique products in each category</p></div><span className="text-[10px] text-[#87948a]">{insights.categories.length} categories</span></div>
     <div className="mt-4 space-y-3">{insights.categories.slice(0,8).map(item=><div key={item.label}><div className="mb-1 flex justify-between gap-3 text-[10px]"><span className="truncate text-[#53665a]">{item.label}</span><strong className="tabular-nums text-[#315e45]">{item.product_count.toLocaleString("en-IN")}</strong></div><div className="h-2 overflow-hidden rounded-full bg-[#edf2ec]"><div className="h-full rounded-full bg-[#4d8b61]" style={{width:(item.product_count/maxCategory*100)+"%"}}/></div></div>)}{insights.categories.length===0?<p className="text-xs text-[#87948a]">No category data yet.</p>:null}</div>
    </section>
    <section className="rounded-xl border border-[#e8eee6] p-4"><div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Brand-wise products</h3><p className="mt-1 text-[10px] text-[#87948a]">Unique products grouped by brand</p></div><span className="text-[10px] text-[#87948a]">{insights.brands.length} brands</span></div>
     <div className="mt-4 space-y-3">{insights.brands.slice(0,8).map(item=><div key={item.label}><div className="mb-1 flex justify-between gap-3 text-[10px]"><span className="truncate text-[#53665a]">{item.label}</span><strong className="tabular-nums text-[#315e45]">{item.product_count.toLocaleString("en-IN")}</strong></div><div className="h-2 overflow-hidden rounded-full bg-[#edf2ec]"><div className="h-full rounded-full bg-[#83a96f]" style={{width:(item.product_count/maxBrand*100)+"%"}}/></div></div>)}{insights.brands.length===0?<p className="text-xs text-[#87948a]">No brand data yet.</p>:null}</div>
    </section>
   </div>
  </>:null}

  <div className="mt-5 flex flex-col gap-2 lg:flex-row">
   <input value={query} onChange={e=>{setPage(0);setQuery(e.target.value);}} placeholder={tab==="Product Management"?"Search product, brand, category, SKU, barcode or retailer…":"Search store, retailer, locality…"} className={field+" w-full lg:max-w-lg"}/>
   {tab==="Product Management"?<>
    <select aria-label="Filter products by category" value={category} onChange={e=>{setPage(0);setCategory(e.target.value);}} className={field+" lg:max-w-[220px]"}><option value="">All categories</option>{(insights?.categories??[]).map(x=><option key={x.label} value={x.label}>{x.label}</option>)}</select>
    <select aria-label="Filter products by brand" value={brand} onChange={e=>{setPage(0);setBrand(e.target.value);}} className={field+" lg:max-w-[220px]"}><option value="">All brands</option>{(insights?.brands??[]).map(x=><option key={x.label} value={x.label}>{x.label}</option>)}</select>
    {(query||category||brand)?<button type="button" onClick={()=>{setQuery("");setCategory("");setBrand("");setPage(0);}} className={field}>Clear filters</button>:null}
   </>:null}
  </div>
  {error?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
  {notice?<p role="status" className="mt-3 rounded-lg bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p>:null}

  {loading?<p className="py-8 text-xs text-[#87948a]">Loading live records…</p>:tab==="Product Management"?<div className="mt-4 space-y-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold text-[#53665a]">Retailer and catalogue product records</p><p className="text-[10px] text-[#87948a]">{(insights?.summary.filtered_listings??0).toLocaleString("en-IN")} matching listings · {(insights?.summary.filtered_unique_products??0).toLocaleString("en-IN")} unique products</p></div>
   {products.map(p=><article key={p.id} className={card}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="text-sm font-semibold">{p.title}</h3><p className="mt-1 text-[10px] text-[#87948a]">{p.brand_name??"No brand"} · {p.category_name??"Uncategorised"} · {p.sku_count} SKUs</p><p className="mt-1 text-[10px] font-medium text-[#45654d]">{p.owner_store_id?(p.retailer_name??"Retailer") +" · "+(p.store_name??"Store"):"Lokli master catalogue"}</p><p className="mt-1 text-[10px] text-[#9aa69c]">Created {new Date(p.created_at).toLocaleDateString("en-IN")}</p></div><span className="rounded-full bg-[#f1f5f0] px-3 py-1 text-[10px] capitalize">{p.status}</span></div>
    <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input aria-label={"Reason for product status change "+p.title} value={reason[p.id]??""} onChange={e=>setReason({...reason,[p.id]:e.target.value})} placeholder="Reason for change (required)" className={field+" flex-1"}/><div className="flex flex-wrap gap-2">{(["active","draft","archived"] as const).filter(s=>s!==p.status).map(s=><button key={s} type="button" disabled={busy===p.id} onClick={()=>void changeStatus(p.id,s)} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold capitalize disabled:opacity-50">{busy===p.id?"Saving…":s==="active"?"Publish":s==="draft"?"Return to draft":"Archive"}</button>)}</div></div>
   </article>)}
   {products.length===0?<p className="py-6 text-xs text-[#87948a]">No matching product listings found.</p>:null}
   <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf1ec] pt-4"><p className="text-[10px] text-[#87948a]">Page {page+1} of {Math.max(1,pageCount)} · 50 listings per page</p><div className="flex gap-2"><button type="button" disabled={page===0} onClick={()=>setPage(p=>Math.max(0,p-1))} className={field+" disabled:opacity-40"}>Previous</button><button type="button" disabled={(page+1)*pageSize>=(insights?.summary.filtered_listings??0)} onClick={()=>setPage(p=>p+1)} className={field+" disabled:opacity-40"}>Next</button></div></div>
  </div>:<div className="mt-4 space-y-3">{filteredStores.map(s=><article key={s.id} className={card}><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold">{s.name}</h3><p className="mt-1 text-[10px] text-[#87948a]">{s.organization_name??"Organisation not linked"} · {[s.locality,s.city,s.postal_code].filter(Boolean).join(", ")||"Location not configured"}</p><p className="mt-1 font-mono text-[9px] text-[#a0aaa1]">{s.id}</p></div><span className="rounded-full bg-[#f1f5f0] px-3 py-1 text-[10px] capitalize">{s.status}</span></div><div className="mt-3 flex flex-col gap-2 sm:flex-row"><input aria-label="Reason for store status change" value={reason[s.id]??""} onChange={e=>setReason({...reason,[s.id]:e.target.value})} placeholder="Reason for change (required)" className={field+" flex-1"}/><div className="flex flex-wrap gap-2">{(["active","suspended","draft"] as const).filter(x=>x!==s.status).map(status=><button key={status} type="button" disabled={busy===s.id} onClick={()=>void changeStatus(s.id,status)} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold capitalize disabled:opacity-50">{busy===s.id?"Saving…":status==="active"?"Activate":status==="suspended"?"Suspend":"Return to draft"}</button>)}</div></div></article>)}{filteredStores.length===0?<p className="py-6 text-xs text-[#87948a]">No matching retailer stores found.</p>:null}</div>}
  {tab==="Product Management"?<p className="mt-4 text-[10px] text-[#87948a]">Unique product count groups entries by normalized product name and brand. Store-level records and status controls remain separate. Search and filters cover the full catalogue, not just the visible page.</p>:<p className="mt-4 text-[10px] text-[#87948a]">Showing up to 100 stores from the Admin workspace snapshot.</p>}
  {tab==="Product Management"?<CompanyAdminProductGovernance/>:null}
 </section>;
}
