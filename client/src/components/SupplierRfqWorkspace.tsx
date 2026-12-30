import React,{useCallback,useEffect,useMemo,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {CheckCircle2,Clock3,FileText,RefreshCw,Send,ShieldCheck} from "lucide-react";

type Org={id:string;name:string};
type Invite={id:string;rfq_id:string;supplier_organization_id:string;status:string;invited_at:string};
type RFQ={id:string;request_number:string;buyer_organization_id:string;title:string;description:string|null;requested_delivery_date:string|null;expires_at:string;status:string;created_at:string};
type RFQItem={id:string;rfq_id:string;sku_id:string;product_name_snapshot:string;sku_code_snapshot:string;pack_size_snapshot:string|null;requested_quantity:number;unit:string;target_unit_price_paise:number|null;notes:string|null};
type Quote={id:string;rfq_id:string;supplier_organization_id:string;quote_number:string;version:number;status:string;valid_until:string;delivery_lead_days:number;payment_terms:string|null;notes:string|null;subtotal_paise:number;tax_total_paise:number;total_paise:number;submitted_at:string};
type QuoteItem={id:string;quote_id:string;rfq_item_id:string;unit_price_paise:number;minimum_order_quantity:number;gst_rate:number;lead_days:number|null;line_subtotal_paise:number;line_tax_paise:number;notes:string|null};
type LineDraft={price:string;moq:string;gst:string;lead:string;notes:string};
type Draft={validUntil:string;deliveryDays:string;paymentTerms:string;notes:string;lines:Record<string,LineDraft>};
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
const money=(p:number)=>"₹"+(Number(p||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const date=(s:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"}).format(new Date(s));
const input="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const blankDraft=(items:RFQItem[]):Draft=>({validUntil:new Date(Date.now()+7*86400000).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}),deliveryDays:"3",paymentTerms:"",notes:"",lines:Object.fromEntries(items.map(i=>[i.id,{price:"",moq:"1",gst:"0",lead:"",notes:""}]))});

export function SupplierRfqWorkspace({orgs}:{orgs:Org[]}){
 const {user}=useOptionalSupabaseAuth();
 const [selectedOrg,setSelectedOrg]=useState(orgs[0]?.id??"");
 const [invites,setInvites]=useState<Invite[]>([]);
 const [rfqs,setRfqs]=useState<RFQ[]>([]);
 const [items,setItems]=useState<RFQItem[]>([]);
 const [quotes,setQuotes]=useState<Quote[]>([]);
 const [quoteItems,setQuoteItems]=useState<QuoteItem[]>([]);
 const [drafts,setDrafts]=useState<Record<string,Draft>>({});
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState<string|null>(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 useEffect(()=>{if(!selectedOrg&&orgs[0])setSelectedOrg(orgs[0].id);},[orgs,selectedOrg]);
 const orgIds=useMemo(()=>orgs.map(o=>o.id),[orgs]);
 const load=useCallback(async()=>{
  if(!user||!orgIds.length){setInvites([]);setRfqs([]);setItems([]);setQuotes([]);setQuoteItems([]);return;}
  setLoading(true);setError("");
  try{
   const db=getSupabaseClient();
   const ir=await db.from("supplier_rfq_invites").select("id,rfq_id,supplier_organization_id,status,invited_at").in("supplier_organization_id",orgIds).order("invited_at",{ascending:false}).limit(200);
   if(ir.error)throw ir.error;
   const inviteRows=(ir.data??[]) as Invite[];setInvites(inviteRows);
   const ids=Array.from(new Set(inviteRows.map(x=>x.rfq_id)));
   if(!ids.length){setRfqs([]);setItems([]);setQuotes([]);setQuoteItems([]);setDrafts({});return;}
   const [rr,itemsResult,qr]=await Promise.all([
    db.from("supplier_rfq_requests").select("id,request_number,buyer_organization_id,title,description,requested_delivery_date,expires_at,status,created_at").in("id",ids).order("created_at",{ascending:false}),
    db.from("supplier_rfq_items").select("id,rfq_id,sku_id,product_name_snapshot,sku_code_snapshot,pack_size_snapshot,requested_quantity,unit,target_unit_price_paise,notes").in("rfq_id",ids).order("created_at"),
    db.from("supplier_rfq_quotes").select("id,rfq_id,supplier_organization_id,quote_number,version,status,valid_until,delivery_lead_days,payment_terms,notes,subtotal_paise,tax_total_paise,total_paise,submitted_at").in("rfq_id",ids).in("supplier_organization_id",orgIds).order("submitted_at",{ascending:false})
   ]);
   if(rr.error||itemsResult.error||qr.error)throw rr.error||itemsResult.error||qr.error;
   const rfqRows=(rr.data??[]) as RFQ[],itemRows=(itemsResult.data??[]) as RFQItem[],quoteRows=(qr.data??[]) as Quote[];
   setRfqs(rfqRows);setItems(itemRows);setQuotes(quoteRows);
   const qids=quoteRows.map(x=>x.id);
   if(qids.length){const qir=await db.from("supplier_rfq_quote_items").select("id,quote_id,rfq_item_id,unit_price_paise,minimum_order_quantity,gst_rate,lead_days,line_subtotal_paise,line_tax_paise,notes").in("quote_id",qids);if(qir.error)throw qir.error;setQuoteItems((qir.data??[]) as QuoteItem[]);}else setQuoteItems([]);
   setDrafts(current=>{const next={...current};for(const rfq of rfqRows){if(!next[rfq.id])next[rfq.id]=blankDraft(itemRows.filter(x=>x.rfq_id===rfq.id));}return next;});
  }catch(e){setError(e instanceof Error?e.message:"RFQ invitations could not be loaded.");}
  finally{setLoading(false);}
 },[user,orgIds]);
 useEffect(()=>{void load();},[load]);
 const updateDraft=(rfqId:string,patch:Partial<Draft>)=>setDrafts(v=>({...v,[rfqId]:{...(v[rfqId]??blankDraft(items.filter(x=>x.rfq_id===rfqId))),...patch}}));
 const updateLine=(rfqId:string,itemId:string,patch:Partial<LineDraft>)=>setDrafts(v=>{const current=v[rfqId]??blankDraft(items.filter(x=>x.rfq_id===rfqId));return {...v,[rfqId]:{...current,lines:{...current.lines,[itemId]:{...(current.lines[itemId]??{price:"",moq:"1",gst:"0",lead:"",notes:""}),...patch}}}};});
 const submit=async(rfq:RFQ)=>{
  const draft=drafts[rfq.id];const rfqItems=items.filter(x=>x.rfq_id===rfq.id);
  if(!selectedOrg||!draft||!rfqItems.length){setError("Select a supplier organisation and review every RFQ line.");return;}
  const payload=rfqItems.map(item=>{const line=draft.lines[item.id];return {rfq_item_id:item.id,unit_price_paise:Math.round(Number(line?.price||0)*100),minimum_order_quantity:Number(line?.moq||1),gst_rate:Number(line?.gst||0),lead_days:line?.lead===""?null:Number(line.lead),notes:line?.notes||null};});
  if(payload.some(x=>!Number.isFinite(x.unit_price_paise)||x.unit_price_paise<=0||!Number.isFinite(x.minimum_order_quantity)||x.minimum_order_quantity<=0||!Number.isFinite(x.gst_rate)||x.gst_rate<0||x.gst_rate>28)){setError("Enter a valid price, MOQ and GST rate for every item.");return;}
  if(!draft.validUntil||draft.validUntil<today()){setError("Quote validity must be today or a future date.");return;}
  setBusy(rfq.id);setError("");setNotice("");
  try{
   const {data,error:e}=await getSupabaseClient().rpc("submit_lokli_supplier_rfq_quote",{p_rfq_id:rfq.id,p_supplier_organization_id:selectedOrg,p_valid_until:draft.validUntil,p_delivery_lead_days:Number(draft.deliveryDays||0),p_payment_terms:draft.paymentTerms||null,p_notes:draft.notes||null,p_items:payload});
   if(e)throw e;
   setNotice("Quotation submitted successfully. Quote reference: "+String(data).slice(0,8).toUpperCase());
   await load();
  }catch(e){setError(e instanceof Error?e.message:"Quotation could not be submitted.");}
  finally{setBusy(null);}
 };
 const openCount=rfqs.filter(r=>r.status==="open"&&new Date(r.expires_at)>new Date()).length;
 return <section id="supplier-rfq" className="mt-7 scroll-mt-6 space-y-4">
  <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-blue-700">Procurement collaboration</p><h2 className="mt-1 text-xl font-bold text-slate-900">RFQ & Quotations</h2><p className="mt-1 text-xs text-slate-500">Retailer requests, supplier quotes, revisions and award status.</p></div><div className="flex flex-wrap items-center gap-2"><select value={selectedOrg} onChange={e=>setSelectedOrg(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"><RefreshCw className={`h-3.5 w-3.5 ${loading?"animate-spin":""}`}/>Refresh</button></div></div>
  <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 p-4 text-white"><p className="text-[10px] text-blue-100">Open RFQs</p><p className="mt-1 text-2xl font-bold">{openCount}</p><p className="mt-1 text-[10px] text-blue-100">Available to quote</p></div><div className="rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 p-4 text-white"><p className="text-[10px] text-violet-100">Submitted quotations</p><p className="mt-1 text-2xl font-bold">{quotes.filter(q=>q.status==="submitted").length}</p><p className="mt-1 text-[10px] text-violet-100">Current quote versions</p></div><div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 p-4 text-white"><p className="text-[10px] text-emerald-100">Awarded quotations</p><p className="mt-1 text-2xl font-bold">{quotes.filter(q=>q.status==="accepted").length}</p><p className="mt-1 text-[10px] text-emerald-100">Converted to purchase orders</p></div></div>
  {error?<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</p>:null}{notice?<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="mr-1 inline h-4 w-4"/>{notice}</p>:null}
  {loading?<div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-500">Loading invited RFQs…</div>:rfqs.length===0?<div className="rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center"><FileText className="mx-auto h-7 w-7 text-slate-400"/><p className="mt-3 text-sm font-semibold text-slate-800">No RFQ invitations yet</p><p className="mt-1 text-xs text-slate-500">When a retailer invites your organisation to quote, the request and line items will appear here.</p></div>:<div className="space-y-4">{rfqs.map(rfq=>{
   const rfqItems=items.filter(x=>x.rfq_id===rfq.id);const ownQuotes=quotes.filter(x=>x.rfq_id===rfq.id&&x.supplier_organization_id===selectedOrg);const latest=ownQuotes[0];const invitation=invites.find(x=>x.rfq_id===rfq.id&&x.supplier_organization_id===selectedOrg);const canQuote=rfq.status==="open"&&new Date(rfq.expires_at)>new Date()&&(invitation?.status==="invited"||invitation?.status==="quoted")&&latest?.status!=="accepted";
   const draft=drafts[rfq.id]??blankDraft(rfqItems);
   return <article key={rfq.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3 bg-gradient-to-r from-slate-50 to-blue-50 p-4"><div><p className="text-[10px] font-bold uppercase tracking-wide text-blue-700">{rfq.request_number}</p><h3 className="mt-1 text-base font-bold text-slate-900">{rfq.title}</h3><p className="mt-1 text-[10px] text-slate-500">Requested delivery {rfq.requested_delivery_date?date(rfq.requested_delivery_date):"To be agreed"} · Expires {date(rfq.expires_at)}</p>{rfq.description?<p className="mt-2 max-w-2xl text-xs text-slate-600">{rfq.description}</p>:null}</div><span className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${rfq.status==="awarded"?"bg-emerald-100 text-emerald-800":rfq.status==="open"?"bg-blue-100 text-blue-800":"bg-slate-200 text-slate-700"}`}>{rfq.status.replaceAll("_"," ")}</span></div>
    <div className="space-y-3 p-4"><div className="grid gap-2 sm:grid-cols-2">{rfqItems.map(item=><div key={item.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3"><p className="text-xs font-bold text-slate-800">{item.product_name_snapshot}</p><p className="mt-1 text-[10px] text-slate-500">{item.sku_code_snapshot}{item.pack_size_snapshot?" · "+item.pack_size_snapshot:""} · Requested {Number(item.requested_quantity).toLocaleString("en-IN")} {item.unit}</p>{item.target_unit_price_paise!=null?<p className="mt-1 text-[10px] text-slate-500">Target price {money(item.target_unit_price_paise)}</p>:null}</div>)}</div>
    {latest?<div className="rounded-xl border border-violet-100 bg-violet-50 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-bold text-violet-900">{latest.quote_number} · Version {latest.version}</p><p className="mt-1 text-[10px] text-violet-800">Total {money(latest.total_paise)} · Valid until {date(latest.valid_until)} · {latest.delivery_lead_days} delivery day(s)</p></div><span className="rounded-full bg-white px-3 py-1 text-[10px] font-bold capitalize text-violet-800">{latest.status}</span></div><div className="mt-3 grid gap-2 sm:grid-cols-2">{quoteItems.filter(x=>x.quote_id===latest.id).map(qi=>{const item=rfqItems.find(x=>x.id===qi.rfq_item_id);return <div key={qi.id} className="rounded-lg bg-white/80 p-2 text-[10px] text-violet-900"><strong>{item?.product_name_snapshot??"RFQ item"}</strong><p className="mt-1">{money(qi.unit_price_paise)} / unit · MOQ {qi.minimum_order_quantity} · GST {qi.gst_rate}%</p></div>;})}</div></div>:null}
    {canQuote?<div className="border-t border-slate-100 pt-4"><div className="mb-3 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-700"/><h4 className="text-sm font-bold text-slate-900">{latest?"Revise quotation":"Submit quotation"}</h4></div><div className="grid gap-3 sm:grid-cols-3"><label className="text-[10px] font-semibold text-slate-600">Quote valid until<input type="date" min={today()} value={draft.validUntil} onChange={e=>updateDraft(rfq.id,{validUntil:e.target.value})} className={input}/></label><label className="text-[10px] font-semibold text-slate-600">Delivery lead time (days)<input type="number" min="0" max="365" value={draft.deliveryDays} onChange={e=>updateDraft(rfq.id,{deliveryDays:e.target.value})} className={input}/></label><label className="text-[10px] font-semibold text-slate-600">Payment terms<input value={draft.paymentTerms} onChange={e=>updateDraft(rfq.id,{paymentTerms:e.target.value})} placeholder="e.g. 15 days credit / advance" className={input}/></label></div><div className="mt-3 space-y-2">{rfqItems.map(item=>{const line=draft.lines[item.id]??{price:"",moq:"1",gst:"0",lead:"",notes:""};return <div key={item.id} className="rounded-xl border border-slate-200 p-3"><p className="text-xs font-bold text-slate-800">{item.product_name_snapshot} · Qty {item.requested_quantity}</p><div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4"><label className="text-[10px] font-semibold">Unit price ₹<input type="number" min="0.01" step="0.01" value={line.price} onChange={e=>updateLine(rfq.id,item.id,{price:e.target.value})} className={input}/></label><label className="text-[10px] font-semibold">MOQ<input type="number" min="0.001" step="0.001" value={line.moq} onChange={e=>updateLine(rfq.id,item.id,{moq:e.target.value})} className={input}/></label><label className="text-[10px] font-semibold">GST %<input type="number" min="0" max="28" step="0.01" value={line.gst} onChange={e=>updateLine(rfq.id,item.id,{gst:e.target.value})} className={input}/></label><label className="text-[10px] font-semibold">Lead days<input type="number" min="0" max="365" value={line.lead} onChange={e=>updateLine(rfq.id,item.id,{lead:e.target.value})} placeholder="Default" className={input}/></label></div></div>;})}</div><label className="mt-3 block text-[10px] font-semibold text-slate-600">Quotation notes<textarea value={draft.notes} onChange={e=>updateDraft(rfq.id,{notes:e.target.value})} rows={2} maxLength={2000} className={input}/></label><button type="button" disabled={busy===rfq.id} onClick={()=>void submit(rfq)} className="mt-3 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-700 to-indigo-700 px-5 py-3 text-xs font-bold text-white shadow-sm disabled:opacity-60"><Send className="h-3.5 w-3.5"/>{busy===rfq.id?"Submitting…":latest?"Submit revised quotation":"Submit quotation"}</button></div>:<p className="border-t border-slate-100 pt-3 text-[10px] text-slate-500"><Clock3 className="mr-1 inline h-3.5 w-3.5"/>{latest?.status==="accepted"?"Your quotation was accepted and converted into a purchase order.":"This RFQ is closed or no longer accepting quotations."}</p>}
    </div></article>;
  })}</div>}
 </section>;
}
