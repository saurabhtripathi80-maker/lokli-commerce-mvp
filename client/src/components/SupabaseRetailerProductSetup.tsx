import React,{useCallback,useEffect,useState} from "react";
import {Boxes,PackagePlus,Plus,RefreshCw} from "lucide-react";
import {toast} from "sonner";
import {getSupabaseClient} from "@/lib/supabase";
import {AddRetailerStoreProductDialog} from "@/components/AddRetailerStoreProductDialog";

type StoreProduct={id:string;title:string;brand_name:string|null;category_id:string|null;created_at:string};

export function SupabaseRetailerProductSetup({storeId,storeName}:{storeId:string;storeName:string}){
 const [products,setProducts]=useState<StoreProduct[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [open,setOpen]=useState(false);
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const {data,error:queryError}=await getSupabaseClient().from("products")
    .select("id,title,brand_name,category_id,created_at")
    .eq("owner_store_id",storeId).eq("status","active")
    .order("created_at",{ascending:false}).limit(500);
   if(queryError)throw queryError;
   setProducts((data??[]) as StoreProduct[]);
  }catch(e){
   const message=e instanceof Error?e.message:"Could not load this store's product catalogue.";
   setError(message);toast.error("Could not load your product catalogue.");
  }finally{setLoading(false);}
 },[storeId]);
 useEffect(()=>{void load();},[load]);
 return <section className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-5 sm:p-6">
  <AddRetailerStoreProductDialog storeId={storeId} open={open} onClose={()=>setOpen(false)} onCreated={()=>void load()}/>
  <div className="flex flex-wrap items-center justify-between gap-3">
   <div className="flex items-start gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#edf4ec]"><Boxes className="h-5 w-5 text-[#315b42]"/></span><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#6d836f]">Pre-activation setup</p><h2 className="mt-1 text-xl font-semibold">Product catalogue</h2><p className="mt-1 text-sm text-[#68736a]">{storeName} · Add store-owned products before activation.</p></div></div>
   <div className="flex gap-2"><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] px-3 py-2 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button><button type="button" onClick={()=>setOpen(true)} className="inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white"><Plus className="h-3.5 w-3.5"/>Add product / SKU</button></div>
  </div>
  <p className="mt-4 rounded-xl bg-[#f5f7f2] p-3 text-xs leading-5 text-[#68736a]">This setup area only manages the product catalogue. POS, stock inward, sales, customer orders, payments and customer visibility remain locked until the store is activated.</p>
  {error?<div role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><p>{error}</p><button type="button" onClick={()=>void load()} className="mt-2 font-semibold underline">Retry</button></div>:null}
  <div className="mt-4 flex items-center justify-between"><h3 className="text-sm font-semibold">Saved products</h3><span className="rounded-full bg-[#edf4ec] px-3 py-1 text-xs font-semibold text-[#315b42]">{loading?"Loading…":products.length+" products"}</span></div>
  {loading?<p className="mt-3 text-sm text-[#718176]">Loading store catalogue…</p>:products.length===0?<div className="mt-3 rounded-xl border border-dashed border-[#d8ddd3] p-5 text-center"><PackagePlus className="mx-auto h-7 w-7 text-[#718176]"/><p className="mt-2 text-sm font-semibold">No products added yet</p><p className="mt-1 text-xs text-[#718176]">Add your first product. It will be saved permanently to this store.</p></div>:<ul className="mt-3 divide-y divide-[#edf0e9]">{products.map(product=><li key={product.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{product.title}</p><p className="mt-0.5 text-xs text-[#718176]">{product.brand_name||"Local / unbranded product"}</p></div><span className="shrink-0 text-[11px] text-[#718176]">Saved</span></li>)}</ul>}
 </section>;
}
