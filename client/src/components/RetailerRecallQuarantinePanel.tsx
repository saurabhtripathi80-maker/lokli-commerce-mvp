import React,{useCallback,useEffect,useMemo,useState} from "react";
import {AlertTriangle,RefreshCw,ShieldAlert,ShieldCheck} from "lucide-react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";

type RecallLot={id:string;recall_id:string;source_record_id:string;quantity_at_issue:number;status:string;response_note:string|null;created_at:string};
type Recall={id:string;recall_number:string;sku_id:string;batch_number:string;severity:string;status:string;reason:string;description:string;created_at:string};
type Batch={id:string;sku_id:string;remaining_quantity:number};
type SKU={id:string;sku_code:string;quantity_unit:string;product_id:string};
type Product={id:string;title:string};

const quantity=(value:number)=>Number(value||0).toLocaleString("en-IN",{maximumFractionDigits:3});
const severityClass=(severity:string)=>severity==="critical"||severity==="high"?"bg-[#fff0e9] text-[#a44b35]":"bg-[#fff6df] text-[#8b652b]";

export function RetailerRecallQuarantinePanel({storeId}:{storeId:string}){
 const {user}=useOptionalSupabaseAuth();
 const [lots,setLots]=useState<RecallLot[]>([]);
 const [recalls,setRecalls]=useState<Recall[]>([]);
 const [batches,setBatches]=useState<Batch[]>([]);
 const [skus,setSkus]=useState<SKU[]>([]);
 const [products,setProducts]=useState<Product[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");

 const load=useCallback(async()=>{
  if(!user||!storeId){setLots([]);setRecalls([]);setBatches([]);setSkus([]);setProducts([]);setLoading(false);return;}
  setLoading(true);setError("");
  try{
   const db=getSupabaseClient();
   const store=await db.from("stores").select("organization_id").eq("id",storeId).maybeSingle();
   if(store.error)throw store.error;
   const organizationId=(store.data as {organization_id?:string}|null)?.organization_id;
   if(!organizationId){setLots([]);setRecalls([]);setBatches([]);setSkus([]);setProducts([]);return;}
   const lotResult=await db.from("supplier_product_recall_lots")
    .select("id,recall_id,source_record_id,quantity_at_issue,status,response_note,created_at")
    .eq("organization_id",organizationId).eq("organization_type","retailer").eq("source_type","retailer_inventory")
    .order("created_at",{ascending:false}).limit(200);
   if(lotResult.error)throw lotResult.error;
   const lotRows=(lotResult.data??[]) as RecallLot[];setLots(lotRows);
   const recallIds=Array.from(new Set(lotRows.map(l=>l.recall_id)));
   const batchIds=Array.from(new Set(lotRows.map(l=>l.source_record_id)));
   if(!recallIds.length){setRecalls([]);setBatches([]);setSkus([]);setProducts([]);return;}
   const [recallResult,batchResult]=await Promise.all([
    db.from("supplier_product_recalls").select("id,recall_number,sku_id,batch_number,severity,status,reason,description,created_at").in("id",recallIds),
    db.from("inventory_batches").select("id,sku_id,remaining_quantity").in("id",batchIds)
   ]);
   if(recallResult.error)throw recallResult.error;if(batchResult.error)throw batchResult.error;
   const recallRows=(recallResult.data??[]) as Recall[];const batchRows=(batchResult.data??[]) as Batch[];
   setRecalls(recallRows);setBatches(batchRows);
   const skuIds=Array.from(new Set(recallRows.map(r=>r.sku_id)));
   if(!skuIds.length){setSkus([]);setProducts([]);return;}
   const skuResult=await db.from("product_skus").select("id,sku_code,quantity_unit,product_id").in("id",skuIds);
   if(skuResult.error)throw skuResult.error;
   const skuRows=(skuResult.data??[]) as SKU[];setSkus(skuRows);
   const productIds=Array.from(new Set(skuRows.map(s=>s.product_id)));
   if(productIds.length){const productResult=await db.from("products").select("id,title").in("id",productIds);if(productResult.error)throw productResult.error;setProducts((productResult.data??[]) as Product[]);}else setProducts([]);
  }catch(e){setError(e instanceof Error?e.message:"Supplier recall information could not be loaded.");}
  finally{setLoading(false);}
 },[user,storeId]);

 useEffect(()=>{void load();},[load]);
 const activeLots=useMemo(()=>lots.filter(l=>!["returned","cleared"].includes(l.status)),[lots]);
 const recentResolved=useMemo(()=>lots.filter(l=>["returned","cleared"].includes(l.status)).slice(0,4),[lots]);
 const recallById=useMemo(()=>new Map(recalls.map(r=>[r.id,r])),[recalls]);
 const batchById=useMemo(()=>new Map(batches.map(b=>[b.id,b])),[batches]);
 const skuById=useMemo(()=>new Map(skus.map(s=>[s.id,s])),[skus]);
 const productById=useMemo(()=>new Map(products.map(p=>[p.id,p])),[products]);

 return <section className="mt-5 rounded-2xl border border-[#e7d9c8] bg-white p-4 sm:p-5" aria-labelledby="retailer-recall-quarantine-title">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <div className="flex items-start gap-2"><ShieldAlert className="mt-0.5 h-5 w-5 text-[#a44b35]"/><div><h3 id="retailer-recall-quarantine-title" className="font-semibold">Supplier recall & stock quarantine</h3><p className="mt-1 text-xs text-[#718176]">Affected batches are excluded from new reservations, POS sales and fulfilment until returned or cleared by the recall workflow.</p></div></div>
   <button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d9ddd3] px-3 py-2 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5"/>{loading?"Checking…":"Refresh"}</button>
  </div>
  {error?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700"><AlertTriangle className="mr-1 inline h-4 w-4"/>{error}</p>:null}
  {loading?<p className="py-5 text-center text-xs text-[#718176]">Checking supplier recall records…</p>:activeLots.length?<div className="mt-3 space-y-2">
   {activeLots.map(lot=>{const recall=recallById.get(lot.recall_id);if(!recall)return null;const batch=batchById.get(lot.source_record_id);const sku=skuById.get(recall.sku_id);const product=sku?productById.get(sku.product_id):undefined;return <article key={lot.id} className="rounded-xl border border-[#f0dfcf] bg-[#fffaf4] p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-semibold">{product?.title??"Product"} · {recall.batch_number}</p><p className="mt-1 text-[10px] text-[#718176]">{recall.recall_number} · {sku?.sku_code??"SKU"}</p></div><div className="flex flex-wrap gap-2"><span className={"rounded-full px-2 py-1 text-[10px] font-semibold "+severityClass(recall.severity)}>{recall.severity.toUpperCase()} severity</span><span className="rounded-full bg-[#fff0e9] px-2 py-1 text-[10px] font-semibold text-[#a44b35]">QUARANTINED · {lot.status.replaceAll("_"," ")}</span></div></div>
    <div className="mt-2 grid gap-2 text-[11px] sm:grid-cols-3"><p><span className="text-[#718176]">Stock remaining:</span> <strong>{quantity(Number(batch?.remaining_quantity??0))} {sku?.quantity_unit??""}</strong></p><p><span className="text-[#718176]">Quantity at recall:</span> <strong>{quantity(Number(lot.quantity_at_issue))} {sku?.quantity_unit??""}</strong></p><p><span className="text-[#718176]">Reason:</span> <strong>{recall.reason.replaceAll("_"," ")}</strong></p></div>
    <p className="mt-2 text-[11px] text-[#59665d]">{recall.description}</p>{lot.response_note?<p className="mt-1 text-[10px] text-[#718176]">Latest response: {lot.response_note}</p>:null}
   </article>;})}
  </div>:<div className="mt-3 flex items-center gap-2 rounded-xl bg-[#f2f7f0] p-3 text-xs text-[#315e45]"><ShieldCheck className="h-4 w-4"/>No active supplier recall quarantine is recorded for this store.</div>}
  {recentResolved.length?<div className="mt-3 border-t border-[#edf0ea] pt-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#718176]">Recently returned / cleared</p><div className="mt-2 flex flex-wrap gap-2">{recentResolved.map(lot=>{const recall=recallById.get(lot.recall_id);return <span key={lot.id} className="rounded-full bg-[#f2f7f0] px-3 py-1.5 text-[10px] text-[#315e45]">{recall?.batch_number??"Batch"} · {lot.status}</span>;})}</div></div>:null}
 </section>;
}
