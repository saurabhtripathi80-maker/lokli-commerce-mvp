import React, { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import CompanyAdminSupplierAccounts from "@/components/CompanyAdminSupplierAccounts";
import CompanyAdminSupplierManagement from "@/components/CompanyAdminSupplierManagement";
import CompanyAdminManufacturerProcurement from "@/components/CompanyAdminManufacturerProcurement";
import CompanyAdminManufacturerWorkspace from "@/components/CompanyAdminManufacturerWorkspace";
import CompanyAdminPromotions from "@/components/CompanyAdminPromotions";
import CompanyAdminFeedbackInbox from "@/components/CompanyAdminFeedbackInbox";
import CompanyAdminOperations from "@/components/CompanyAdminOperations";
import CompanyAdminAnalytics, { type DashboardAnalytics } from "@/components/CompanyAdminAnalytics";
import { getSupabaseClient } from "@/lib/supabase";

export type AdminWorkspaceSnapshot = {
  products: Array<{id:string;title:string;brand_name:string|null;status:string;category_name:string|null;sku_count:number;created_at:string}>;
  stores: Array<{id:string;name:string;organization_name:string|null;city:string|null;locality:string|null;postal_code:string|null;status:string}>;
  suppliers: Array<{id:string;name:string;legal_name:string|null;status:string;retailer_relationship_count:number;active_login_count:number}>;
  manufacturers: Array<{id:string;name:string;legal_name:string|null;status:string;gstin:string|null}>;
  promotions: Array<{id:string;title:string;status:string;starts_at:string|null;ends_at:string|null;campaign_type:string;owner_name:string|null}>;
  counts: {products:number;stores:number;suppliers:number;manufacturers:number;promotions:number;open_disputes:number};
  alerts: Array<{id:string;reference:string;title:string;status:string;alert_type:string;created_at:string}>;
};
type KpiActual = { metric_key:string; display_name:string; period:string; target_value:number; target_unit:string; actual_value:number|null; actual_unit:string|null; source_status:string };



type ManufacturerProduct = {id:string;title:string;sku_id:string;sku_code:string;pack_size_label:string|null;mrp_paise:number;wholesale_price_paise:number;minimum_order_quantity:number;status:string};
type ManufacturerRow = {id:string;name:string;status:string;legal_name:string|null;gstin:string|null;brand_name:string;contact_name:string|null;contact_email:string|null;contact_phone:string|null;city:string|null;state:string|null;onboarding_status:string;delivery_frequency:string;delivery_days:string[];etd_window:string|null;payment_mode:string;credit_days:number;credit_limit_paise:number;sampling_available:boolean;quality_certified:boolean;quality_certificate_name:string|null;quality_certificate_reference:string|null;quality_certificate_valid_until:string|null;is_emerging_brand:boolean;is_lokli_promoted:boolean;product_count:number;pending_sample_requests:number;products:ManufacturerProduct[];offers:Array<{id:string;title:string;status:string;discount_type:string;discount_value:number;starts_at:string;ends_at:string}>};
type ManufacturerCategory = {id:string;name:string};
const manufacturerField = "mt-1 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#65866c]";
function ManufacturerManagementView({snapshot}:{snapshot:AdminWorkspaceSnapshot|null}) {
 const [rows,setRows]=useState<ManufacturerRow[]>([]);
 const [categories,setCategories]=useState<ManufacturerCategory[]>([]);
 const [selected,setSelected]=useState("");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [manufacturerActionReason,setManufacturerActionReason]=useState("");
 const [brand,setBrand]=useState({brandName:"",legalName:"",gstin:"",contactName:"",email:"",phone:"",address:"",city:"",state:"Uttar Pradesh",postalCode:"",frequency:"weekly",days:"Monday, Thursday",etd:"",payment:"cash",creditDays:"0",creditLimit:"0",sampling:true,certified:false,certName:"",certReference:"",certValidUntil:"",emerging:true,promoted:true,notes:""});
 const [product,setProduct]=useState({title:"",brandName:"",categoryId:"",description:"",sku:"",barcode:"",pack:"",unit:"piece",packQuantity:"1",mrp:"",wholesale:"",gst:"0",hsn:"",moq:"1"});
 const [offer,setOffer]=useState({title:"",description:"",discountType:"percentage",discountValue:"5",minimumOrder:"0",startsAt:"",endsAt:"",publish:true});
 const money=(v:string)=>Math.round(Number(v||0)*100);
 async function refresh() {
  setLoading(true);setError("");
  try {
   const results=await Promise.all([
    getSupabaseClient().rpc("list_lokli_company_admin_manufacturers",{p_limit:100}),
    getSupabaseClient().from("product_categories").select("id,name").eq("is_active",true).order("name")
   ]);
   if(results[0].error)throw results[0].error;
   const data=(results[0].data??[]) as ManufacturerRow[];
   setRows(data);
   if(!selected&&data[0])setSelected(data[0].id);
   if(results[1].error)throw results[1].error;
   setCategories((results[1].data??[]) as ManufacturerCategory[]);
  } catch(cause) {
   setError(cause instanceof Error?cause.message:"Unable to load manufacturer records.");
  } finally {setLoading(false);}
 }
 useEffect(()=>{void refresh();},[]);
 const current=rows.find(x=>x.id===selected);
 async function changeManufacturerStatus() {
  if(!current)return;
  const nextStatus=current.onboarding_status==="suspended"?"approved":"suspended";
  if(manufacturerActionReason.trim().length<5){setError("Enter a reason of at least 5 characters.");return;}
  setBusy(true);setError("");setNotice("");
  try {
   const {error:rpcError}=await getSupabaseClient().rpc("admin_set_lokli_manufacturer_status",{
    p_manufacturer_organization_id:current.id,p_status:nextStatus,p_reason:manufacturerActionReason.trim()
   });
   if(rpcError)throw rpcError;
   setNotice(nextStatus==="suspended"?"Manufacturer suspended. Retailer brand discovery is disabled; existing records are preserved.":"Manufacturer reactivated and restored to retailer brand discovery.");
   setManufacturerActionReason("");
   await refresh();
  } catch(cause) {
   setError(cause instanceof Error?cause.message:"Manufacturer status update failed. Please retry.");
  } finally {setBusy(false);}
 }
 async function createManufacturer(event:React.FormEvent) {
  event.preventDefault();setError("");setNotice("");
  if(brand.certified&&!brand.certReference.trim()){setError("Add a certificate reference if you mark this manufacturer as quality certified.");return;}
  setBusy(true);
  try {
   const result=await getSupabaseClient().rpc("admin_create_lokli_manufacturer",{
    p_brand_name:brand.brandName,p_legal_name:brand.legalName||null,p_gstin:brand.gstin||null,p_contact_name:brand.contactName||null,p_contact_email:brand.email||null,p_contact_phone:brand.phone||null,
    p_address_line:brand.address||null,p_city:brand.city||null,p_state:brand.state||null,p_postal_code:brand.postalCode||null,p_delivery_frequency:brand.frequency,
    p_delivery_days:brand.days.split(",").map(x=>x.trim()).filter(Boolean),p_etd_window:brand.etd||null,p_payment_mode:brand.payment,p_credit_days:Number(brand.creditDays||0),p_credit_limit_paise:money(brand.creditLimit),
    p_sampling_available:brand.sampling,p_quality_certified:brand.certified,p_quality_certificate_name:brand.certName||null,p_quality_certificate_reference:brand.certReference||null,p_quality_certificate_valid_until:brand.certValidUntil||null,
    p_is_emerging_brand:brand.emerging,p_is_lokli_promoted:brand.promoted,p_notes:brand.notes||null
   });
   if(result.error)throw result.error;
   setSelected(result.data as string);
   setNotice("Manufacturer onboarded. Brand is now visible in Retailer Suppliers → Newly Added Brands.");
   await refresh();
  } catch(cause) {
   setError(cause instanceof Error?cause.message:"Unable to create manufacturer.");
  } finally {setBusy(false);}
 }
 async function createProduct(event:React.FormEvent) {
  event.preventDefault();
  if(!selected)return;
  setError("");setNotice("");
  if(!product.title.trim()){setError("Enter a product name.");return;}
  const packQuantity=Number(product.packQuantity), mrp=Number(product.mrp||0), wholesale=Number(product.wholesale), gst=Number(product.gst), moq=Number(product.moq);
  if(!Number.isFinite(packQuantity)||packQuantity<=0||!Number.isFinite(mrp)||mrp<0||!Number.isFinite(wholesale)||wholesale<0||!Number.isFinite(gst)||gst<0||gst>100||!Number.isFinite(moq)||moq<=0){setError("Check pack quantity, MRP, wholesale price, GST and minimum order quantity.");return;}
  setBusy(true);
  try {
   const {error:rpcError}=await getSupabaseClient().rpc("admin_create_lokli_manufacturer_product",{
    p_manufacturer_organization_id:selected,p_title:product.title.trim(),p_brand_name:product.brandName.trim()||current?.brand_name||"",p_category_id:product.categoryId||null,
    p_description:product.description||null,p_sku_code:product.sku.trim()||null,p_barcode:product.barcode.trim()||null,p_pack_size_label:product.pack.trim()||null,
    p_quantity_unit:product.unit,p_pack_quantity:packQuantity,p_mrp_paise:money(product.mrp),p_wholesale_price_paise:money(product.wholesale),
    p_gst_rate:gst,p_hsn_code:product.hsn.trim()||null,p_minimum_order_quantity:moq
   });
   if(rpcError)throw rpcError;
   setNotice("Product published to retailer discovery.");
   setProduct({title:"",brandName:"",categoryId:"",description:"",sku:"",barcode:"",pack:"",unit:"piece",packQuantity:"1",mrp:"",wholesale:"",gst:"0",hsn:"",moq:"1"});
   await refresh();
  } catch(cause) {
   setError(cause instanceof Error?cause.message:"Manufacturer product could not be created. Please retry.");
  } finally {setBusy(false);}
 }
 async function createOffer(event:React.FormEvent) {
  event.preventDefault();if(!selected)return;setBusy(true);setError("");setNotice("");
  try {
   if(!offer.startsAt||!offer.endsAt||Number.isNaN(new Date(offer.startsAt).getTime())||Number.isNaN(new Date(offer.endsAt).getTime())) {
    throw new Error("Enter a valid offer start and end date.");
   }
   if(new Date(offer.endsAt)<=new Date(offer.startsAt)) throw new Error("Offer end must be after its start.");
   const result=await getSupabaseClient().rpc("admin_create_lokli_manufacturer_offer",{
    p_manufacturer_organization_id:selected,p_title:offer.title,p_description:offer.description||null,p_discount_type:offer.discountType,
    p_discount_value:Number(offer.discountValue),p_minimum_order_value_paise:money(offer.minimumOrder),
    p_starts_at:new Date(offer.startsAt).toISOString(),p_ends_at:new Date(offer.endsAt).toISOString(),p_publish:offer.publish
   });
   if(result.error)throw result.error;
   setNotice("Retailer offer saved.");
   setOffer({title:"",description:"",discountType:"percentage",discountValue:"5",minimumOrder:"0",startsAt:"",endsAt:"",publish:true});
   await refresh();
  } catch(cause) {
   setError(cause instanceof Error?cause.message:"Unable to save manufacturer offer.");
  } finally {setBusy(false);}
 }
 return <div className="mt-7 space-y-5">
  <section className="overflow-hidden rounded-3xl border border-blue-200 bg-gradient-to-br from-[#153b68] via-[#245c8b] to-[#287b91] p-5 text-white shadow-lg shadow-blue-100 sm:p-6">
   <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-blue-100">MANUFACTURER SEGMENT DASHBOARD</p><h2 className="mt-2 text-xl font-semibold">Manufacturer ecosystem overview</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-blue-100">Live manufacturer directory, retailer discovery readiness, product coverage, offers and sampling pipeline. Admin onboarding and manufacturer login issuance remain available below.</p></div><button type="button" onClick={()=>void refresh()} disabled={loading} className="rounded-xl border border-white/35 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15">{loading?"Refreshing…":"Refresh dashboard"}</button></div>
   <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
    {[
     ["Manufacturers",snapshot?.counts.manufacturers??rows.length,"All onboarded manufacturer organisations","border-white/20 bg-white/10"],
     ["Retailer-ready",rows.filter(row=>row.onboarding_status==="approved"&&row.status!=="suspended").length,"Approved for retailer discovery","border-emerald-200/40 bg-emerald-300/15"],
     ["Product listings",rows.reduce((sum,row)=>sum+Number(row.product_count??0),0),"Published manufacturer products","border-cyan-200/40 bg-cyan-300/15"],
     ["Pending samples",rows.reduce((sum,row)=>sum+Number(row.pending_sample_requests??0),0),"Retailer sample requests awaiting action","border-amber-200/40 bg-amber-300/15"],
     ["Active offers",rows.reduce((sum,row)=>sum+(row.offers??[]).filter(offer=>offer.status==="active").length,0),"Current manufacturer offers","border-violet-200/40 bg-violet-300/15"],
    ].map(([label,value,hint,tone])=><article key={String(label)} className={"rounded-2xl border p-3 "+tone}><p className="text-[9px] font-bold uppercase tracking-wide text-blue-50">{label}</p><p className="mt-2 text-2xl font-bold">{Number(value).toLocaleString("en-IN")}</p><p className="mt-1 text-[9px] leading-4 text-blue-100">{hint}</p></article>)}
   </div>
   {error?<p role="alert" className="mt-4 rounded-xl border border-red-200/40 bg-red-950/20 p-3 text-xs text-red-100">{error}</p>:null}
  </section>
  <section className="rounded-2xl border border-blue-100 bg-white p-5 sm:p-6">
   <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-blue-700">Admin-led onboarding</p><h2 className="mt-1 text-base font-semibold">Manufacturer onboarding</h2><p className="mt-1 text-xs leading-5 text-[#87948a]">Register business and brand identity, territory, ETD, payment/credit terms, sampling and quality certificates. After registration, issue a separate manufacturer Login ID and temporary password from its login access panel.</p></div><span className="rounded-full bg-blue-50 px-3 py-1.5 text-[10px] font-semibold text-blue-800">Profile + login access</span></div>
   <p className="mt-1 text-xs leading-5 text-[#87948a]">Add manufacturers that sell directly to Lokli retailers. Manufacturer profiles are separate from standard distributors while reusing the same supplier identity for existing procurement compatibility.</p>
   {error?<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
   {notice?<p role="status" className="mt-4 rounded-xl bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p>:null}
   <form onSubmit={createManufacturer} className="mt-5 space-y-5">
    <div><p className="text-xs font-semibold text-[#36513f]">Business & brand</p><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
     <label className="text-xs">Brand / Manufacturer name<input required minLength={2} className={manufacturerField} value={brand.brandName} onChange={e=>setBrand({...brand,brandName:e.target.value})}/></label>
     <label className="text-xs">Legal company name<input className={manufacturerField} value={brand.legalName} onChange={e=>setBrand({...brand,legalName:e.target.value})}/></label>
     <label className="text-xs">GSTIN<input className={manufacturerField} value={brand.gstin} onChange={e=>setBrand({...brand,gstin:e.target.value.toUpperCase()})}/></label>
     <label className="text-xs">Contact person<input className={manufacturerField} value={brand.contactName} onChange={e=>setBrand({...brand,contactName:e.target.value})}/></label>
     <label className="text-xs">Contact email<input type="email" className={manufacturerField} value={brand.email} onChange={e=>setBrand({...brand,email:e.target.value})}/></label>
     <label className="text-xs">Contact phone<input className={manufacturerField} value={brand.phone} onChange={e=>setBrand({...brand,phone:e.target.value})}/></label>
     <label className="text-xs sm:col-span-2">Address<input className={manufacturerField} value={brand.address} onChange={e=>setBrand({...brand,address:e.target.value})}/></label>
     <label className="text-xs">City<input className={manufacturerField} value={brand.city} onChange={e=>setBrand({...brand,city:e.target.value})}/></label>
     <label className="text-xs">State<input className={manufacturerField} value={brand.state} onChange={e=>setBrand({...brand,state:e.target.value})}/></label>
     <label className="text-xs">PIN code<input className={manufacturerField} value={brand.postalCode} onChange={e=>setBrand({...brand,postalCode:e.target.value})}/></label>
    </div></div>
    <div><p className="text-xs font-semibold text-[#36513f]">Delivery & commercial terms</p><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
     <label className="text-xs">Delivery frequency<select className={manufacturerField} value={brand.frequency} onChange={e=>setBrand({...brand,frequency:e.target.value})}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
     <label className="text-xs">Delivery days<input className={manufacturerField} value={brand.days} onChange={e=>setBrand({...brand,days:e.target.value})} placeholder="Monday, Thursday"/></label>
     <label className="text-xs">ETD window<input className={manufacturerField} value={brand.etd} onChange={e=>setBrand({...brand,etd:e.target.value})} placeholder="9 AM – 1 PM"/></label>
     <label className="text-xs">Payment term<select className={manufacturerField} value={brand.payment} onChange={e=>setBrand({...brand,payment:e.target.value})}><option value="cash">Cash / Prepaid</option><option value="credit">Credit</option></select></label>
     {brand.payment==="credit"?<><label className="text-xs">Credit days<input type="number" min="1" max="90" className={manufacturerField} value={brand.creditDays} onChange={e=>setBrand({...brand,creditDays:e.target.value})}/></label><label className="text-xs">Credit limit (₹)<input type="number" min="1" step="0.01" className={manufacturerField} value={brand.creditLimit} onChange={e=>setBrand({...brand,creditLimit:e.target.value})}/></label></>:null}
    </div></div>
    <div><p className="text-xs font-semibold text-[#36513f]">Quality, sampling & promotion</p><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
     <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={brand.sampling} onChange={e=>setBrand({...brand,sampling:e.target.checked})}/> Sampling available</label>
     <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={brand.certified} onChange={e=>setBrand({...brand,certified:e.target.checked})}/> Quality certified</label>
     <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={brand.emerging} onChange={e=>setBrand({...brand,emerging:e.target.checked})}/> Emerging brand</label>
     <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={brand.promoted} onChange={e=>setBrand({...brand,promoted:e.target.checked})}/> Lokli promoted dashboard</label>
     {brand.certified?<><label className="text-xs">Certificate name<input required className={manufacturerField} value={brand.certName} onChange={e=>setBrand({...brand,certName:e.target.value})} placeholder="FSSAI / ISO / AGMARK"/></label><label className="text-xs">Certificate reference<input required className={manufacturerField} value={brand.certReference} onChange={e=>setBrand({...brand,certReference:e.target.value})}/></label><label className="text-xs">Valid until<input type="date" className={manufacturerField} value={brand.certValidUntil} onChange={e=>setBrand({...brand,certValidUntil:e.target.value})}/></label></>:null}
     <label className="text-xs sm:col-span-2 lg:col-span-3">Internal onboarding notes<textarea rows={2} className={manufacturerField} value={brand.notes} onChange={e=>setBrand({...brand,notes:e.target.value})}/></label>
    </div></div>
    <button disabled={busy} className="rounded-xl bg-[#1d4932] px-5 py-3 text-xs font-semibold text-white disabled:opacity-50">{busy?"Saving…":"Add Manufacturer to Lokli"}</button>
   </form>
  </section>
  <section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
   <div className="flex items-center justify-between gap-3"><div><h2 className="text-base font-semibold">Manufacturer directory</h2><p className="mt-1 text-xs text-[#87948a]">Manage product listings and retailer offers for each onboarded brand.</p></div><button type="button" onClick={()=>void refresh()} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-xs">Refresh</button></div>
   {loading?<p className="py-5 text-xs text-[#87948a]">Loading…</p>:rows.length===0?<p className="py-5 text-xs text-[#87948a]">No manufacturers onboarded yet.</p>:<div className="mt-4 grid gap-3 lg:grid-cols-[270px_minmax(0,1fr)]">
    <div className="space-y-2">{rows.map(item=><button type="button" key={item.id} onClick={()=>setSelected(item.id)} className={selected===item.id?"w-full rounded-xl border border-[#8aa98e] bg-[#eef4ed] p-3 text-left":"w-full rounded-xl border border-[#edf1ec] p-3 text-left"}><b className="block text-sm">{item.brand_name}</b><span className="mt-1 block text-[10px] text-[#87948a]">{item.city||"Location pending"} · {item.product_count} products</span><span className="mt-2 block text-[10px]">{item.delivery_frequency} delivery · {item.payment_mode} terms</span></button>)}</div>
    {current?<div className="space-y-4"><article className="rounded-xl bg-[#f7faf6] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-base font-semibold">{current.brand_name}</h3><p className="mt-1 text-xs text-[#87948a]">{current.legal_name||current.name} · {current.city||"City pending"}</p></div><span className="rounded-full bg-[#e6f2e6] px-3 py-1 text-[10px] font-semibold text-[#386b48]">{current.onboarding_status}</span></div><div className="mt-3 grid gap-2 text-xs sm:grid-cols-3"><p>Delivery: <b>{current.delivery_frequency} {current.delivery_days?.join(", ")}</b></p><p>ETD: <b>{current.etd_window||"To be confirmed"}</b></p><p>Payment: <b>{current.payment_mode==="credit"?String(current.credit_days)+" days credit":"Cash / prepaid"}</b></p><p>Credit limit: <b>₹{(current.credit_limit_paise/100).toLocaleString("en-IN")}</b></p><p>Sampling: <b>{current.sampling_available?"Available":"Not offered"}</b></p><p>Quality: <b>{current.quality_certified?(current.quality_certificate_name||"Certified"):"Not certified"}</b></p><p>Pending sample requests: <b>{current.pending_sample_requests}</b></p><p>Emerging brand: <b>{current.is_emerging_brand?"Yes":"No"}</b></p><p>Lokli promoted: <b>{current.is_lokli_promoted?"Yes":"No"}</b></p></div></article>
     <section className="rounded-xl border border-[#e6ebe4] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Manufacturer lifecycle control</h3><p className="mt-1 text-[10px] text-[#87948a]">Organisation status: {current.status} · Retailer discovery: {current.onboarding_status}</p></div><span className={current.onboarding_status==="suspended"?"rounded-full bg-red-50 px-3 py-1 text-[10px] font-semibold text-red-700":"rounded-full bg-[#e6f2e6] px-3 py-1 text-[10px] font-semibold text-[#386b48]"}>{current.onboarding_status==="suspended"?"Suspended":"Active"}</span></div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input aria-label="Reason for manufacturer status change" required minLength={5} maxLength={1000} className={manufacturerField+" sm:flex-1"} placeholder="Reason for this action (required)" value={manufacturerActionReason} onChange={e=>setManufacturerActionReason(e.target.value)}/><button type="button" disabled={busy||manufacturerActionReason.trim().length<5} onClick={()=>void changeManufacturerStatus()} className={current.onboarding_status==="suspended"?"rounded-xl bg-[#1d4932] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50":"rounded-xl bg-red-700 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"}>{busy?"Saving…":current.onboarding_status==="suspended"?"Reactivate manufacturer":"Suspend manufacturer"}</button></div>
      <p className="mt-2 text-[10px] text-[#87948a]">Suspension hides the brand from retailer discovery without deleting catalogue, SKU, offer, purchase or audit history.</p>
     </section>
     <CompanyAdminManufacturerProcurement manufacturerOrganizationId={selected} manufacturerName={current.brand_name}/>
     <CompanyAdminManufacturerWorkspace organizationId={selected} manufacturerName={current.brand_name} products={(current.products??[]).map(p=>({id:p.id,title:p.title,sku_id:p.sku_id,sku_code:p.sku_code,wholesale_price_paise:p.wholesale_price_paise,minimum_order_quantity:p.minimum_order_quantity}))} onChanged={()=>void refresh()}/>
     <div className="rounded-xl border border-[#edf1ec] p-4"><h3 className="text-sm font-semibold">Products</h3>{current.products?.length?current.products.map(item=><div key={item.id} className="flex flex-wrap justify-between gap-2 border-b border-[#f0f3ef] py-2 text-xs"><div><b>{item.title}</b><p className="mt-1 text-[10px] text-[#87948a]">{item.sku_code} · {item.pack_size_label||"Pack not set"} · MOQ {item.minimum_order_quantity}</p></div><b>Wholesale ₹{(item.wholesale_price_paise/100).toFixed(2)} · MRP ₹{(item.mrp_paise/100).toFixed(2)}</b></div>):<p className="mt-2 text-xs text-[#87948a]">No products listed yet.</p>}</div>
     <div className="rounded-xl border border-[#edf1ec] p-4"><h3 className="text-sm font-semibold">Retailer offers</h3>{current.offers?.length?current.offers.map(item=><div key={item.id} className="flex flex-wrap justify-between gap-2 border-b border-[#f0f3ef] py-2 text-xs"><b>{item.title}</b><span className="capitalize">{item.discount_value}{item.discount_type==="percentage"?"%":" fixed"} · {item.status}</span></div>):<p className="mt-2 text-xs text-[#87948a]">No offers created yet.</p>}</div>
    </div>:<p className="p-4 text-xs text-[#87948a]">Select a manufacturer.</p>}
   </div>}
  </section>
  {current?<div className="grid gap-4 xl:grid-cols-2">
   <form onSubmit={createProduct} className="rounded-2xl border border-[#e3eae2] bg-white p-5"><h3 className="text-sm font-semibold">Add manufacturer product</h3><p className="mt-1 text-xs text-[#87948a]">Publish a product SKU to the retailer Newly Added Brands section.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">
    <label className="text-xs sm:col-span-2">Product name<input required className={manufacturerField} value={product.title} onChange={e=>setProduct({...product,title:e.target.value})}/></label>
    <label className="text-xs">Brand<input required className={manufacturerField} value={product.brandName||current.brand_name} onChange={e=>setProduct({...product,brandName:e.target.value})}/></label>
    <label className="text-xs">Category<select className={manufacturerField} value={product.categoryId} onChange={e=>setProduct({...product,categoryId:e.target.value})}><option value="">Choose category</option>{categories.map(cat=><option key={cat.id} value={cat.id}>{cat.name}</option>)}</select></label>
    <label className="text-xs">Pack size<input className={manufacturerField} value={product.pack} onChange={e=>setProduct({...product,pack:e.target.value})}/></label>
    <label className="text-xs">Quantity unit<input className={manufacturerField} value={product.unit} onChange={e=>setProduct({...product,unit:e.target.value})}/></label>
    <label className="text-xs">Pack quantity<input type="number" min="0.001" step="0.001" className={manufacturerField} value={product.packQuantity} onChange={e=>setProduct({...product,packQuantity:e.target.value})}/></label>
    <label className="text-xs">SKU code<input className={manufacturerField} value={product.sku} onChange={e=>setProduct({...product,sku:e.target.value})}/></label>
    <label className="text-xs">Barcode<input className={manufacturerField} value={product.barcode} onChange={e=>setProduct({...product,barcode:e.target.value})}/></label>
    <label className="text-xs">MRP (₹)<input type="number" min="0" step="0.01" required className={manufacturerField} value={product.mrp} onChange={e=>setProduct({...product,mrp:e.target.value})}/></label>
    <label className="text-xs">Wholesale price (₹)<input type="number" min="0" step="0.01" required className={manufacturerField} value={product.wholesale} onChange={e=>setProduct({...product,wholesale:e.target.value})}/></label>
    <label className="text-xs">MOQ<input type="number" min="0.001" step="0.001" className={manufacturerField} value={product.moq} onChange={e=>setProduct({...product,moq:e.target.value})}/></label>
    <label className="text-xs">GST %<input type="number" min="0" max="100" step="0.01" className={manufacturerField} value={product.gst} onChange={e=>setProduct({...product,gst:e.target.value})}/></label>
    <label className="text-xs">HSN<input className={manufacturerField} value={product.hsn} onChange={e=>setProduct({...product,hsn:e.target.value})}/></label>
    <label className="text-xs sm:col-span-2">Description<textarea rows={2} className={manufacturerField} value={product.description} onChange={e=>setProduct({...product,description:e.target.value})}/></label>
   </div><button disabled={busy} className="mt-4 rounded-xl bg-[#1d4932] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy?"Saving…":"Publish product"}</button></form>
   <form onSubmit={createOffer} className="rounded-2xl border border-[#e3eae2] bg-white p-5"><h3 className="text-sm font-semibold">Retailer offers</h3><p className="mt-1 text-xs text-[#87948a]">Set time-bound manufacturer offers for retailers.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">
    <label className="text-xs sm:col-span-2">Offer title<input required className={manufacturerField} value={offer.title} onChange={e=>setOffer({...offer,title:e.target.value})}/></label>
    <label className="text-xs">Discount type<select className={manufacturerField} value={offer.discountType} onChange={e=>setOffer({...offer,discountType:e.target.value})}><option value="percentage">Percentage</option><option value="fixed">Fixed amount (₹)</option></select></label>
    <label className="text-xs">Discount value<input type="number" min="0.01" step="0.01" className={manufacturerField} value={offer.discountValue} onChange={e=>setOffer({...offer,discountValue:e.target.value})}/></label>
    <label className="text-xs">Minimum order (₹)<input type="number" min="0" step="0.01" className={manufacturerField} value={offer.minimumOrder} onChange={e=>setOffer({...offer,minimumOrder:e.target.value})}/></label>
    <label className="text-xs">Starts at<input required type="datetime-local" className={manufacturerField} value={offer.startsAt} onChange={e=>setOffer({...offer,startsAt:e.target.value})}/></label>
    <label className="text-xs">Ends at<input required type="datetime-local" className={manufacturerField} value={offer.endsAt} onChange={e=>setOffer({...offer,endsAt:e.target.value})}/></label>
    <label className="flex items-center gap-2 text-xs sm:col-span-2"><input type="checkbox" checked={offer.publish} onChange={e=>setOffer({...offer,publish:e.target.checked})}/> Publish offer immediately</label>
   </div><button disabled={busy} className="mt-4 rounded-xl bg-[#1d4932] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy?"Saving…":"Save retailer offer"}</button></form>
  </div>:null}
  {current?<CompanyAdminSupplierAccounts organizationId={selected} organizationType="manufacturer" initialBusinessName={current.brand_name}/>:null}
 </div>;
}


type AdminNotification = { id:string; notification_key:string; reference:string; title:string; status:string; alert_type:"dispute"|"supplier_onboarding"|"manufacturer_onboarding"|"supplier_dispatch"|"store_onboarding"; created_at:string; is_read:boolean; is_enabled:boolean };
function CompanyAdminNotifications() {
 const [items,setItems]=useState<AdminNotification[]>([]);
 const [preferences,setPreferences]=useState({dispute:true,supplier_onboarding:true,manufacturer_onboarding:true,supplier_dispatch:true,store_onboarding:true});
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const refresh=async()=>{
  setLoading(true);setError("");
  try {
   const {data,error:rpcError}=await getSupabaseClient().rpc("list_lokli_company_admin_notifications");
   if(rpcError)throw rpcError;
   setItems((data?.items??[]) as AdminNotification[]);
   setPreferences({dispute:data?.preferences?.dispute??true,supplier_onboarding:data?.preferences?.supplier_onboarding??true,manufacturer_onboarding:data?.preferences?.manufacturer_onboarding??true,supplier_dispatch:data?.preferences?.supplier_dispatch??true,store_onboarding:data?.preferences?.store_onboarding??true});
  } catch(cause) {
   setError(cause instanceof Error?cause.message:"Admin notifications could not be loaded. Please retry.");
  } finally {
   setLoading(false);
  }
 };
 useEffect(()=>{void refresh();},[]);
 async function markRead(item:AdminNotification,isRead:boolean){
  setBusy(item.notification_key);setError("");setNotice("");
  try {
   const {error:rpcError}=await getSupabaseClient().rpc("set_lokli_company_admin_notification_read",{p_notification_key:item.notification_key,p_is_read:isRead});
   if(rpcError)throw rpcError;
   setItems(prev=>prev.map(row=>row.notification_key===item.notification_key?{...row,is_read:isRead}:row));
   setNotice(isRead?"Notification marked as read.":"Notification marked unread.");
  } catch(cause) {
   setError(cause instanceof Error?cause.message:"Notification read state could not be updated.");
  } finally {setBusy("");}
 }
 async function setPreference(type:"dispute"|"supplier_onboarding"|"manufacturer_onboarding"|"supplier_dispatch"|"store_onboarding",enabled:boolean){
  setBusy("pref:"+type);setError("");setNotice("");
  try {
   const {error:rpcError}=await getSupabaseClient().rpc("set_lokli_company_admin_notification_preference",{p_alert_type:type,p_is_enabled:enabled});
   if(rpcError)throw rpcError;
   setPreferences(prev=>({...prev,[type]:enabled}));
   setNotice("Notification preference saved.");
  } catch(cause) {
   setError(cause instanceof Error?cause.message:"Notification preference could not be saved.");
  } finally {setBusy("");}
 }
 const visible=items.filter(item=>preferences[item.alert_type]);
 const unread=visible.filter(item=>!item.is_read).length;
 return <section className="mt-7 space-y-5">
  <div className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
   <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-semibold">Notifications & alerts</h2><p className="mt-1 text-xs text-[#87948a]">Live alerts from disputes, retailer store onboarding, supplier and manufacturer onboarding, and overdue supplier dispatches. Preferences and read state are saved per Admin account.</p></div><div className="flex items-center gap-2"><span className="rounded-full bg-[#fff5e7] px-3 py-1 text-[10px] font-semibold text-[#936a2e]">{unread} unread</span><button type="button" onClick={()=>void refresh()} disabled={loading} className="rounded-full border border-[#dce3d8] px-3 py-2 text-xs font-semibold disabled:opacity-50">{loading?"Refreshing…":"Refresh"}</button></div></div>
   {error?<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
   {notice?<p role="status" className="mt-4 rounded-xl bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p>:null}
   {loading?<p className="py-6 text-xs text-[#89958b]">Loading notifications…</p>:<div className="mt-4 space-y-2">
    {visible.map(item=><article key={item.notification_key} className={"flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 "+(item.is_read?"border-[#edf1ec] bg-white":"border-[#d8e5d7] bg-[#f8fbf7]")}>
     <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-semibold">{item.title}</p>{!item.is_read?<span className="rounded-full bg-[#eaf3e8] px-2 py-0.5 text-[9px] font-bold text-[#315e45]">NEW</span>:null}</div><p className="mt-1 text-[10px] text-[#87948a]">{item.alert_type==="dispute"?"Dispute":item.alert_type==="supplier_onboarding"?"Supplier onboarding":item.alert_type==="manufacturer_onboarding"?"Manufacturer onboarding":item.alert_type==="supplier_dispatch"?"Delayed supplier dispatch":"Store onboarding"} · {item.reference} · {new Date(item.created_at).toLocaleString("en-IN")}</p><p className="mt-1 text-[10px] capitalize text-[#9aa69c]">Status: {item.status.replaceAll("_"," ")}</p></div>
     <button type="button" disabled={busy===item.notification_key} onClick={()=>void markRead(item,!item.is_read)} className="rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-[10px] font-semibold disabled:opacity-50">{busy===item.notification_key?"Saving…":item.is_read?"Mark unread":"Mark read"}</button>
    </article>)}
    {visible.length===0?<p className="rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#788579]">{items.length?"All notification categories are switched off. Enable a category below to see its alerts.":"No active platform alerts."}</p>:null}
   </div>}
  </div>
  <div className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><h2 className="text-sm font-semibold">Notification preferences</h2><p className="mt-1 text-xs text-[#87948a]">Preferences are saved per Admin account and never change the underlying operational records. Alerts are informational; resolve issues in their owning workspace.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">
   {([{key:"dispute",label:"Dispute alerts",description:"New and open dispute cases"},{key:"supplier_onboarding",label:"Supplier onboarding alerts",description:"Suppliers pending review"},{key:"manufacturer_onboarding",label:"Manufacturer onboarding alerts",description:"Manufacturers pending review"},{key:"supplier_dispatch",label:"Delayed supplier dispatch",description:"Purchase orders past expected delivery date without full dispatch"},{key:"store_onboarding",label:"Store onboarding alerts",description:"Retailer stores awaiting onboarding review or with changes requested"}] as const).map(option=><label key={option.key} className="flex items-start gap-3 rounded-xl border border-[#edf1ec] p-4"><input type="checkbox" checked={preferences[option.key]} disabled={busy==="pref:"+option.key} onChange={event=>void setPreference(option.key,event.target.checked)} className="mt-0.5"/><span><span className="block text-xs font-semibold">{option.label}</span><span className="mt-1 block text-[10px] text-[#87948a]">{option.description}</span></span></label>)}
  </div></div>
 </section>;
}


type GrowthAnalytics = {
 period:string;
 customer_retention:{active_buyers:number;repeat_buyers:number;repeat_purchase_rate_pct:number};
 category_sales:Array<{label:string;order_count:number;sales_inr:number}>;
 brand_sales:Array<{label:string;order_count:number;sales_inr:number}>;
 group_buy:{retailer_campaigns:number;active_retailer_campaigns:number;retailer_bookings:number;retailer_converted_bookings:number;retailer_cancelled_bookings:number;retailer_conversion_rate_pct:number;supplier_campaigns:number;active_supplier_campaigns:number;supplier_bookings:number;supplier_progressed_bookings:number;supplier_cancelled_bookings:number};
 supplier_performance:Array<{supplier_organization_id:string|null;supplier_name:string;purchase_order_count:number;purchase_value_inr:number}>;
 geographic_demand:Array<{locality:string;city:string;order_count:number;gmv_inr:number}>;
 delivery:{delivered_orders:number;average_fulfilment_minutes:number|null};
};
function CompanyAdminGrowthAnalytics({period}:{period:string}) {
 const [data,setData]=useState<GrowthAnalytics|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 useEffect(()=>{
  let active=true;
  setLoading(true);setError("");
  void (async()=>{
   try {
    const {data,error}=await getSupabaseClient().rpc("get_lokli_company_admin_growth_analytics",{p_period:period});
    if(!active)return;
    if(error){setError(error.message);setData(null);}else setData(data as GrowthAnalytics);
   } catch(cause) {
    if(!active)return;
    setError(cause instanceof Error?cause.message:"Unable to load growth analytics.");setData(null);
   } finally {
    if(active)setLoading(false);
   }
  })();
  return ()=>{active=false;};
 },[period]);
 const money=(value:number)=>"₹"+Number(value??0).toLocaleString("en-IN",{maximumFractionDigits:2});
 const number=(value:number)=>Number(value??0).toLocaleString("en-IN");
 const card="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6";
 if(loading)return <section className={card}><h3 className="text-sm font-semibold">Growth & commercial insights</h3><p className="mt-3 text-xs text-[#87948a]">Loading additional live metrics…</p></section>;
 if(error)return <section className={card}><h3 className="text-sm font-semibold">Growth & commercial insights</h3><p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-800">Additional analytics could not load: {error}</p><p className="mt-2 text-[10px] text-[#87948a]">Core Analytics remains available. Check the Company Admin grant and growth analytics migration.</p></section>;
 if(!data)return null;
 const groups=data.group_buy;
 const lists=[{title:"Category-wise sales",rows:data.category_sales},{title:"Brand-wise sales",rows:data.brand_sales}];
 return <div className="mt-5 space-y-4">
  <section className={card}>
   <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7e9181]">Growth intelligence</p><h3 className="mt-1 text-base font-semibold">Customer retention & fulfilment</h3></div>
   <div className="mt-4 grid gap-3 sm:grid-cols-3">
    {[["Active buyers",number(data.customer_retention.active_buyers)],["Repeat buyers",number(data.customer_retention.repeat_buyers)],["Repeat purchase rate",Number(data.customer_retention.repeat_purchase_rate_pct??0).toFixed(1)+"%"]].map(([label,value])=><article key={label} className="rounded-xl border border-[#e8eee6] bg-[#fbfdfb] p-4"><p className="text-[10px] font-bold uppercase tracking-wide text-[#839187]">{label}</p><p className="mt-2 text-2xl font-semibold text-[#1d4932]">{value}</p></article>)}
   </div>
   <p className="mt-3 text-[10px] text-[#87948a]">Repeat purchase rate = buyers with at least two non-cancelled store orders in the selected period ÷ all buyers in that period.</p>
   <div className="mt-3 rounded-xl bg-[#f7faf6] p-4"><p className="text-xs font-semibold">Delivery performance</p><p className="mt-1 text-sm text-[#315e45]">{number(data.delivery.delivered_orders)} delivered orders · {data.delivery.average_fulfilment_minutes===null?"No accepted-to-delivered timings":Number(data.delivery.average_fulfilment_minutes).toFixed(1)+" average minutes"}</p></div>
  </section>
  <div className="grid gap-4 2xl:grid-cols-2">
   {lists.map(group=><section key={group.title} className={card}><h3 className="text-sm font-semibold">{group.title}</h3><div className="mt-3 space-y-2">{group.rows.map(row=><div key={row.label} className="flex items-center justify-between gap-3 border-b border-[#f0f3ef] pb-2"><div className="min-w-0"><p className="truncate text-xs font-semibold">{row.label}</p><p className="text-[10px] text-[#87948a]">{number(row.order_count)} orders</p></div><strong className="shrink-0 text-xs text-[#315e45]">{money(row.sales_inr)}</strong></div>)}{group.rows.length===0?<p className="text-xs text-[#87948a]">No sales records in this period.</p>:null}</div></section>)}
  </div>
  <section className={card}>
   <h3 className="text-sm font-semibold">Group-buy funnel</h3><p className="mt-1 text-[10px] text-[#87948a]">Retailer bookings convert when linked to a store order or conversion timestamp. Supplier progression uses recorded booking statuses.</p>
   <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {[["Retailer campaigns",groups.retailer_campaigns],["Retailer bookings",groups.retailer_bookings],["Retailer converted",groups.retailer_converted_bookings],["Retailer conversion",Number(groups.retailer_conversion_rate_pct).toFixed(1)+"%"],["Supplier campaigns",groups.supplier_campaigns],["Supplier bookings",groups.supplier_bookings],["Supplier progressed",groups.supplier_progressed_bookings],["Active campaigns",groups.active_retailer_campaigns+groups.active_supplier_campaigns]].map(([label,value])=><article key={String(label)} className="rounded-xl border border-[#edf1ec] p-3"><p className="text-[9px] uppercase tracking-wide text-[#87948a]">{label}</p><p className="mt-1 text-xl font-semibold text-[#315e45]">{typeof value==="number"?number(value):value}</p></article>)}
   </div>
   {groups.retailer_bookings===0&&groups.supplier_bookings===0?<p className="mt-3 rounded-lg bg-[#f7faf6] p-3 text-[10px] text-[#87948a]">No group-buy bookings recorded in this period. Conversion metrics will populate when genuine bookings are created.</p>:null}
  </section>
  <div className="grid gap-4 2xl:grid-cols-2">
   <section className={card}><h3 className="text-sm font-semibold">Supplier procurement performance</h3><div className="mt-3 space-y-2">{data.supplier_performance.map((row,index)=><div key={row.supplier_organization_id??row.supplier_name} className="flex items-center justify-between gap-3 border-b border-[#f0f3ef] pb-2"><div className="min-w-0"><p className="truncate text-xs font-semibold">{index+1}. {row.supplier_name}</p><p className="text-[10px] text-[#87948a]">{number(row.purchase_order_count)} purchase orders</p></div><strong className="shrink-0 text-xs text-[#315e45]">{money(row.purchase_value_inr)}</strong></div>)}{data.supplier_performance.length===0?<p className="text-xs text-[#87948a]">No supplier purchase orders in this period.</p>:null}</div></section>
   <section className={card}><h3 className="text-sm font-semibold">Geographic demand</h3><p className="mt-1 text-[10px] text-[#87948a]">Customer delivery-address locality and city snapshots from store orders.</p><div className="mt-3 space-y-2">{data.geographic_demand.map((row,index)=><div key={row.city+"-"+row.locality} className="flex items-center justify-between gap-3 border-b border-[#f0f3ef] pb-2"><div className="min-w-0"><p className="truncate text-xs font-semibold">{index+1}. {row.locality}</p><p className="text-[10px] text-[#87948a]">{row.city} · {number(row.order_count)} orders</p></div><strong className="shrink-0 text-xs text-[#315e45]">{money(row.gmv_inr)}</strong></div>)}{data.geographic_demand.length===0?<p className="text-xs text-[#87948a]">No delivery-address demand records in this period.</p>:null}</div></section>
  </div>
 </div>;
}

function CompanyAdminCustomerManagement({dashboardAnalytics}:{dashboardAnalytics:DashboardAnalytics|null}) {
 const [data,setData]=useState<GrowthAnalytics|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [period,setPeriod]=useState("30d");
 const [viewSegment,setViewSegment]=useState<"registered"|"active"|"repeat"|null>(null);
 const [directoryRows,setDirectoryRows]=useState<Array<{customer_id:string;full_name:string|null;phone:string|null;account_status:string;registered_at:string;order_count:number;last_order_at:string|null;total_count:number}>>([]);
 const [directoryTotal,setDirectoryTotal]=useState(0);
 const [directoryPage,setDirectoryPage]=useState(0);
 const [directoryLoading,setDirectoryLoading]=useState(false);
 const [directoryError,setDirectoryError]=useState("");
 useEffect(()=>{
  let active=true;
  setLoading(true);setError("");
  void (async()=>{
   try {
    const {data,error}=await getSupabaseClient().rpc("get_lokli_company_admin_growth_analytics",{p_period:period});
    if(!active)return;
    if(error)throw error;
    setData(data as GrowthAnalytics);
   } catch(cause) {
    if(!active)return;
    setError(cause instanceof Error?cause.message:"Unable to load customer insights.");
   } finally {if(active)setLoading(false);}
  })();
  return ()=>{active=false;};
 },[period]);
 async function loadDirectory(segment:"registered"|"active"|"repeat",page=0) {
  setViewSegment(segment);setDirectoryPage(page);setDirectoryLoading(true);setDirectoryError("");
  try {
   const {data,error}=await getSupabaseClient().rpc("get_lokli_company_admin_customer_directory",{p_period:period,p_segment:segment,p_limit:50,p_offset:page*50});
   if(error)throw error;
   const rows=(data??[]) as Array<{customer_id:string;full_name:string|null;phone:string|null;account_status:string;registered_at:string;order_count:number;last_order_at:string|null;total_count:number}>;
   setDirectoryRows(rows);setDirectoryTotal(Number(rows[0]?.total_count??0));
  } catch(cause) {setDirectoryError(cause instanceof Error?cause.message:"Customer directory could not be loaded.");setDirectoryRows([]);setDirectoryTotal(0);}
  finally {setDirectoryLoading(false);}
 }
 const number=(v:number)=>Number(v??0).toLocaleString("en-IN");
 const money=(v:number)=>"₹"+Number(v??0).toLocaleString("en-IN",{maximumFractionDigits:2});
 const card="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6";
 return <section className="mt-7 space-y-5">
  <div className="rounded-2xl border border-cyan-100 bg-gradient-to-r from-cyan-50 via-white to-blue-50 p-5 sm:p-6">
   <p className="text-[10px] font-bold uppercase tracking-[.15em] text-cyan-700">CUSTOMER SEGMENT DASHBOARD</p>
   <h2 className="mt-1 text-lg font-semibold text-[#173b2b]">Customer Management</h2>
   <p className="mt-1 max-w-2xl text-xs leading-5 text-[#718277]">Track customer acquisition, repeat engagement and where marketplace demand is coming from. Metrics are read from the existing Admin growth analytics source.</p>
   <div className="mt-4 flex flex-wrap gap-2">
    {(["7d","30d","90d","365d"] as const).map(value=><button key={value} type="button" onClick={()=>{setPeriod(value);setViewSegment(null);setDirectoryRows([]);}} className={"rounded-full px-3 py-1.5 text-[10px] font-semibold "+(period===value?"bg-cyan-700 text-white":"border border-cyan-100 bg-white text-cyan-800")}>{value==="365d"?"12 months":value==="7d"?"7 days":value==="30d"?"30 days":"90 days"}</button>)}
   </div>
  </div>
  {error?<p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-800">Customer insights could not be loaded: {error}</p>:null}
  {loading?<div className={card}><p className="text-xs text-[#87948a]">Loading customer insights…</p></div>:data?<>
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {[
     {label:"Total customer accounts on Lokli",value:number(dashboardAnalytics?.summary.customers??0),hint:"Registered customer accounts across Lokli",tone:"bg-blue-50 text-blue-800",segment:"registered" as const,button:"View customers"},
     {label:"Active buyers",value:number(data.customer_retention.active_buyers),hint:"At least one non-cancelled store order in the selected period",tone:"bg-cyan-50 text-cyan-800",segment:"active" as const,button:"View active buyers"},
     {label:"Repeat buyers",value:number(data.customer_retention.repeat_buyers),hint:"Two or more non-cancelled store orders in the selected period",tone:"bg-violet-50 text-violet-800",segment:"repeat" as const,button:"View repeat buyers"},
     {label:"Repeat purchase rate",value:Number(data.customer_retention.repeat_purchase_rate_pct??0).toFixed(1)+"%",hint:"Repeat buyers divided by active buyers",tone:"bg-emerald-50 text-emerald-800",segment:null,button:null}
    ].map(item=><article key={item.label} className="rounded-2xl border border-[#e5ece4] bg-white p-4"><span className={"inline-flex rounded-lg px-2.5 py-1 text-[9px] font-bold "+item.tone}>{item.label}</span><p className="mt-3 text-2xl font-semibold text-[#1d4932]">{item.value}</p><p className="mt-1 text-[10px] text-[#87948a]">{item.hint}</p>{item.segment?<button type="button" onClick={()=>void loadDirectory(item.segment!,0)} className="mt-3 rounded-lg border border-[#dce8dc] px-3 py-2 text-[10px] font-semibold text-[#315e45] hover:bg-[#f5faf5]">{item.button} →</button>:null}</article>)}
   </div>
   {viewSegment?<section className={card}>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">{viewSegment==="registered"?"Customer accounts registered":viewSegment==="active"?"Active buyers":"Repeat buyers"} · {period==="7d"?"Last 7 days":period==="30d"?"Last 30 days":period==="90d"?"Last 90 days":"Last 12 months"}</h3><p className="mt-1 text-[10px] text-[#87948a]">{directoryTotal.toLocaleString("en-IN")} matching customer accounts · 50 per page</p></div><button type="button" onClick={()=>{setViewSegment(null);setDirectoryRows([]);}} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold">Close directory</button></div>
    {directoryError?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-800">{directoryError}</p>:null}
    {directoryLoading?<p className="py-5 text-xs text-[#87948a]">Loading customer records…</p>:<div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-[#f5f8f4] text-[10px] uppercase tracking-wide text-[#718277]"><tr><th className="p-3">Customer</th><th className="p-3">Phone</th><th className="p-3">Account status</th><th className="p-3">Registered</th><th className="p-3">Orders in period</th><th className="p-3">Last order</th></tr></thead><tbody>{directoryRows.map(row=><tr key={row.customer_id} className="border-t border-[#edf1ec]"><td className="p-3"><p className="font-semibold">{row.full_name||"Customer"}</p><p className="mt-1 font-mono text-[9px] text-[#87948a]">{row.customer_id}</p></td><td className="p-3">{row.phone||"Not provided"}</td><td className="p-3 capitalize">{row.account_status.replaceAll("_"," ")}</td><td className="p-3">{new Date(row.registered_at).toLocaleDateString("en-IN")}</td><td className="p-3">{number(row.order_count)}</td><td className="p-3">{row.last_order_at?new Date(row.last_order_at).toLocaleDateString("en-IN"):"No orders"}</td></tr>)}</tbody></table>{!directoryRows.length?<p className="p-4 text-xs text-[#87948a]">No customers match this segment and period.</p>:null}</div>}
    <div className="mt-3 flex items-center justify-between"><span className="text-[10px] text-[#87948a]">Page {directoryPage+1} of {Math.max(1,Math.ceil(directoryTotal/50))}</span><div className="flex gap-2"><button type="button" disabled={directoryPage===0||directoryLoading} onClick={()=>void loadDirectory(viewSegment,directoryPage-1)} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold disabled:opacity-40">Previous</button><button type="button" disabled={(directoryPage+1)*50>=directoryTotal||directoryLoading} onClick={()=>void loadDirectory(viewSegment,directoryPage+1)} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold disabled:opacity-40">Next</button></div></div>
   </section>:null}
   <div className="grid gap-4 xl:grid-cols-2">
    <section className={card}><h3 className="text-sm font-semibold">Geographic customer demand</h3><p className="mt-1 text-[10px] text-[#87948a]">Locality and city demand from recorded store-order delivery addresses.</p><div className="mt-4 space-y-3">{data.geographic_demand.map((row,index)=><div key={row.city+"-"+row.locality} className="flex items-center justify-between gap-3 border-b border-[#f0f3ef] pb-2"><div className="min-w-0"><p className="truncate text-xs font-semibold">{index+1}. {row.locality}</p><p className="text-[10px] text-[#87948a]">{row.city} · {number(row.order_count)} orders</p></div><strong className="shrink-0 text-xs text-[#315e45]">{money(row.gmv_inr)}</strong></div>)}{data.geographic_demand.length===0?<p className="text-xs text-[#87948a]">No geographic demand records for this period.</p>:null}</div></section>
    <section className={card}><h3 className="text-sm font-semibold">Customer activity definition</h3><div className="mt-3 space-y-3 text-xs leading-5 text-[#65766a]"><p><strong className="text-[#315e45]">Active buyer:</strong> a customer with at least one non-cancelled store order in the selected period.</p><p><strong className="text-[#315e45]">Repeat buyer:</strong> a customer with at least two non-cancelled store orders in the selected period.</p><p><strong className="text-[#315e45]">Repeat purchase rate:</strong> repeat buyers divided by active buyers.</p><p className="rounded-xl bg-[#f5faf7] p-3 text-[10px] text-[#718277]">This view is analytics-only today. Customer profile search, account lifecycle actions, consent/preferences and support history should be connected as a separate audited directory workflow before enabling customer-level changes.</p></div></section>
   </div>
  </>:null}
 </section>;
}

export default function CompanyAdminWorkspaceSections({
  tab, snapshot, actuals, dashboardAnalytics, dashboardPeriod, onDashboardPeriodChange, onNavigate,
}: {
  tab: string;
  snapshot: AdminWorkspaceSnapshot | null;
  actuals: KpiActual[];
  dashboardAnalytics: DashboardAnalytics | null;
  dashboardPeriod: string;
  onDashboardPeriodChange: (period: string) => void;
  onNavigate: (tab: string) => void;
}) {
  const card = "rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6";
  const empty = "py-5 text-xs text-[#89958b]";
  if (tab === "Dashboard & Analytics") return <>
   <CompanyAdminAnalytics analytics={dashboardAnalytics} period={dashboardPeriod} onPeriodChange={onDashboardPeriodChange} actuals={actuals} onNavigate={onNavigate}/>
   <CompanyAdminGrowthAnalytics period={dashboardPeriod}/>
  </>;

  if (tab === "Product Management") return <CompanyAdminOperations tab="Product Management"/>;

  if (tab === "Retailers Management") return <CompanyAdminOperations tab="Store Management"/>;

  if (tab === "Customer Management") return <CompanyAdminCustomerManagement dashboardAnalytics={dashboardAnalytics}/>;

  if (tab === "Supplier Management") return <CompanyAdminSupplierManagement/>;

  if (tab === "Manufacturer Management") return <ManufacturerManagementView snapshot={snapshot}/>;

  if (tab === "Promotions") return <CompanyAdminPromotions/>;

  if (tab === "Feedback") return <CompanyAdminFeedbackInbox/>;

  if (tab === "Notifications") return <CompanyAdminNotifications/>;

  return null;
}
