import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import CompanyAdminSupplierAccounts from "@/components/CompanyAdminSupplierAccounts";
import CompanyAdminSupplierOperationalDetail from "@/components/CompanyAdminSupplierOperationalDetail";

type RetailerLink = { organization_id:string; name:string; status:string; is_active:boolean; is_preferred:boolean };
type Supplier = {
 id:string; name:string; legal_name:string|null; gstin:string|null; status:string; created_at:string; updated_at:string;
 business_type:string; connection_model:string; dispatch_responsibility:string;
 retailer_relationship_count:number; active_retailer_relationship_count:number; active_login_count:number; suspended_login_count:number;
 area:string|null; city:string|null; state:string|null; postal_code:string|null; address:string|null; contact_name:string|null; contact_email:string|null; contact_phone:string|null; mapped_product_count:number;
 products:Array<{mapping_id:string;supplier_product_name:string|null;supplier_sku:string|null;product_id:string|null;product_name:string|null;brand_name:string|null;category_name:string|null;status:string}>;
 purchase_order_count:number; purchase_order_value_paise:number; open_purchase_order_count:number; dispatch_count:number; grn_count:number;
 invoice_count:number; invoiced_amount_paise:number; paid_amount_paise:number; overdue_invoice_count:number; open_invoice_dispute_count:number;
 pending_trade_terms_count:number; last_purchase_order_at:string|null; outstanding_amount_paise:number; retailers:RetailerLink[];
};
type Summary = {total_suppliers:number;active_suppliers:number;pending_suppliers:number;suspended_suppliers:number;retailer_relationships:number;purchase_orders:number;purchase_order_value_paise:number;invoices:number;outstanding_amount_paise:number;overdue_invoices:number;open_invoice_disputes:number};
type Directory = {summary:Summary;total_filtered:number;available_areas:string[];available_states:string[];suppliers:Supplier[];alerts:Array<{supplier_id:string;supplier_name:string;alert_type:string;priority:string;detail:string}>};
const field="w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-xs outline-none focus:border-[#65866c]";
const card="rounded-2xl border border-[#e5ece4] bg-white p-4 sm:p-5";
const money=(value:number)=>"₹"+(Number(value||0)/100).toLocaleString("en-IN",{maximumFractionDigits:0});
function gstinState(value:string|null){if(!value)return "Missing";return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value.toUpperCase())?"Format valid":"Check format";}
export default function CompanyAdminSupplierManagement(){
 const [data,setData]=useState<Directory|null>(null);
 const [query,setQuery]=useState("");
 const [status,setStatus]=useState("");
 const [area,setArea]=useState("");
 const [stateName,setStateName]=useState("");
 const [product,setProduct]=useState("");
 const [page,setPage]=useState(0);
 const pageSize=25;
 const [selected,setSelected]=useState("");
 const [reasons,setReasons]=useState<Record<string,string>>({});
 const [nextStatus,setNextStatus]=useState<Record<string,string>>({});
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [supplierLoginAccounts,setSupplierLoginAccounts]=useState<Array<{username:string;status:string;must_change_password:boolean}>>([]);
 const [resetUsername,setResetUsername]=useState("");
 const [newResetUsername,setNewResetUsername]=useState("");
 const [resetPassword,setResetPassword]=useState("");
 const [confirmResetPassword,setConfirmResetPassword]=useState("");
 const [resetPanelOpen,setResetPanelOpen]=useState(false);
 const [resetBusy,setResetBusy]=useState(false);

 const [showNewBusiness,setShowNewBusiness]=useState(false);
 const [editingSupplier,setEditingSupplier]=useState(false);
 const [editReason,setEditReason]=useState("");
 const [editDraft,setEditDraft]=useState({name:"",legalName:"",gstin:"",contactName:"",contactEmail:"",contactPhone:"",address:"",area:"",city:"",state:"",postalCode:"",businessType:"distributor_supplier",connectionModel:"admin_assigned",dispatchResponsibility:"self_dispatch"});
 const refresh=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const {data:result,error:rpcError}=await getSupabaseClient().rpc("get_lokli_company_admin_supplier_directory",{
    p_query:query.trim()||null,p_status:status||null,p_area:area.trim()||null,p_state:stateName.trim()||null,p_product:product.trim()||null,p_limit:pageSize,p_offset:page*pageSize
   });
   if(rpcError)throw rpcError;
   setData(result as Directory);
   const rows=(result?.suppliers??[]) as Supplier[];
   if(!selected&&rows[0])setSelected(rows[0].id);
   if(selected&&!rows.some(row=>row.id===selected))setSelected(rows[0]?.id??"");
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to load supplier management records.");}
  finally{setLoading(false);}
 },[query,status,area,stateName,product,selected,page]);
 useEffect(()=>{void refresh();},[refresh]);
 const suppliers=data?.suppliers??[];
 const current=suppliers.find(row=>row.id===selected)??null;
 const filteredAlerts=data?.alerts??[];
 const summary=data?.summary;
 function startSupplierEdit(row:Supplier){
  setEditDraft({name:row.name??"",legalName:row.legal_name??"",gstin:row.gstin??"",contactName:row.contact_name??"",contactEmail:row.contact_email??"",contactPhone:row.contact_phone??"",address:row.address??"",area:row.area??"",city:row.city??"",state:row.state??"",postalCode:row.postal_code??"",businessType:row.business_type==="manufacturer_distributor"?"manufacturer_distributor":"distributor_supplier",connectionModel:["direct_retailers","through_distributors","both","admin_assigned"].includes(row.connection_model)?row.connection_model:"admin_assigned",dispatchResponsibility:row.dispatch_responsibility==="assigned_distributor"?"assigned_distributor":"self_dispatch"});
  setEditReason("");setEditingSupplier(true);
 }
 async function saveSupplierEdit(){
  if(!current)return;
  if(editReason.trim().length<5){setError("Enter a reason of at least 5 characters for supplier record edits.");return;}
  setBusy(current.id);setError("");setNotice("");
  try{
   const {error:rpcError}=await getSupabaseClient().rpc("admin_update_lokli_supplier_details",{
    p_supplier_organization_id:current.id,p_name:editDraft.name,p_legal_name:editDraft.legalName||null,p_gstin:editDraft.gstin||null,
    p_contact_name:editDraft.contactName||null,p_contact_email:editDraft.contactEmail||null,p_contact_phone:editDraft.contactPhone||null,
    p_address:editDraft.address||null,p_area:editDraft.area||null,p_city:editDraft.city||null,p_state:editDraft.state||null,p_postal_code:editDraft.postalCode||null,
    p_business_type:editDraft.businessType,p_connection_model:editDraft.connectionModel,p_dispatch_responsibility:editDraft.dispatchResponsibility,p_reason:editReason.trim()
   });
   if(rpcError)throw rpcError;
   setNotice("Supplier business and onboarding details updated. The change was recorded in the Admin audit log.");
   setEditingSupplier(false);setEditReason("");
   await refresh();
  }catch(cause){setError(cause instanceof Error?cause.message:"Supplier record could not be updated.");}
  finally{setBusy("");}
 }

 async function loadSupplierLoginAccounts(organizationId:string){
  setError("");setSupplierLoginAccounts([]);setResetUsername("");
  try{
   const {data:result,error:invokeError}=await getSupabaseClient().functions.invoke("lokli-supplier-admin-accounts",{body:{action:"list",organizationId}});
   if(invokeError)throw invokeError;
   const accounts=(result?.accounts??[]) as Array<{username:string;status:string;must_change_password:boolean}>;
   setSupplierLoginAccounts(accounts);
   const active=accounts.filter(account=>account.status==="active");
   setResetUsername(active[0]?.username??"");
   setNewResetUsername(active[0]?.username??"");
   if(active.length===0)setError("No active supplier login is linked to this organisation.");
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to load supplier login accounts.");}
 }
 async function resetSupplierPassword(){
  if(!current||!resetUsername){setError("Select an active supplier login.");return;}
  const normalizedNewUsername=newResetUsername.trim().toUpperCase();
  if(!/^[A-Z0-9._-]{4,32}$/.test(normalizedNewUsername)){setError("New Login ID must be 4–32 characters: A–Z, 0–9, dot, underscore or hyphen.");return;}
  if(resetPassword.length<8||resetPassword.length>72){setError("New password must contain 8–72 characters.");return;}
  if(resetPassword!==confirmResetPassword){setError("New password and confirmation do not match.");return;}
  setResetBusy(true);setError("");setNotice("");
  try{
   const {data:result,error:invokeError}=await getSupabaseClient().functions.invoke("lokli-supplier-admin-accounts",{body:{action:"reset_password",organizationId:current.id,username:resetUsername,newUsername:normalizedNewUsername,newPassword:resetPassword}});
   if(invokeError){
    const response=(invokeError as typeof invokeError & {context?:Response}).context;
    const payload=response?.clone?await response.clone().json().catch(()=>null) as {detail?:string;error?:string}|null:null;
    throw new Error(payload?.detail||payload?.error||invokeError.message);
   }
   if(result?.success!==true)throw new Error(result?.detail||result?.error||"Supplier password reset failed.");
   setNotice("Supplier credentials reset successfully. New Login ID: "+normalizedNewUsername+". Supplier must change the password when next prompted.");
   setResetPassword("");setConfirmResetPassword("");setResetPanelOpen(false);
   await loadSupplierLoginAccounts(current.id);
   await refresh();
  }catch(cause){setError(cause instanceof Error?cause.message:"Supplier password reset failed.");}
  finally{setResetBusy(false);}
 }
 async function saveStatus(row:Supplier){
  const reason=(reasons[row.id]??"").trim();
  const target=nextStatus[row.id]??(row.status==="active"?"suspended":"active");
  if(reason.length<5){setError("Enter a reason of at least 5 characters before changing supplier status.");return;}
  setBusy(row.id);setError("");setNotice("");
  try{
   const {error:rpcError}=await getSupabaseClient().rpc("admin_set_lokli_supplier_status",{
    p_supplier_organization_id:row.id,p_status:target,p_reason:reason
   });
   if(rpcError)throw rpcError;
   setNotice(row.name+" status changed to "+target+". Supplier logins were synchronised and the action was audit logged.");
   setReasons(v=>({...v,[row.id]:""}));setNextStatus(v=>({...v,[row.id]:target}));
   await refresh();
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to update supplier status.");}
  finally{setBusy("");}
 }
 const stats=useMemo(()=>[
  {label:"Total suppliers",value:summary?.total_suppliers??0,tone:"blue"},
  {label:"Active suppliers",value:summary?.active_suppliers??0,tone:"emerald"},
  {label:"Pending review",value:summary?.pending_suppliers??0,tone:"amber"},
  {label:"Suspended",value:summary?.suspended_suppliers??0,tone:"rose"},
  {label:"Purchase orders",value:summary?.purchase_orders??0,tone:"violet"},
  {label:"Outstanding",value:money(summary?.outstanding_amount_paise??0),tone:"orange"},
  {label:"Overdue invoices",value:summary?.overdue_invoices??0,tone:"pink"},
  {label:"Open disputes",value:summary?.open_invoice_disputes??0,tone:"cyan"},
 ],[summary]);
 const statTone:Record<string,string>={blue:"border-blue-200 bg-blue-50 text-blue-800",emerald:"border-emerald-200 bg-emerald-50 text-emerald-800",amber:"border-amber-200 bg-amber-50 text-amber-800",rose:"border-rose-200 bg-rose-50 text-rose-800",violet:"border-violet-200 bg-violet-50 text-violet-800",orange:"border-orange-200 bg-orange-50 text-orange-800",pink:"border-pink-200 bg-pink-50 text-pink-800",cyan:"border-cyan-200 bg-cyan-50 text-cyan-800"};
 return <section className="mt-7 space-y-5">
  <div className="overflow-hidden rounded-3xl border border-indigo-200 bg-gradient-to-br from-[#153e68] via-[#4d3d8c] to-[#823f88] p-5 text-white shadow-lg shadow-indigo-100 sm:p-6">
   <div className="flex flex-wrap items-start justify-between gap-4"><div className="max-w-3xl"><p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[10px] font-bold uppercase tracking-[.15em] text-indigo-100">SUPPLIER SEGMENT DASHBOARD · ADMIN CONTROL</p><h2 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">Supplier network & procurement dashboard</h2><p className="mt-2 text-xs leading-5 text-indigo-100">Live overview of Admin-connected supplier organisations, activation, retailer relationships, mapped products, purchase orders, invoices and credit exposure. Manufacturer-only businesses stay in Manufacturer Management; manufacturer-distributors are visible in both workspaces. Admin onboarding and Login ID/password issuance are available through Add Supplier.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={()=>{setError("");setEditingSupplier(false);setShowNewBusiness(v=>!v);}} className="rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-indigo-800 shadow-sm hover:bg-indigo-50">{showNewBusiness?"Close onboarding":"+ Add Supplier"}</button><button type="button" onClick={()=>void refresh()} disabled={loading} className="rounded-xl border border-white/35 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15">{loading?"Refreshing…":"Refresh data"}</button></div></div>
   <div className="mt-6 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{stats.map(item=><article key={item.label} className={"rounded-2xl border p-3 shadow-sm "+statTone[item.tone]}><p className="text-[9px] font-bold uppercase tracking-wide opacity-75">{item.label}</p><p className="mt-2 text-xl font-bold tracking-tight">{item.value}</p></article>)}</div>
  </div>
  {showNewBusiness?<CompanyAdminSupplierAccounts onClose={()=>setShowNewBusiness(false)} onCreated={()=>{void refresh();}}/>:null}
  <div className={card+" border-indigo-100 shadow-sm shadow-indigo-50"}>
   <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.13em] text-indigo-600">Network intelligence</p><h3 className="mt-1 text-sm font-semibold text-[#26384f]">Find suppliers by territory, status or product</h3></div><span className="rounded-full bg-indigo-50 px-3 py-1 text-[10px] font-semibold text-indigo-700">Area · State · Product · Brand · SKU</span></div>
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <input aria-label="Search suppliers" value={query} onChange={e=>{setPage(0);setQuery(e.target.value)}} placeholder="Search supplier, GSTIN, contact, retailer…" className={field}/>
    <select aria-label="Filter supplier status" value={status} onChange={e=>{setPage(0);setStatus(e.target.value)}} className={field}><option value="">All supplier statuses</option><option value="pending">Pending</option><option value="active">Active</option><option value="suspended">Suspended</option></select>
    <input aria-label="Filter supplier by area or locality" list="supplier-area-options" value={area} onChange={e=>{setPage(0);setArea(e.target.value)}} placeholder="Area / locality / PIN code" className={field}/>
    <datalist id="supplier-area-options">{(data?.available_areas??[]).map(value=><option key={value} value={value}/>)}</datalist>
    <input aria-label="Filter supplier by state" list="supplier-state-options" value={stateName} onChange={e=>{setPage(0);setStateName(e.target.value)}} placeholder="State" className={field}/>
    <datalist id="supplier-state-options">{(data?.available_states??[]).map(value=><option key={value} value={value}/>)}</datalist>
    <input aria-label="Filter suppliers by product, brand or category" value={product} onChange={e=>{setPage(0);setProduct(e.target.value)}} placeholder="Product / brand / category / SKU" className={field}/>
    <button type="button" onClick={()=>{setPage(0);setQuery("");setStatus("");setArea("");setStateName("");setProduct("");}} className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">Clear all filters</button>
   </div>
   {error?<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
   {notice?<p role="status" className="mt-4 rounded-xl bg-[#f1f7ef] p-3 text-xs text-[#315e45]">{notice}</p>:null}
   <div className="mt-4 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Supplier records</h3><span className="text-[10px] text-[#87948a]">{data?.total_filtered??0} matching organisations</span></div>
   {loading?<p className="py-8 text-center text-xs text-[#87948a]">Loading supplier records…</p>:suppliers.length===0?<p className="mt-4 rounded-xl bg-[#f7faf6] p-5 text-xs text-[#87948a]">No suppliers match these filters.</p>:<div className="mt-3 space-y-2">{suppliers.map(row=><div key={row.id} className={selected===row.id?"flex w-full items-start gap-2 rounded-xl border border-violet-300 bg-gradient-to-r from-violet-50 to-blue-50 p-3 shadow-sm shadow-violet-100":"flex w-full items-start gap-2 rounded-xl border border-[#edf1ec] bg-white p-3 transition hover:border-blue-200 hover:bg-blue-50/40"}>
      <button type="button" onClick={()=>setSelected(row.id)} className="min-w-0 flex-1 p-1 text-left"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="text-sm font-semibold">{row.name}</p><p className="mt-1 text-[10px] text-[#87948a]">{row.legal_name??"Legal name not provided"} · GSTIN {row.gstin??"not provided"}</p><p className="mt-1 text-[9px] font-semibold capitalize text-[#58735d]">{row.business_type?.replaceAll("_"," + ")??"Supplier"} · {row.connection_model?.replaceAll("_"," ")??"admin assigned"}</p><p className="mt-1 text-[10px] text-[#87948a]">{[row.area,row.city,row.state,row.postal_code].filter(Boolean).join(" · ")||"Territory not provided"} · {row.mapped_product_count??0} mapped products</p></div><span className={"rounded-full px-3 py-1 text-[10px] font-bold capitalize "+(row.status==="active"?"bg-emerald-100 text-emerald-800":row.status==="pending"?"bg-amber-100 text-amber-800":"bg-rose-100 text-rose-800")}>{row.status}</span></div><div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[10px] text-[#637366]"><span>{row.retailer_relationship_count} retailer links</span><span>{row.active_login_count} active logins</span><span>{row.purchase_order_count} POs</span><span>{row.invoice_count} invoices</span><span>{money(row.outstanding_amount_paise)} outstanding</span></div></button>
      <button type="button" onClick={()=>{setSelected(row.id);startSupplierEdit(row);}} className="shrink-0 rounded-lg border border-violet-200 bg-white px-3 py-2 text-[10px] font-semibold text-violet-800">Edit</button>
     </div>)}</div>}
   {!loading&&data&&data.total_filtered>0?<div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf1ec] pt-3"><p className="text-[10px] text-[#87948a]">Showing {page*pageSize+1}–{Math.min((page+1)*pageSize,data.total_filtered)} of {data.total_filtered} matching suppliers</p><div className="flex gap-2"><button type="button" disabled={page===0} onClick={()=>setPage(value=>Math.max(0,value-1))} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold disabled:opacity-40">Previous</button><button type="button" disabled={(page+1)*pageSize>=data.total_filtered} onClick={()=>setPage(value=>value+1)} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold disabled:opacity-40">Next</button></div></div>:null}
  </div>
  {current?<div className="grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
   <div className={card}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-base font-semibold">{current.name}</h3><p className="mt-1 text-xs text-[#87948a]">{current.legal_name??"Legal name not provided"} · Created {new Date(current.created_at).toLocaleDateString("en-IN")}</p></div><div className="flex items-center gap-2"><span className="rounded-full bg-[#eef4ed] px-3 py-1 text-[10px] font-semibold capitalize text-[#47704e]">{current.status}</span></div></div>
    {editingSupplier?<div className="mt-4 rounded-2xl border border-violet-100 bg-violet-50/40 p-4"><h4 className="text-sm font-semibold text-violet-950">Edit supplier business record</h4><p className="mt-1 text-[10px] text-[#87948a]">Changes to a Manufacturer + Distributor update the shared organisation identity used by both Admin segments.</p><div className="mt-3 grid gap-2 sm:grid-cols-2"><label className="text-[10px] font-semibold">Business name<input value={editDraft.name} onChange={e=>setEditDraft(v=>({...v,name:e.target.value}))} className={field+" mt-1"}/></label><label className="text-[10px] font-semibold">Legal name<input value={editDraft.legalName} onChange={e=>setEditDraft(v=>({...v,legalName:e.target.value}))} className={field+" mt-1"}/></label><label className="text-[10px] font-semibold">GSTIN<input maxLength={15} value={editDraft.gstin} onChange={e=>setEditDraft(v=>({...v,gstin:e.target.value.toUpperCase()}))} className={field+" mt-1"}/></label><label className="text-[10px] font-semibold">Contact person<input value={editDraft.contactName} onChange={e=>setEditDraft(v=>({...v,contactName:e.target.value}))} className={field+" mt-1"}/></label><label className="text-[10px] font-semibold">Contact email<input type="email" value={editDraft.contactEmail} onChange={e=>setEditDraft(v=>({...v,contactEmail:e.target.value}))} className={field+" mt-1"}/></label><label className="text-[10px] font-semibold">Contact phone<input value={editDraft.contactPhone} onChange={e=>setEditDraft(v=>({...v,contactPhone:e.target.value}))} className={field+" mt-1"}/></label><label className="text-[10px] font-semibold sm:col-span-2">Address<input value={editDraft.address} onChange={e=>setEditDraft(v=>({...v,address:e.target.value}))} className={field+" mt-1"}/></label><label className="text-[10px] font-semibold">Area / locality<input value={editDraft.area} onChange={e=>setEditDraft(v=>({...v,area:e.target.value}))} className={field+" mt-1"}/></label><label className="text-[10px] font-semibold">City<input value={editDraft.city} onChange={e=>setEditDraft(v=>({...v,city:e.target.value}))} className={field+" mt-1"}/></label><label className="text-[10px] font-semibold">State<input value={editDraft.state} onChange={e=>setEditDraft(v=>({...v,state:e.target.value}))} className={field+" mt-1"}/></label><label className="text-[10px] font-semibold">PIN code<input value={editDraft.postalCode} onChange={e=>setEditDraft(v=>({...v,postalCode:e.target.value}))} className={field+" mt-1"}/></label><label className="text-[10px] font-semibold">Business type<select value={editDraft.businessType} onChange={e=>setEditDraft(v=>({...v,businessType:e.target.value}))} className={field+" mt-1"}><option value="distributor_supplier">Distributor / Supplier</option><option value="manufacturer_distributor">Manufacturer + Distributor</option></select></label><label className="text-[10px] font-semibold">Connection model<select value={editDraft.connectionModel} onChange={e=>setEditDraft(v=>({...v,connectionModel:e.target.value}))} className={field+" mt-1"}><option value="direct_retailers">Direct retailers</option><option value="through_distributors">Through distributors</option><option value="both">Both</option><option value="admin_assigned">Admin assigned</option></select></label><label className="text-[10px] font-semibold">Dispatch responsibility<select value={editDraft.dispatchResponsibility} onChange={e=>setEditDraft(v=>({...v,dispatchResponsibility:e.target.value}))} className={field+" mt-1"}><option value="self_dispatch">Self dispatch</option><option value="assigned_distributor">Assigned distributor</option></select></label><label className="text-[10px] font-semibold sm:col-span-2">Reason for edit (required)<input value={editReason} onChange={e=>setEditReason(e.target.value)} placeholder="Reason for correcting this supplier record" className={field+" mt-1"}/></label></div><div className="mt-3 flex gap-2"><button type="button" disabled={busy===current.id} onClick={()=>void saveSupplierEdit()} className="rounded-lg bg-violet-700 px-4 py-2 text-[10px] font-semibold text-white disabled:opacity-50">{busy===current.id?"Saving…":"Save supplier changes"}</button><button type="button" onClick={()=>setEditingSupplier(false)} className="rounded-lg border border-[#dce3d8] px-4 py-2 text-[10px] font-semibold">Cancel</button></div></div>:null}
    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[
     ["Business address",current.address??"Not provided"],["Business type",current.business_type?.replaceAll("_"," + ")??"Supplier"],["Connection model",current.connection_model?.replaceAll("_"," ")??"Admin assigned"],["Dispatch responsibility",current.dispatch_responsibility?.replaceAll("_"," ")??"Self dispatch"],["GSTIN",current.gstin??"Not provided"],["GSTIN format",gstinState(current.gstin)],["Area / locality",current.area??"Not provided"],["City / State",[current.city,current.state].filter(Boolean).join(", ")||"Not provided"],["PIN code",current.postal_code??"Not provided"],["Contact person",current.contact_name??"Not provided"],["Contact email",current.contact_email??"Not provided"],["Contact phone",current.contact_phone??"Not provided"],["Active retailer links",current.active_retailer_relationship_count],
     ["Active supplier logins",current.active_login_count],["Suspended logins",current.suspended_login_count],["Pending trade terms",current.pending_trade_terms_count],
     ["Purchase orders",current.purchase_order_count],["Open purchase orders",current.open_purchase_order_count],["PO value",money(current.purchase_order_value_paise)],
     ["Dispatches",current.dispatch_count],["Goods receipts (GRN)",current.grn_count],["Supplier invoices",current.invoice_count],
     ["Invoiced",money(current.invoiced_amount_paise)],["Paid",money(current.paid_amount_paise)],["Outstanding",money(current.outstanding_amount_paise)],
     ["Overdue invoices",current.overdue_invoice_count],["Open invoice disputes",current.open_invoice_dispute_count],["Last PO",current.last_purchase_order_at?new Date(current.last_purchase_order_at).toLocaleDateString("en-IN"):"No PO yet"],
    ].map(([label,value])=><div key={String(label)} className="rounded-xl border border-[#edf1ec] p-3"><p className="text-[9px] uppercase tracking-wide text-[#87948a]">{label}</p><p className="mt-1 break-words text-xs font-semibold text-[#334c3a]">{value}</p></div>)}</div>
    <div className="mt-5"><h4 className="text-xs font-semibold">Supplier product coverage</h4>{current.products?.length?<div className="mt-2 grid gap-2 sm:grid-cols-2">{current.products.map(product=><div key={product.mapping_id} className="rounded-xl border border-[#edf1ec] p-3"><p className="text-xs font-semibold">{product.product_name??product.supplier_product_name??"Unmapped supplier product"}</p><p className="mt-1 text-[10px] text-[#87948a]">{[product.brand_name,product.category_name,product.supplier_sku?("SKU "+product.supplier_sku):null].filter(Boolean).join(" · ")||"No brand/category mapped"}</p><p className="mt-1 text-[9px] capitalize text-[#58735d]">{product.status}</p></div>)}</div>:<p className="mt-2 text-xs text-[#87948a]">No product catalogue mappings recorded yet.</p>}</div>
    <div className="mt-5"><h4 className="text-xs font-semibold">Connected retailer organisations</h4>{current.retailers.length?<div className="mt-2 space-y-2">{current.retailers.map(link=><div key={link.organization_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#edf1ec] px-3 py-2"><div><p className="text-xs font-semibold">{link.name}</p><p className="text-[10px] text-[#87948a]">{link.is_preferred?"Preferred retailer link":"Standard relationship"}</p></div><span className="text-[10px] capitalize text-[#617267]">{link.is_active?"Active":"Inactive"} · {link.status}</span></div>)}</div>:<p className="mt-2 text-xs text-[#87948a]">No retailer relationships recorded.</p>}</div>
   </div>
   <div className="space-y-5">
    <div className={card}><h3 className="text-sm font-semibold">Supplier onboarding & account governance</h3><p className="mt-1 text-[10px] leading-5 text-[#87948a]">Supplier organisation status and linked supplier logins are controlled together. Status changes require a reason and are audit logged.</p><label className="mt-4 block text-[10px] font-semibold">New supplier status<select aria-label="New supplier status" value={nextStatus[current.id]??current.status} onChange={e=>setNextStatus(v=>({...v,[current.id]:e.target.value}))} className={field+" mt-1"}><option value="pending">Pending review</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label><label className="mt-3 block text-[10px] font-semibold">Reason for status change<textarea value={reasons[current.id]??""} onChange={e=>setReasons(v=>({...v,[current.id]:e.target.value}))} minLength={5} maxLength={1000} rows={3} className={field+" mt-1"} placeholder="Enter the review or operational reason…"/></label><button type="button" disabled={Boolean(busy)||!reasons[current.id]?.trim()||reasons[current.id].trim().length<5||(nextStatus[current.id]??current.status)===current.status} onClick={()=>void saveStatus(current)} className="mt-3 rounded-xl bg-[#1d4932] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy===current.id?"Saving…":"Save supplier status"}</button><div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
     <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-xs font-semibold text-indigo-950">Supplier login & password recovery</h4><p className="mt-1 text-[10px] leading-5 text-indigo-800">Reset an existing supplier login without creating a duplicate account or changing business data.</p></div><button type="button" onClick={()=>{setResetPanelOpen(value=>!value);if(!resetPanelOpen){setNotice("");void loadSupplierLoginAccounts(current.id);}}} className="rounded-lg bg-indigo-700 px-3 py-2 text-[10px] font-semibold text-white">{resetPanelOpen?"Close":"Reset Login & Password"}</button></div>
     {resetPanelOpen?<div className="mt-3 space-y-3 rounded-xl border border-indigo-100 bg-white p-3">
      <label className="block text-[10px] font-semibold">Supplier Login ID<select value={resetUsername} onChange={event=>setResetUsername(event.target.value)} className={field+" mt-1"}><option value="">Select active login</option>{supplierLoginAccounts.filter(account=>account.status==="active").map(account=><option key={account.username} value={account.username}>{account.username}{account.must_change_password?" · password change pending":""}</option>)}</select></label>
      <label className="block text-[10px] font-semibold">New Login ID<input type="text" autoComplete="off" minLength={4} maxLength={32} value={newResetUsername} onChange={event=>setNewResetUsername(event.target.value.toUpperCase())} className={field+" mt-1"} placeholder="4–32 characters: A–Z, 0–9, . _ -"/></label>
      <label className="block text-[10px] font-semibold">New temporary password<input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={resetPassword} onChange={event=>setResetPassword(event.target.value)} className={field+" mt-1"} placeholder="Enter 8–72 characters"/></label>
      <label className="block text-[10px] font-semibold">Confirm temporary password<input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={confirmResetPassword} onChange={event=>setConfirmResetPassword(event.target.value)} className={field+" mt-1"} placeholder="Re-enter temporary password"/></label>
      <p className="rounded-lg bg-amber-50 p-2 text-[10px] leading-5 text-amber-900">The supplier will be required to change this password after signing in. Existing sessions will be signed out. Password values are never written to the audit log.</p>
      <button type="button" disabled={resetBusy||!resetUsername||!/^[A-Z0-9._-]{4,32}$/.test(newResetUsername.trim().toUpperCase())||resetPassword.length<8||resetPassword!==confirmResetPassword} onClick={()=>void resetSupplierPassword()} className="rounded-lg bg-indigo-700 px-4 py-2.5 text-[10px] font-semibold text-white disabled:opacity-50">{resetBusy?"Resetting password…":"Confirm password reset"}</button>
     </div>:null}
    </div>
    <div className="mt-4 rounded-xl bg-[#f7faf6] p-3"><p className="text-[10px] font-semibold">Document readiness</p><p className="mt-1 text-[10px] leading-5 text-[#87948a]">{current.gstin?"GSTIN is present. Supporting documents can be uploaded and reviewed optionally; verification does not block supplier activity.":"GSTIN is not provided yet. Admin may request details later; this does not block supplier activation or activity."} Supporting documents can be uploaded optionally by the supplier or Admin. Admin can securely open each document and record a verification decision with an optional review note. Document review never blocks supplier activity.</p></div></div>
    
    <div className={card}><h3 className="text-sm font-semibold">Operational alerts</h3>{filteredAlerts.filter(a=>a.supplier_id===current.id).length?<div className="mt-3 space-y-2">{filteredAlerts.filter(a=>a.supplier_id===current.id).map((a,i)=><div key={a.alert_type+i} className="rounded-xl border border-[#edf1ec] p-3"><p className="text-[10px] font-semibold capitalize">{a.alert_type.replaceAll("_"," ")}</p><p className="mt-1 text-[10px] text-[#87948a]">{a.detail}</p></div>)}</div>:<p className="mt-2 text-xs text-[#87948a]">No open supplier alerts.</p>}</div>
   </div>
  </div>:null}
  {current?<CompanyAdminSupplierOperationalDetail organizationId={current.id}/>:null}
 </section>;
}
