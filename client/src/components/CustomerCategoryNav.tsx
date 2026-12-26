import { useEffect, useState } from "react";
import { ArrowRight, Grid2X2 } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

const categoryLooks = [
 { shell: "bg-[#fff0d8] border-[#ffe1ad]", icon: "bg-[#ffcf75]", text: "text-[#8c4b08]" },
 { shell: "bg-[#e8f7ee] border-[#ccebd8]", icon: "bg-[#a8e2bb]", text: "text-[#246642]" },
 { shell: "bg-[#f1eaff] border-[#e1d2ff]", icon: "bg-[#d2baff]", text: "text-[#6336a3]" },
 { shell: "bg-[#e8f4ff] border-[#cfe6ff]", icon: "bg-[#acd7ff]", text: "text-[#235b91]" },
 { shell: "bg-[#fff0f2] border-[#ffd8df]", icon: "bg-[#ffbdca]", text: "text-[#9d3c59]" },
 { shell: "bg-[#f4f4df] border-[#e8e8bd]", icon: "bg-[#dddd91]", text: "text-[#66651e]" },
];
const categoryEmoji = (category: string) => {
 const value = category.toLowerCase();
 if (/fruit|vegetable|fresh|produce/.test(value)) return "🥬";
 if (/dairy|milk|cheese|paneer|curd/.test(value)) return "🥛";
 if (/bakery|bread|cake|biscuit/.test(value)) return "🍞";
 if (/snack|namkeen|chips|chocolate/.test(value)) return "🍿";
 if (/drink|beverage|juice|water|soft/.test(value)) return "🥤";
 if (/personal|beauty|care|hygiene/.test(value)) return "🧴";
 if (/clean|home|household/.test(value)) return "🧹";
 if (/grain|atta|rice|flour|pulse|dal/.test(value)) return "🌾";
 if (/oil|masala|spice|grocery/.test(value)) return "🛒";
 return "✨";
};

export function CustomerCategoryNav(){
 const [categories,setCategories]=useState<string[]>([]);
 useEffect(()=>{let active=true;void getSupabaseClient().rpc("get_lokli_customer_all_retailer_products_v1").then(({data,error})=>{if(!active||error)return;const rows=(data??[]) as Array<{category:string|null}>;const values=rows.map(row=>String(row.category??"").trim()).filter((value):value is string=>Boolean(value));setCategories(Array.from(new Set<string>(values)).sort((a,b)=>a.localeCompare(b)));});return()=>{active=false;};},[]);
 const openCategory=(category:string)=>{if(category==="All"){window.location.href="/customer#lokli-deals";return;}window.location.href="/customer?category="+encodeURIComponent(category)+"#shop-local";};
 const items=["All",...categories];
 return <section aria-label="Shop by category" className="mb-5">
  <div className="mb-3 flex items-end justify-between gap-2">
   <div><p className="text-[9px] font-extrabold uppercase tracking-[.16em] text-[#a05b91]">A little of everything</p><h2 className="text-lg font-black tracking-tight text-[#2b1b3a]">Shop by category</h2><p className="mt-0.5 text-[10px] text-[#897b91]">Your everyday picks, one tap away</p></div>
   <span className="rounded-full bg-[#f4e9fb] px-3 py-1.5 text-[9px] font-extrabold text-[#75469b]">{categories.length} categories</span>
  </div>
  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
   {items.map((category,index)=>{
    const look=categoryLooks[index===0?2:(index-1)%categoryLooks.length];
    return <button key={category} type="button" onClick={()=>openCategory(category)} className={`group flex min-h-[104px] min-w-0 flex-col items-center justify-center gap-2 rounded-[20px] border p-2 text-center shadow-[0_4px_14px_rgba(61,35,79,.035)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_10px_22px_rgba(61,35,79,.10)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b55cb] ${look.shell}`}>
     <span className={`grid h-12 w-12 place-items-center rounded-2xl text-[25px] shadow-sm transition group-hover:scale-105 ${look.icon}`}>{index===0?<Grid2X2 className="h-5 w-5 text-[#6336a3]"/>:categoryEmoji(category)}</span>
     <span className={`line-clamp-2 text-[10px] font-extrabold leading-4 ${look.text}`}>{index===0?"All products":category}</span>
    </button>;
   })}
  </div>
  <div className="mt-2 flex items-center justify-end"><button type="button" onClick={()=>openCategory("All")} className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#75469b] transition hover:text-[#4e2485]">Browse everything <ArrowRight className="h-3 w-3"/></button></div>
 </section>;
}
