import React,{useCallback,useEffect,useMemo,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {CheckCircle2,Plus,RefreshCw,Tag,Trash2} from "lucide-react";

type Org={id:string;name:string};
type SKU={id:string;sku_code:string;pack_size_label:string|null;product_name:string;quantity_unit:string|null;gst_rate:number};
type Counterparty={id:string;name:string;organization_type:string};
type PriceList={id:string;supplier_organization_id:string;retailer_organization_id:string|null;list_name:string;revision:number;status:string;valid_from:string;valid_until:string|null;notes:string|null;created_at:string};
type PriceItem={id:string;price_list_id:string;sku_id:string;product_name_snapshot:string;sku_code_snapshot:string;pack_size_snapshot:string|null;minimum_order_quantity:number;unit:string;gst_rate:number;freight_terms:string|null};
type Tier={id:string;price_list_item_id:string;minimum_quantity:number;maximum_quantity:number|null;unit_price_paise:number};
type DraftTier={minimum_quantity:string;maximum_quantity:string;price:string};
type DraftItem={sku_id:string;minimum_order_quantity:string;unit:string;gst_rate:string;freight_terms:string;tiers:DraftTier[]};
const field="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100";
const money=(p:number)=>"₹"+(Number(p||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
const errorMessage=(value:unknown,fallback:string)=>value&&typeof value==="object"&&"message" in value&&typeof (value as {message?:unknown}).message==="string"?(value as {message:string}).message:value instanceof Error?value.message:fallback;
const fmt=(s:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"}).format(new Date(s));

export function SupplierPriceListWorkspace({mode,orgs}:{mode:"supplier"|"retailer";orgs:Org[]}){
 const {user}=useOptionalSupabaseAuth();
 const [orgId,setOrgId]=useState(orgs[0]?.id??"");
 const [counterparties,setCounterparties]=useState<Counterparty[]>([]);
 const [counterpartyId,setCounterpartyId]=useState("");
 const [skus,setSkus]=useState<SKU[]>([]);
 const [lists,setLists]=useState<PriceList[]>([]);
 const [items,setItems]=useState<PriceItem[]>([]);
 const [tiers,setTiers]=useState<Tier[]>([]);
 const [name,setName]=useState("Standard wholesale price list");
 const [validFrom,setValidFrom]=useState(today());
 const [validUntil,setValidUntil]=useState("");
 const [notes,setNotes]=useState("");
 const [skuChoice,setSkuChoice]=useState("");
 const [draftItems,setDraftItems]=useState<DraftItem[]>([]);
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const orgIds=useMemo(()=>orgs.map(x=>x.id),[orgs]);

 const load=useCallback(async()=>{
  if(!user||!orgId){setLists([]);setItems([]);setTiers([]);setSkus([]);setCounterparties([]);return;}
  setLoading(true);setError("");
  try{
   const db=getSupabaseClient();
   const [cp,rel]=await Promise.all([db.rpc("get_lokli_trade_term_counterparties",{p_organization_id:orgId}),db.from("retailer_supplier_relationships").select("buyer_organization_id,supplier_organization_id").eq(mode==="supplier"?"supplier_organization_id":"buyer_organization_id",orgId).eq("is_active",true)]);
   if(rel.error)throw rel.error;
   const linkedIds=new Set((rel.data??[]).map((x:any)=>mode==="supplier"?x.buyer_organization_id:x.supplier_organization_id));
   // A pending supplier organisation may not be eligible for the counterparty RPC yet.
   // Keep live price-list history available and show an empty retailer selector instead of failing the whole workspace.
   const counterpartRows=((cp.data??[]) as Counterparty[]).filter(x=>(mode==="supplier"?x.organization_type==="retailer":x.organization_type==="supplier")&&linkedIds.has(x.id));
   setCounterparties(counterpartRows);
   if(cp.error)setNotice("Retailer contract choices are available after the supplier organisation is active.");
   if(!counterpartRows.some(x=>x.id===counterpartyId))setCounterpartyId("");
   if(mode==="supplier"){
    // Supplier product mappings are intentionally not directly readable by authenticated clients.
    // Build the price-list SKU picker from approved supplier submissions, which have an explicit member-read policy.
    const sr=await db.from("product_catalog_submissions").select("approved_sku_id").eq("supplier_organization_id",orgId).eq("submission_source","supplier").eq("status","approved").not("approved_sku_id","is",null).limit(500);
    if(sr.error)throw sr.error;
    const skuIds=Array.from(new Set((sr.data??[]).map((x:any)=>x.approved_sku_id).filter(Boolean)));
    const skuQuery=skuIds.length?await db.from("product_skus").select("id,sku_code,pack_size_label,quantity_unit,gst_rate,products(title)").eq("status","active").in("id",skuIds):{data:[],error:null};
    if(skuQuery.error)throw skuQuery.error;
    setSkus(((skuQuery.data??[]) as any[]).map(x=>({id:x.id,sku_code:x.sku_code,pack_size_label:x.pack_size_label,quantity_unit:x.quantity_unit,gst_rate:Number(x.gst_rate??0),product_name:Array.isArray(x.products)?x.products[0]?.title??x.sku_code:x.products?.title??x.sku_code})));
   }
   let lr:any;
   if(mode==="supplier")lr=await db.from("supplier_price_lists").select("id,supplier_organization_id,retailer_organization_id,list_name,revision,status,valid_from,valid_until,notes,created_at").in("supplier_organization_id",orgIds).order("created_at",{ascending:false}).limit(100);
   else lr=await db.from("supplier_price_lists").select("id,supplier_organization_id,retailer_organization_id,list_name,revision,status,valid_from,valid_until,notes,created_at").or("retailer_organization_id.eq."+orgId+",retailer_organization_id.is.null").eq("status","published").order("created_at",{ascending:false}).limit(100);
   if(lr.error)throw lr.error;
   const rows=(lr.data??[]) as PriceList[];setLists(rows);
   const listIds=rows.map(x=>x.id);
   if(!listIds.length){setItems([]);setTiers([]);return;}
   const ir=await db.from("supplier_price_list_items").select("id,price_list_id,sku_id,product_name_snapshot,sku_code_snapshot,pack_size_snapshot,minimum_order_quantity,unit,gst_rate,freight_terms").in("price_list_id",listIds).order("created_at");
   if(ir.error)throw ir.error;
   const itemRows=(ir.data??[]) as PriceItem[];setItems(itemRows);
   const itemIds=itemRows.map(x=>x.id);
   if(itemIds.length){const tr=await db.from("supplier_price_list_tiers").select("id,price_list_item_id,minimum_quantity,maximum_quantity,unit_price_paise").in("price_list_item_id",itemIds).order("minimum_quantity");if(tr.error)throw tr.error;setTiers((tr.data??[]) as Tier[]);}else setTiers([]);
  }catch(e){setError(errorMessage(e,"Price lists could not be loaded."));}
  finally{setLoading(false);}
 },[user,orgId,orgIds,mode,counterpartyId]);
 useEffect(()=>{if(!orgId&&orgs[0])setOrgId(orgs[0].id);},[orgs,orgId]);
 useEffect(()=>{void load();},[load]);

 const addSku=()=>{if(!skuChoice||draftItems.some(x=>x.sku_id===skuChoice))return;setDraftItems(v=>[...v,{sku_id:skuChoice,minimum_order_quantity:"1",unit:skus.find(s=>s.id===skuChoice)?.quantity_unit??"unit",gst_rate:String(skus.find(s=>s.id===skuChoice)?.gst_rate??0),freight_terms:"",tiers:[{minimum_quantity:"1",maximum_quantity:"",price:""}]}]);setSkuChoice("");};
 const updateItem=(skuId:string,patch:Partial<DraftItem>)=>setDraftItems(v=>v.map(x=>x.sku_id===skuId?{...x,...patch}:x));
 const updateTier=(skuId:string,index:number,patch:Partial<DraftTier>)=>setDraftItems(v=>v.map(x=>x.sku_id===skuId?{...x,tiers:x.tiers.map((t,i)=>i===index?{...t,...patch}:t)}:x));
 const publish=async()=>{
  if(!orgId||name.trim().length<3||!draftItems.length){setError("Add a list name and at least one approved SKU.");return;}
  if(validUntil&&validUntil<validFrom){setError("Validity end date cannot be before start date.");return;}
  const payload=draftItems.map(x=>({sku_id:x.sku_id,minimum_order_quantity:Number(x.minimum_order_quantity),unit:x.unit,gst_rate:Number(x.gst_rate),freight_terms:x.freight_terms||null,tiers:x.tiers.map(t=>({minimum_quantity:Number(t.minimum_quantity),maximum_quantity:t.maximum_quantity===""?null:Number(t.maximum_quantity),unit_price_paise:Math.round(Number(t.price)*100)}))}));
  if(payload.some(x=>!Number.isFinite(x.minimum_order_quantity)||x.minimum_order_quantity<=0||!Number.isFinite(x.gst_rate)||x.gst_rate<0||x.gst_rate>28||!x.tiers.length||x.tiers.some(t=>!Number.isFinite(t.minimum_quantity)||t.minimum_quantity<=0||!Number.isFinite(t.unit_price_paise)||t.unit_price_paise<=0||(t.maximum_quantity!==null&&(!Number.isFinite(t.maximum_quantity)||t.maximum_quantity<=t.minimum_quantity))))){setError("Check MOQ, GST and every volume tier's quantity and price.");return;}
  setBusy(true);setError("");setNotice("");
  try{
   const {data,error:e}=await getSupabaseClient().rpc("publish_lokli_supplier_price_list",{p_supplier_organization_id:orgId,p_retailer_organization_id:counterpartyId||null,p_list_name:name.trim(),p_valid_from:validFrom,p_valid_until:validUntil||null,p_notes:notes.trim()||null,p_items:payload});
   if(e)throw e;
   setNotice("Price list published as a new revision. Reference: "+String(data).slice(0,8).toUpperCase());
   setDraftItems([]);setNotes("");await load();
  }catch(e){setError(e instanceof Error?e.message:"Price list could not be published.");}
  finally{setBusy(false);}
 };
 const counterpartName=(id:string|null)=>id?counterparties.find(x=>x.id===id)?.name??"Retailer-specific":"All linked retailers";
 return <section id="supplier-price-lists" className="mt-6 space-y-4 scroll-mt-6">
  <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-violet-700">Commercial pricing</p><h2 className="mt-1 text-xl font-bold text-slate-900">Supplier Price Lists & Contract Pricing</h2><p className="mt-1 text-xs text-slate-500">Effective-dated wholesale rates, retailer-specific contracts, MOQ and volume slabs with revision history.</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"><RefreshCw className={`h-3.5 w-3.5 ${loading?"animate-spin":""}`}/>Refresh</button></div>
  {error?<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</p>:null}{notice?<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="mr-1 inline h-4 w-4"/>{notice}</p>:null}
  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-bold text-slate-900">{mode==="supplier"?"Publish a wholesale price list":"Your supplier price lists"}</h3><p className="mt-1 text-[10px] text-slate-500">Every publication creates an immutable revision; previous published revisions are retained as superseded history.</p></div><label className="text-[10px] font-semibold text-slate-600">{mode==="supplier"?"Supplier":"Retailer"} organisation<select value={orgId} onChange={e=>setOrgId(e.target.value)} className="mt-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label></div>
   {mode==="supplier"?<><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-[10px] font-semibold text-slate-600">Price list name<input value={name} onChange={e=>setName(e.target.value)} maxLength={100} className={field}/></label><label className="text-[10px] font-semibold text-slate-600">Retailer contract<select value={counterpartyId} onChange={e=>setCounterpartyId(e.target.value)} className={field}><option value="">General list · all linked retailers</option>{counterparties.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label className="text-[10px] font-semibold text-slate-600">Effective from<input type="date" min={today()} value={validFrom} onChange={e=>setValidFrom(e.target.value)} className={field}/></label><label className="text-[10px] font-semibold text-slate-600">Valid until (optional)<input type="date" min={validFrom} value={validUntil} onChange={e=>setValidUntil(e.target.value)} className={field}/></label><label className="text-[10px] font-semibold text-slate-600 sm:col-span-2">Notes / commercial conditions<textarea rows={2} maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)} className={field}/></label></div>
    <div className="mt-4"><p className="text-xs font-bold text-slate-800">Add approved supplier SKUs</p><div className="mt-2 flex flex-wrap gap-2"><select value={skuChoice} onChange={e=>setSkuChoice(e.target.value)} className={field}><option value="">Choose SKU from approved catalogue</option>{skus.filter(x=>!draftItems.some(d=>d.sku_id===x.id)).map(x=><option key={x.id} value={x.id}>{x.product_name} · {x.pack_size_label??x.sku_code}</option>)}</select><button type="button" onClick={addSku} disabled={!skuChoice} className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><Plus className="h-3.5 w-3.5"/>Add SKU</button></div>
     {draftItems.map(line=>{const sku=skus.find(x=>x.id===line.sku_id);return <div key={line.sku_id} className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="flex items-center justify-between gap-2"><div><p className="text-xs font-bold text-slate-900">{sku?.product_name??"SKU"}</p><p className="text-[10px] text-slate-500">{sku?.sku_code} · {sku?.pack_size_label}</p></div><button type="button" onClick={()=>setDraftItems(v=>v.filter(x=>x.sku_id!==line.sku_id))} aria-label="Remove SKU" className="rounded-lg p-2 text-rose-700"><Trash2 className="h-4 w-4"/></button></div><div className="mt-3 grid gap-2 sm:grid-cols-3"><label className="text-[10px] font-semibold text-slate-600">Minimum order quantity<input type="number" min="0.001" step="0.001" value={line.minimum_order_quantity} onChange={e=>updateItem(line.sku_id,{minimum_order_quantity:e.target.value,tiers:line.tiers.map((t,i)=>i===0?{...t,minimum_quantity:e.target.value}:t)})} className={field}/></label><label className="text-[10px] font-semibold text-slate-600">GST rate (%)<input type="number" min="0" max="28" step="0.01" value={line.gst_rate} onChange={e=>updateItem(line.sku_id,{gst_rate:e.target.value})} className={field}/></label><label className="text-[10px] font-semibold text-slate-600">Freight terms<input value={line.freight_terms} onChange={e=>updateItem(line.sku_id,{freight_terms:e.target.value})} placeholder="Supplier included / extra" className={field}/></label></div><div className="mt-3"><div className="flex items-center justify-between"><p className="text-[10px] font-bold text-slate-700">Volume price tiers (₹ per unit)</p><button type="button" onClick={()=>updateItem(line.sku_id,{tiers:[...line.tiers,{minimum_quantity:String(Number(line.tiers[line.tiers.length-1]?.maximum_quantity||line.minimum_order_quantity)+1),maximum_quantity:"",price:""}]})} className="text-[10px] font-bold text-violet-700">+ Add tier</button></div>{line.tiers.map((tier,index)=><div key={index} className="mt-2 grid grid-cols-3 gap-2"><label className="text-[9px] font-semibold text-slate-500">Min qty<input type="number" min={line.minimum_order_quantity} step="0.001" value={tier.minimum_quantity} onChange={e=>updateTier(line.sku_id,index,{minimum_quantity:e.target.value})} className={field}/></label><label className="text-[9px] font-semibold text-slate-500">Max qty<input type="number" min="0.001" step="0.001" value={tier.maximum_quantity} onChange={e=>updateTier(line.sku_id,index,{maximum_quantity:e.target.value})} placeholder="No limit" className={field}/></label><label className="text-[9px] font-semibold text-slate-500">Unit price ₹<input type="number" min="0.01" step="0.01" value={tier.price} onChange={e=>updateTier(line.sku_id,index,{price:e.target.value})} className={field}/></label>{index>0?<button type="button" onClick={()=>updateItem(line.sku_id,{tiers:line.tiers.filter((_,i)=>i!==index)})} className="col-span-3 text-right text-[10px] text-rose-700">Remove tier</button>:null}</div>)}</div></div>;})}
    </div><button type="button" onClick={()=>void publish()} disabled={busy||!draftItems.length} className="mt-4 rounded-full bg-gradient-to-r from-violet-700 to-fuchsia-700 px-5 py-3 text-xs font-bold text-white disabled:opacity-50">{busy?"Publishing…":"Publish price list & new revision"}</button>
   </>:null}
  </div>
  <div><div className="mb-3 flex items-center justify-between"><div><h3 className="text-sm font-bold text-slate-900">{mode==="supplier"?"Published price list history":"Available wholesale price lists"}</h3><p className="mt-1 text-[10px] text-slate-500">Only price lists shared with your organisation or suppliers linked to your network are shown.</p></div><span className="rounded-full bg-violet-50 px-3 py-1.5 text-[10px] font-bold text-violet-700">{lists.length} lists</span></div>
   {loading?<p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">Loading price lists…</p>:lists.length===0?<div className="rounded-xl border border-dashed border-slate-300 p-5 text-xs text-slate-500">{mode==="supplier"?"No published price lists yet.":"Your linked suppliers have not published price lists yet."}</div>:<div className="space-y-3">{lists.map(list=><article key={list.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="flex flex-wrap items-start justify-between gap-3 bg-gradient-to-r from-violet-50 to-blue-50 p-4"><div><p className="text-xs font-bold text-slate-900">{list.list_name} · Rev {list.revision}</p><p className="mt-1 text-[10px] text-slate-600">{counterpartName(list.retailer_organization_id)} · Effective {fmt(list.valid_from)}{list.valid_until?" – "+fmt(list.valid_until):" · No expiry"}</p></div><span className="rounded-full bg-white px-3 py-1 text-[10px] font-bold capitalize text-violet-800">{list.status}</span></div><div className="space-y-2 p-4">{items.filter(x=>x.price_list_id===list.id).map(item=><div key={item.id} className="rounded-lg bg-slate-50 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-bold text-slate-800">{item.product_name_snapshot}</p><p className="text-[10px] text-slate-500">{item.sku_code_snapshot} · MOQ {item.minimum_order_quantity} {item.unit} · GST {item.gst_rate}%</p></div><span className="text-[10px] text-slate-500">{item.freight_terms??"Freight as agreed"}</span></div><div className="mt-2 flex flex-wrap gap-2">{tiers.filter(t=>t.price_list_item_id===item.id).map(t=><span key={t.id} className="rounded-full bg-white px-3 py-1.5 text-[10px] text-violet-900">{t.minimum_quantity}{t.maximum_quantity?"–"+t.maximum_quantity:"+"} qty · {money(t.unit_price_paise)}</span>)}</div></div>)}</div></article>)}</div>}
  </div>
 </section>;
}
