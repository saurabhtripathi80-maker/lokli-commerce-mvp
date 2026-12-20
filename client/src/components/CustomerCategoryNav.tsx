import { useEffect, useState } from "react";
import { ArrowRight, Grid2X2 } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

export function CustomerCategoryNav(){
 const [categories,setCategories]=useState<string[]>([]);
 useEffect(()=>{let active=true;void getSupabaseClient().rpc("get_lokli_customer_all_retailer_products_v1").then(({data,error})=>{if(!active||error)return;const rows=(data??[]) as Array<{category:string|null}>;const values=rows.map(row=>String(row.category??"").trim()).filter((value):value is string=>Boolean(value));setCategories(Array.from(new Set<string>(values)).sort((a,b)=>a.localeCompare(b)));});return()=>{active=false;};},[]);
 const openCategory=(category:string)=>{if(category==="All"){window.location.href="/customer#lokli-deals";return;}window.location.href="/customer?category="+encodeURIComponent(category)+"#shop-local";};
 return <section aria-label="Shop by category" className="mb-4"><div className="mb-2 flex items-center justify-between"><div><p className="text-[9px] font-extrabold uppercase tracking-[.16em] text-[#8b7ac5]">Explore Lokli</p><h2 className="text-base font-black tracking-tight text-[#241b3d]">Shop by category</h2></div><span className="text-[10px] font-semibold text-[#8b8798]">{categories.length} categories</span></div><div className="flex gap-2 overflow-x-auto pb-1">{["All",...categories].map((category,index)=><button key={category} type="button" onClick={()=>openCategory(category)} className={index===0?"inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#5420a5] px-4 py-2.5 text-[11px] font-extrabold text-white shadow-sm":"shrink-0 rounded-full border border-[#e8e0f6] bg-white px-4 py-2.5 text-[11px] font-bold text-[#55466f] transition hover:border-[#a98cdb] hover:bg-[#f5f0ff]"}>{index===0?<><Grid2X2 className="h-3.5 w-3.5"/>All<ArrowRight className="h-3 w-3"/></>:category}</button>)}</div></section>;
}
