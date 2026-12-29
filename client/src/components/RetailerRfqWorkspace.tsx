import React,{useCallback,useEffect,useMemo,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {ArrowRight,CheckCircle2,Plus,RefreshCw,Send} from "lucide-react";

type Org={id:string;name:string};
type Store={id:string;organization_id:string;name:string;locality:string|null;city:string|null};
type Partner={id:string;name:string;partner_type:string;legal_name?:string|null};
type SKU={id:string;sku_code:string;pack_size_label:string|null;products?:{title?:string}|{title?:string}[]};
type RFQ={id:string;request_number:string;buyer_organization_id:string;buyer_store_id:string;title:string;description:string|null;requested_delivery_date:string|null;expires_at:string;status:string;created_at:string;awarded_quote_id:string|null;awarded_purchase_order_id:string|null};
type RFQItem={id:string;rfq_id:string;sku_id:string;product_name_snapshot:string;sku_code_snapshot:string;pack_size_snapshot:string|null;requested_quantity:number;unit:string;target_unit_price_paise:number|null};
type Quote={id:string;rfq_id:string;supplier_organization_id:string;quote_number:string;version:number;status:string;valid_until:string;delivery_lead_days:number;payment_terms:string|null;notes:string|null;subtotal_paise:number;tax_total_paise:number;total_paise:number;submitted_at:string};
type QuoteItem={id:string;quote_id:string;rfq_item_id:string;unit_price_paise:number;minimum_order_quantity:number;gst_rate:number;lead_days:number|null;line_subtotal_paise:number;line_tax_paise:number};
type DraftLine={sku_id:string;quantity:string;unit:string;targetPrice:string};
const money=(p:number)=>"₹"+(Number(p||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
const localInput=(d:Date)=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
const product=(s:SKU)=>{const p=Array.isArray(s.products)?s.products[0]:s.products;return p?.title||s.sku_code;};
const field="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export function RetailerRfqWorkspace({orgs}:{orgs:Org[]}){
 const {user}=useOptionalSupabaseAuth();
 const [stores,setStores]=useState<Store[]>([]);const [selectedStore,setSelectedStore]=useState("");
 const [partners,setPartners]=useState<Partner[]>([]);const [skus,setSkus]=useState<SKU[]>([]);
 const [rfqs,setRfqs]=useState<RFQ[]>([]);const [items,setItems]=useState<RFQItem[]>([]);
 const [quotes,setQuotes]=useState<Quote[]>([]);const [quoteItems,setQuoteItems]=useState<QuoteItem[]>([]);
 const [title,setTitle]=useState("");const [description,setDescription]=useState("");
 const [deliveryDate,setDeliveryDate]=useState("");const [expiresAt,setExpiresAt]=useState(()=>localInput(new Date(Date.now()+7*86400000)));
 const [supplierIds,setSupplierIds]=useState<string[]>([]);const [skuChoice,setSkuChoice]=useState("");
 const [quantity,setQuantity]=useState("1");const [targetPrice,setTargetPrice]=useState("");
 const [draftItems,setDraftItems]=useState<DraftLine[]>([]);
 const [loading,setLoading]=useState(false);const [busy,setBusy]=useState<string|null>(null);
 const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const orgIds=useMemo(()=>orgs.map(o=>o.id),[orgs]);
 const load=useCallback(async()=>{
  if(!user||!orgIds.length){setStores([]);setPartners([]);setSkus([]);setRfqs([]);setItems([]);setQuotes([]);setQuoteItems([]);return;}
  setLoading(true);setError("");
  try{
   const db=getSupabaseClient();
   const sr=await db.from("stores").select("id,organization_id,name,locality,city").in("organization_id",orgIds).eq("status","active").order("name");
   if(sr.error)throw sr.error;const storeRows=(sr.data??[]) as Store[];setStores(storeRows);
   const activeStore=storeRows.find(x=>x.id===selectedStore)??storeRows[0];if(!activeStore){setPartners([]);setSkus([]);setRfqs([]);setItems([]);setQuotes([]);setQuoteItems([]);return;}
   if(activeStore.id!==selectedStore)setSelectedStore(activeStore.id);
   const [pr,ar,rr]=await Promise.all([
    db.rpc("list_lokli_retailer_procurement_partners_v1",{p_store_id:activeStore.id}),
    db.from("retailer_assortments").select("sku_id,product_skus(id,sku_code,pack_size_label,products(title))").eq("retailer_organization_id",activeStore.organization_id).eq("status","active").limit(1000),
    db.from("supplier_rfq_requests").select("id,request_number,buyer_organization_id,buyer_store_id,title,description,requested_delivery_date,expires_at,status,created_at,awarded_quote_id,awarded_purchase_order_id").in("buyer_organization_id",orgIds).order("created_at",{ascending:false}).limit(100)
   ]);
   if(pr.error||ar.error||rr.error)throw pr.error||ar.error||rr.error;
   setPartners((pr.data??[]) as Partner[]);
   setSkus(((ar.data??[]) as any[]).map(x=>Array.isArray(x.product_skus)?x.product_skus[0]:x.product_skus).filter(Boolean) as SKU[]);
   const rfqRows=(rr.data??[]) as RFQ[];setRfqs(rfqRows);
   const ids=rfqRows.map(x=>x.id);
   if(!ids.length){setItems([]);setQuotes([]);setQuoteItems([]);return;}
   const [ir,qr]=await Promise.all([
    db.from("supplier_rfq_items").select("id,rfq_id,sku_id,product_name_snapshot,sku_code_snapshot,pack_size_snapshot,requested_quantity,unit,target_unit_price_paise").in("rfq_id",ids).order("created_at"),
    db.from("supplier_rfq_quotes").select("id,rfq_id,supplier_organization_id,quote_number,version,status,valid_until,delivery_lead_days,payment_terms,notes,subtotal_paise,tax_total_paise,total_paise,submitted_at").in("rfq_id",ids).order("total_paise",{ascending:true})
   ]);
   if(ir.error||qr.error)throw ir.error||qr.error;
   const itemRows=(ir.data??[]) as RFQItem[],quoteRows=(qr.data??[]) as Quote[];setItems(itemRows);setQuotes(quoteRows);
   const qids=quoteRows.map(x=>x.id);
   if(qids.length){const qir=await db.from("supplier_rfq_quote_items").select("id,quote_id,rfq_item_id,unit_price_paise,minimum_order_quantity,gst_rate,lead_days,line_subtotal_paise,line_tax_paise").in("quote_id",qids);if(qir.error)throw qir.error;setQuoteItems((qir.data??[]) as QuoteItem[]);}else setQuoteItems([]);
  }catch(e){setError(e instanceof Error?e.message:"Retailer RFQ workspace could not load.");}
  finally{setLoading(false);}
 },[user,orgIds,selectedStore]);
 useEffect(()=>{void load();},[load]);
 const addLine=()=>{if(!skuChoice||draftItems.some(x=>x.sku_id===skuChoice))return;setDraftItems(v=>[...v,{sku_id:skuChoice,quantity:quantity||"1",unit:"unit",targetPrice}]);setQuantity("1");setTargetPrice("");};
 const create=async()=>{
  if(!selectedStore||title.trim().length<3||supplierIds.length===0||draftItems.length===0){setError("Add a title, at least one supplier and one SKU line.");return;}
  const payload=draftItems.map(x=>({sku_id:x.sku_id,quantity:Number(x.quantity),unit:x.unit,target_unit_price_paise:x.targetPrice===""?null:Math.round(Number(x.targetPrice)*100)}));
  if(payload.some(x=>!Number.isFinite(x.quantity)||x.quantity<=0||(x.target_unit_price_paise!==null&&(!Number.isFinite(x.target_unit_price_paise)||x.target_unit_price_paise<0)))){setError("Enter valid quantities and optional target prices.");return;}
  const expiry=new Date(expiresAt);if(Number.isNaN(expiry.getTime())||expiry<=new Date()){setError("RFQ expiry must be in the future.");return;}
  setBusy("create");setError("");setNotice("");
  try{
   const {data,error:e}=await getSupabaseClient().rpc("create_lokli_supplier_rfq",{p_store_id:selectedStore,p_title:title.trim(),p_description:description.trim()||null,p_requested_delivery_date:deliveryDate||null,p_expires_at:expiry.toISOString(),p_supplier_organization_ids:supplierIds,p_items:payload});
   if(e)throw e;
   setNotice("RFQ created and sent to selected suppliers. Reference: "+String(data).slice(0,8).toUpperCase());
   setTitle("");setDescription("");setDeliveryDate("");setSupplierIds([]);setDraftItems([]);await load();
  }catch(e){setError(e instanceof Error?e.message:"RFQ could not be created.");}
  finally{setBusy(null);}
 };
 const accept=async(quote:Quote,rfq:RFQ)=>{
  setBusy(quote.id);setError("");setNotice("");
  try{const {data,error:e}=await getSupabaseClient().rpc("accept_lokli_supplier_rfq_quote",{p_quote_id:quote.id,p_store_id:rfq.buyer_store_id,p_note:"Accepted quotation "+quote.quote_number});if(e)throw e;setNotice("Quotation accepted. Purchase order "+String(data?.purchase_order_number??"created")+" is now in the normal PO workflow.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Quotation could not be accepted.");}
  finally{setBusy(null);}
 };
 const supplierName=(id:string)=>partners.find(x=>x.id===id)?.name??"Supplier";
 const currentStore=stores.find(x=>x.id===selectedStore);
 return <section id="retailer-rfq" className="mt-6 space-y-4">
  <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-blue-700">Retailer procurement</p><h2 className="mt-1 text-xl font-bold text-slate-900">Request for Quotation</h2><p className="mt-1 text-xs text-slate-500">Invite your suppliers, compare submitted quotations and convert the selected quote into a purchase order.</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"><RefreshCw className={`h-3.5 w-3.5 ${loading?"animate-spin":""}`}/>Refresh</button></div>
  {error?<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</p>:null}{notice?<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="mr-1 inline h-4 w-4"/>{notice}</p>:null}
  {!currentStore?<div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-500">An active retailer store is required to create an RFQ.</div>:<div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold text-slate-900">Create a new RFQ</h3><p className="mt-1 text-[10px] text-slate-500">{currentStore.name}{currentStore.locality?", "+currentStore.locality:""}{currentStore.city?", "+currentStore.city:""}</p></div><div className="flex items-center gap-2"><label className="text-[10px] font-semibold text-slate-600">Store<select value={selectedStore} onChange={e=>setSelectedStore(e.target.value)} className="mt-1 max-w-[180px] rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs">{stores.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><span className="rounded-full bg-blue-50 px-3 py-1.5 text-[10px] font-bold text-blue-700">Step 1 · Invite suppliers</span></div></div>
   <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-[10px] font-semibold text-slate-600 sm:col-span-2">RFQ title<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={160} placeholder="e.g. Monthly grocery replenishment" className={field}/></label><label className="text-[10px] font-semibold text-slate-600 sm:col-span-2">Description / delivery instructions<textarea value={description} onChange={e=>setDescription(e.target.value)} rows={2} maxLength={2000} className={field}/></label><label className="text-[10px] font-semibold text-slate-600">Requested delivery date<input type="date" min={today()} value={deliveryDate} onChange={e=>setDeliveryDate(e.target.value)} className={field}/></label><label className="text-[10px] font-semibold text-slate-600">RFQ closes at<input type="datetime-local" value={expiresAt} onChange={e=>setExpiresAt(e.target.value)} className={field}/></label></div>
   <div className="mt-4"><p className="text-xs font-bold text-slate-800">Select suppliers</p>{partners.length===0?<p className="mt-2 rounded-xl bg-amber-50 p-3 text-[10px] text-amber-800">No active procurement partners found. Add a supplier under Retailer → Suppliers first.</p>:<div className="mt-2 grid gap-2 sm:grid-cols-2">{partners.map(p=><label key={p.id} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-xs ${supplierIds.includes(p.id)?"border-blue-300 bg-blue-50":"border-slate-200 bg-slate-50"}`}><input type="checkbox" checked={supplierIds.includes(p.id)} onChange={e=>setSupplierIds(v=>e.target.checked?[...v,p.id]:v.filter(x=>x!==p.id))}/><span className="min-w-0 flex-1"><strong className="block truncate text-slate-800">{p.name}</strong><span className="text-[10px] text-slate-500">{p.partner_type}</span></span></label>)}</div>}</div>
   <div className="mt-4"><p className="text-xs font-bold text-slate-800">Requested SKUs</p><div className="mt-2 grid gap-2 sm:grid-cols-[1fr_110px_130px_auto]"><select value={skuChoice} onChange={e=>setSkuChoice(e.target.value)} className={field}><option value="">Select assortment SKU</option>{skus.map(s=><option key={s.id} value={s.id}>{product(s)} · {s.pack_size_label??s.sku_code}</option>)}</select><input type="number" min="0.001" step="0.001" value={quantity} onChange={e=>setQuantity(e.target.value)} aria-label="Requested quantity" className={field}/><input type="number" min="0" step="0.01" value={targetPrice} onChange={e=>setTargetPrice(e.target.value)} placeholder="Target ₹ (optional)" aria-label="Target price" className={field}/><button type="button" onClick={addLine} disabled={!skuChoice} className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><Plus className="h-3.5 w-3.5"/>Add SKU</button></div>
    {draftItems.length?<div className="mt-3 space-y-2">{draftItems.map(line=>{const s=skus.find(x=>x.id===line.sku_id)!;return <div key={line.sku_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"><div><p className="text-xs font-bold text-slate-800">{product(s)}</p><p className="text-[10px] text-slate-500">{s.sku_code} · Qty {line.quantity}{line.targetPrice?" · Target "+line.targetPrice:""}</p></div><button type="button" onClick={()=>setDraftItems(v=>v.filter(x=>x.sku_id!==line.sku_id))} className="text-[10px] font-semibold text-rose-700">Remove</button></div>;})}</div>:<p className="mt-2 text-[10px] text-slate-500">Choose SKUs from your active retailer assortment. Add one or more lines.</p>}</div>
   <button type="button" disabled={busy==="create"||!supplierIds.length||!draftItems.length} onClick={()=>void create()} className="mt-4 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-700 to-indigo-700 px-5 py-3 text-xs font-bold text-white disabled:opacity-50"><Send className="h-3.5 w-3.5"/>{busy==="create"?"Sending RFQ…":"Create & send RFQ"}</button>
  </div>}
  <div><div className="mb-3 flex items-center justify-between"><div><h3 className="font-bold text-slate-900">RFQ responses & quote comparison</h3><p className="mt-1 text-[10px] text-slate-500">Quotes are compared using supplier-submitted totals, lead time and validity.</p></div><span className="rounded-full bg-violet-50 px-3 py-1.5 text-[10px] font-bold text-violet-700">{rfqs.length} RFQs</span></div>
   {rfqs.length===0?<div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-500">No RFQs created yet.</div>:<div className="space-y-4">{rfqs.map(rfq=>{const rfqItems=items.filter(x=>x.rfq_id===rfq.id);const quoteRows=quotes.filter(q=>q.rfq_id===rfq.id&&q.status!=="superseded"&&q.status!=="withdrawn");return <article key={rfq.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3 bg-gradient-to-r from-slate-50 to-violet-50 p-4"><div><p className="text-[10px] font-bold uppercase text-violet-700">{rfq.request_number}</p><h4 className="mt-1 text-sm font-bold text-slate-900">{rfq.title}</h4><p className="mt-1 text-[10px] text-slate-500">Expires {new Date(rfq.expires_at).toLocaleString("en-IN")} · {rfq.requested_delivery_date?"Delivery "+rfq.requested_delivery_date:"Delivery date flexible"}</p></div><span className="rounded-full bg-white px-3 py-1.5 text-[10px] font-bold capitalize text-violet-800">{rfq.status}</span></div><div className="space-y-3 p-4"><div className="flex flex-wrap gap-2">{rfqItems.map(i=><span key={i.id} className="rounded-full bg-slate-100 px-3 py-1.5 text-[10px] text-slate-700">{i.product_name_snapshot} · {i.requested_quantity}</span>)}</div>{quoteRows.length===0?<p className="rounded-xl bg-slate-50 p-3 text-[10px] text-slate-500">Waiting for supplier quotations.</p>:<div className="grid gap-3 lg:grid-cols-2">{quoteRows.map(q=>{const supplier=partners.find(p=>p.id===q.supplier_organization_id);const qlines=quoteItems.filter(x=>x.quote_id===q.id);const canAccept=rfq.status==="open"&&q.status==="submitted"&&q.valid_until>=today();return <div key={q.id} className={`rounded-xl border p-3 ${q.status==="accepted"?"border-emerald-200 bg-emerald-50": "border-slate-200 bg-white"}`}><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-bold text-slate-900">{supplier?.name??"Supplier"}</p><p className="mt-1 text-[10px] text-slate-500">{q.quote_number} · v{q.version}</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold capitalize">{q.status}</span></div><p className="mt-3 text-xl font-bold text-slate-900">{money(q.total_paise)}</p><p className="mt-1 text-[10px] text-slate-500">Subtotal {money(q.subtotal_paise)} · Tax {money(q.tax_total_paise)}</p><p className="mt-1 text-[10px] text-slate-500">Delivery {q.delivery_lead_days} days · Valid until {q.valid_until} · {q.payment_terms||"Payment terms not specified"}</p><div className="mt-3 space-y-1">{qlines.map(line=>{const item=rfqItems.find(x=>x.id===line.rfq_item_id);return <p key={line.id} className="text-[10px] text-slate-600">{item?.product_name_snapshot??"SKU"}: {money(line.unit_price_paise)} · MOQ {line.minimum_order_quantity} · GST {line.gst_rate}%</p>;})}</div>{canAccept?<button type="button" disabled={busy===q.id} onClick={()=>void accept(q,rfq)} className="mt-3 inline-flex items-center gap-2 rounded-full bg-emerald-700 px-4 py-2.5 text-[10px] font-bold text-white disabled:opacity-50">{busy===q.id?"Converting…":"Accept quote & create PO"}<ArrowRight className="h-3.5 w-3.5"/></button>:null}</div>;})}</div>}</div></article>;})}</div>}
  </div>
 </section>;
}
