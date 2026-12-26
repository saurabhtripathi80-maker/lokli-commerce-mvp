import React,{useCallback,useEffect,useState} from "react";
import {RefreshCw,Tag,Upload} from "lucide-react";
import {toast} from "sonner";
import {getSupabaseClient} from "@/lib/supabase";

type SKU={id:string;sku_code:string;pack_size_label:string|null;mrp_paise:number;products:{title:string;brand_name:string|null}|{title:string;brand_name:string|null}[]|null};
type Offer={id:string;sku_id:string;selling_price_paise:number;status:string;available_for_sale:boolean;created_at:string};
const money=(paise:number)=>"₹"+(Number(paise||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const productOf=(sku:SKU)=>Array.isArray(sku.products)?sku.products[0]:sku.products;

export function SupabaseRetailerOffers({storeId,storeName,canManage,canPublish}:{storeId:string;storeName:string;canManage:boolean;canPublish:boolean}){
 const [skus,setSkus]=useState<SKU[]>([]);
 const [offers,setOffers]=useState<Offer[]>([]);
 const [prices,setPrices]=useState<Record<string,string>>({});
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const db=getSupabaseClient();
   const [skuResult,offerResult]=await Promise.all([
    db.from("product_skus").select("id,sku_code,pack_size_label,mrp_paise,products(title,brand_name)").eq("status","active").order("sku_code").limit(500),
    db.from("store_product_offers").select("id,sku_id,selling_price_paise,status,available_for_sale,created_at").eq("store_id",storeId).order("created_at",{ascending:false}).limit(500)
   ]);
   if(skuResult.error)throw skuResult.error;if(offerResult.error)throw offerResult.error;
   const skuRows=(skuResult.data??[]) as SKU[],offerRows=(offerResult.data??[]) as Offer[];
   setSkus(skuRows);setOffers(offerRows);
   setPrices(current=>Object.fromEntries(skuRows.map(s=>[s.id,current[s.id]??String(((offerRows.find(o=>o.sku_id===s.id)?.selling_price_paise??s.mrp_paise)/100))])));
  }catch(e){const message=e instanceof Error?e.message:"Could not load store offers.";setError(message);toast.error(message);}
  finally{setLoading(false);}
 },[storeId]);
 useEffect(()=>{void load();},[load]);
 const save=async(sku:SKU,publish:boolean)=>{
  if(!canManage||busy)return;
  if(publish&&!canPublish){toast.error("Publishing is available after the retailer store is active. You can save drafts now.");return;}
  const rupees=Number(prices[sku.id]);
  if(!Number.isFinite(rupees)||rupees<=0||rupees>1000000){toast.error("Enter a valid selling price.");return;}
  const paise=Math.round(rupees*100);
  if(sku.mrp_paise>0&&paise>sku.mrp_paise){toast.error("Selling price cannot exceed the product MRP.");return;}
  setBusy(sku.id);
  try{
   const db=getSupabaseClient(),existing=offers.find(o=>o.sku_id===sku.id);
   const payload={selling_price_paise:paise,status:publish?"published":"draft",available_for_sale:publish};
   const result=existing
    ?await db.from("store_product_offers").update(payload).eq("id",existing.id).eq("store_id",storeId).select("id,sku_id,selling_price_paise,status,available_for_sale,created_at").single()
    :await db.from("store_product_offers").insert({store_id:storeId,sku_id:sku.id,...payload}).select("id,sku_id,selling_price_paise,status,available_for_sale,created_at").single();
   if(result.error)throw result.error;
   const saved=result.data as Offer;
   setOffers(current=>[saved,...current.filter(o=>o.id!==saved.id&&o.sku_id!==sku.id)]);
   toast.success(publish?"Offer published to eligible customers.":"Offer draft saved.");
  }catch(e){toast.error(e instanceof Error?e.message:"Could not save this offer.");}
  finally{setBusy("");}
 };
 return <main className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl">
  <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Retailer workspace · pricing</p><h1 className="mt-2 text-3xl font-semibold">Offers & selling prices</h1><p className="mt-1 text-sm text-[#68736a]">{storeName} · Retailer creates and controls customer-facing selling prices here. Save a draft first, then publish the price to eligible customers.</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-4 w-4"/>Refresh</button></header>
  <div className="mt-4 grid gap-3 md:grid-cols-2">
   <div className="rounded-xl border border-[#cce0c9] bg-[#eef6ec] p-3"><p className="text-xs font-semibold text-[#315e45]">Retailer-owned · Customer selling price</p><p className="mt-1 text-[11px] leading-5 text-[#55725b]">Retailer sets the store price, saves a draft and publishes it. Published prices are used by the customer marketplace and checkout.</p></div>
   <div className="rounded-xl border border-[#d8e2f0] bg-[#f0f5fc] p-3"><p className="text-xs font-semibold text-[#294c73]">Supplier / manufacturer-owned · Wholesale price</p><p className="mt-1 text-[11px] leading-5 text-[#526987]">Wholesale offers and MOQ tiers are created by suppliers or manufacturers under Supplier Offers and Manufacturer Bulk Offers—not in this screen.</p></div>
  </div>
  {!canPublish?<p className="mt-4 rounded-xl border border-[#ead9b5] bg-[#fff9e9] p-3 text-xs leading-5 text-[#806a43]">Your store can create and save offer drafts now. Customer-facing publishing is enabled when the store and retailer organisation are active.</p>:null}
  {error?<div role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{error}<button type="button" onClick={()=>void load()} className="ml-2 font-semibold underline">Retry</button></div>:null}
  <section className="mt-5 rounded-2xl border border-[#dbe0d7] bg-white p-5"><div className="flex items-center gap-2"><Tag className="h-5 w-5 text-[#315e45]"/><h2 className="font-semibold">Retailer-created customer prices</h2><span className="ml-auto text-xs text-[#718176]">{loading?"Loading…":skus.length+" SKUs"}</span></div>
   {loading?<p className="mt-4 text-sm text-[#718176]">Loading products and current offers…</p>:skus.length===0?<p className="mt-4 rounded-xl bg-[#f5f7f2] p-4 text-sm text-[#68736a]">No active SKUs are available yet. Add products in Product / Inventory, then record opening stock in the stock section.</p>:<div className="mt-4 divide-y divide-[#edf0e9]">{skus.map(sku=>{const product=productOf(sku),offer=offers.find(o=>o.sku_id===sku.id);return <article key={sku.id} className="grid gap-3 py-4 md:grid-cols-[1fr_150px_180px] md:items-center"><div className="min-w-0"><p className="text-sm font-semibold">{product?.title??"Product"}</p><p className="mt-1 text-xs text-[#718176]">{product?.brand_name??"Local / unbranded"} · {sku.pack_size_label??sku.sku_code} · MRP {money(sku.mrp_paise)}</p><p className="mt-1 text-[11px] text-[#718176]">Retailer price status: <strong className="capitalize">{offer?.status??"Not configured"}</strong>{offer?.available_for_sale?" · Live for sale":""}{offer&&sku.mrp_paise>Number(offer.selling_price_paise)?` · ${Math.round((1-Number(offer.selling_price_paise)/sku.mrp_paise)*100)}% below MRP`:""}</p></div><label className="text-[11px] font-semibold text-[#657469]">Selling price (₹)<input type="number" min="0" max="1000000" step="0.01" disabled={!canManage} value={prices[sku.id]??""} onChange={e=>setPrices(current=>({...current,[sku.id]:e.target.value}))} className="mt-1 w-full rounded-xl border border-[#d9ddd3] bg-white px-3 py-2.5 text-sm font-normal disabled:bg-[#f5f5f2]"/></label><div className="flex flex-wrap gap-2"><button type="button" disabled={!canManage||busy===sku.id} onClick={()=>void save(sku,false)} className="rounded-full border border-[#d8ddd3] px-3 py-2 text-xs font-semibold disabled:opacity-50">{busy===sku.id?"Saving…":"Save draft"}</button><button type="button" disabled={!canManage||!canPublish||busy===sku.id} onClick={()=>void save(sku,true)} className="inline-flex items-center gap-1 rounded-full bg-[#1d4837] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"><Upload className="h-3 w-3"/>Publish</button></div></article>;})}</div>}
  </section>
 </div></main>;
}
