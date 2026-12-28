import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, ArrowRight, Clock3, Gift, Sparkles, TicketPercent, Users, WalletCards } from "lucide-react";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { CustomerMobileNav } from "@/components/CustomerMobileNav";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type Store = { store_id:string; store_name:string };
type Product = { sku_id:string; title:string; brand:string|null; pack_size:string|null; quantity_unit:string; selling_price_paise:number; mrp_paise:number; image_path:string|null; can_order?:boolean };
type Campaign = { id:string; name:string; description:string|null; starts_at:string; ends_at:string };
type GroupCampaign = { id:string; title:string; description:string|null; starts_at:string; ends_at:string; stores?:{name?:string}|{name?:string}[]|null };
type Offer = Product & { storeId:string; storeName:string };
type Coupon = { coupon_id:string; code:string; title:string; description:string|null; discount_type:"percentage"|"fixed"; discount_value:number; max_discount_paise:number|null; minimum_order_paise:number; ends_at:string; campaign_id:string|null };
const money=(paise:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(Number(paise)/100);
const dateLabel=(value:string)=>new Date(value).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"});
const imageUrl=(path:string|null)=>path?getSupabaseClient().storage.from("product-media").getPublicUrl(path).data.publicUrl:null;

export default function CustomerOffers(){
 const {user}=useOptionalSupabaseAuth();
 const [products,setProducts]=useState<Offer[]>([]);
 const [campaigns,setCampaigns]=useState<Campaign[]>([]);
 const [groups,setGroups]=useState<Array<GroupCampaign&{storeName:string}>>([]);
 const [coupons,setCoupons]=useState<Coupon[]>([]);
 const [couponAddress,setCouponAddress]=useState("");
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [filter,setFilter]=useState<"all"|"products"|"campaigns">("all");
 const [busy,setBusy]=useState<string|null>(null);
 useEffect(()=>{
  let active=true;
  const load=async()=>{
   setLoading(true);setError("");
   const db=getSupabaseClient();const now=new Date().toISOString();
   const [storesResult,campaignResult,groupResult]=await Promise.all([
    db.rpc("get_lokli_marketplace_stores_v2"),
    db.rpc("get_lokli_customer_platform_campaigns"),
    db.from("market_group_buy_campaigns").select("id,title,description,starts_at,ends_at,stores(name)").eq("status","active").lte("starts_at",now).gt("ends_at",now).order("ends_at",{ascending:true}).limit(20)
   ]);
   if(!active)return;
   if(user){
    const addressResult=await db.from("customer_addresses").select("id,label,is_default").eq("user_id",user.id).order("is_default",{ascending:false}).order("created_at",{ascending:false}).limit(1);
    if(!active)return;
    const selectedAddress=addressResult.data?.[0] as {id:string;label:string;is_default:boolean}|undefined;
    setCouponAddress(selectedAddress?.label??"No saved address");
    const couponResult=await db.rpc("get_lokli_customer_available_coupons",{p_address_id:selectedAddress?.id??null});
    if(!active)return;
    if(couponResult.error)setError("Coupon list abhi load nahi ho paayi. Checkout par code manually apply kar sakte hain.");
    else setCoupons((couponResult.data??[]) as Coupon[]);
   }else setCoupons([]);
   const liveCampaigns=(campaignResult.data??[]) as Campaign[];
   setCampaigns(campaignResult.error?[]:liveCampaigns.filter(c=>new Date(c.starts_at).getTime()<=Date.now()&&new Date(c.ends_at).getTime()>Date.now()));
   setGroups(((groupResult.data??[]) as GroupCampaign[]).map(c=>({...c,storeName:Array.isArray(c.stores)?c.stores[0]?.name??"Local mart":c.stores?.name??"Local mart"})));
   const stores=(storesResult.data??[]) as Store[];
   const results=await Promise.all(stores.slice(0,30).map(async store=>{const r=await db.rpc("get_lokli_marketplace_store_catalog_v2",{p_store_id:store.store_id});return {store,rows:r.error?[]:(r.data??[]) as Product[]};}));
   if(!active)return;
   const offers=results.flatMap(({store,rows})=>rows.filter(p=>Number(p.mrp_paise)>Number(p.selling_price_paise)&&p.can_order!==false).map(p=>({...p,storeId:store.store_id,storeName:store.store_name})));
   offers.sort((a,b)=>(Number(b.mrp_paise)-Number(b.selling_price_paise))/Math.max(1,Number(b.mrp_paise))-(Number(a.mrp_paise)-Number(a.selling_price_paise))/Math.max(1,Number(a.mrp_paise)));
   setProducts(offers);
   if(storesResult.error||campaignResult.error||groupResult.error)setError("Kuch offer sections abhi load nahi ho paaye. Jo live data mila hai woh neeche dikh raha hai.");
   setLoading(false);
  };
  void load().catch(()=>{if(active){setError("Offers load nahi ho paaye. Please refresh karein.");setLoading(false);}});
  return()=>{active=false;};
 },[user?.id]);
 const visibleProducts=useMemo(()=>products.filter(p=>filter==="all"||filter==="products"),[products,filter]);
 const showCampaigns=filter==="all"||filter==="campaigns";
 const exploreCampaign=async(id:string)=>{
  if(busy)return;setBusy(id);
  try{if(user){const {error:trackError}=await getSupabaseClient().rpc("track_lokli_platform_campaign_event",{p_campaign_id:id,p_event_type:"click"});if(trackError)throw trackError;}
   try{sessionStorage.setItem("lokli.campaign.attribution",id);}catch{/* optional */}
   window.location.assign("/customer");
  }catch{setBusy(null);}
 };
 return <div className="min-h-screen bg-[linear-gradient(180deg,#fbf9ff_0%,#f6f2ff_48%,#fff8ef_100%)] pb-28 text-[#24134f] sm:pb-8">
  <PlatformTopbar role="customer" mode="dark"/>
  <main className="mx-auto max-w-[1100px] px-3 pt-4 sm:px-7 sm:pt-6">
   <header className="mb-4 flex items-center gap-3"><Link href="/customer" aria-label="Back to shopping home" className="grid h-10 w-10 place-items-center rounded-full border border-[#e5dcf8] bg-white text-[#5424a5]"><ArrowLeft className="h-4 w-4"/></Link><div className="min-w-0 flex-1"><p className="text-[9px] font-black uppercase tracking-[.16em] text-[#9461c4]">Local savings, clearly shown</p><h1 className="text-2xl font-black tracking-tight text-[#29164f]">Offers & deals</h1></div><Link href="/customer/loyalty" className="inline-flex items-center gap-1.5 rounded-full bg-[#effbdc] px-3 py-2 text-[10px] font-extrabold text-[#4f7a20]"><WalletCards className="h-3.5 w-3.5"/> Rewards</Link></header>
   <section className="mb-4 rounded-[26px] bg-gradient-to-br from-[#281078] via-[#6120b5] to-[#8b2b9d] p-5 text-white shadow-[0_16px_38px_rgba(64,25,153,.16)] sm:p-7"><div className="flex items-start gap-3"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#ff8a24]"><TicketPercent className="h-6 w-6"/></span><div><p className="text-[9px] font-extrabold uppercase tracking-[.17em] text-[#d9ff73]">Aapke local marts ke live offers</p><h2 className="mt-1 text-xl font-black sm:text-2xl">Asli price. Asli availability.</h2><p className="mt-1 max-w-xl text-xs leading-5 text-white/80">Sirf published store prices aur active campaigns. Expired campaigns aur unavailable products yahan nahi dikhaye jaate.</p></div></div></section>
   <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter offers">{([{value:"all",label:"Sabhi offers"},{value:"products",label:"Product deals"},{value:"campaigns",label:"Campaigns"}] as const).map(item=><button key={item.value} type="button" onClick={()=>setFilter(item.value)} aria-pressed={filter===item.value} className={`rounded-full px-4 py-2.5 text-[10px] font-extrabold transition ${filter===item.value?"bg-[#5420b5] text-white shadow-md":"border border-[#e5dcf8] bg-white text-[#675b7d]"}`}>{item.label}</button>)}</div>
   {error?<p role="status" className="mb-3 rounded-xl border border-[#f0d4b8] bg-[#fff6eb] p-3 text-xs text-[#8a541d]">{error}</p>:null}
   {loading?<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({length:6}).map((_,i)=><div key={i} className="h-52 animate-pulse rounded-2xl bg-white/80"/>)}</div>:null}
   <section className="mb-6 rounded-[24px] border border-[#e7def7] bg-white p-4 shadow-[0_8px_24px_rgba(49,30,100,.05)] sm:p-5">
    <div className="flex items-start justify-between gap-3"><div><p className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#8a58bf]">Verified coupon codes</p><h2 className="mt-1 text-lg font-black text-[#2b1b4a]">Coupons for you</h2><p className="mt-1 text-[10px] text-[#81758f]">{user?(`Eligibility checked for ${couponAddress||"your account"}.`):"Sign in to see coupons eligible for your account."}</p></div><TicketPercent className="h-6 w-6 text-[#8a58bf]"/></div>
    {!user?<Link href="/auth" className="mt-3 inline-flex rounded-full bg-[#5420b5] px-4 py-2.5 text-[10px] font-extrabold text-white">Sign in to view coupons</Link>:coupons.length===0?<p className="mt-3 rounded-xl bg-[#faf8ff] p-3 text-xs text-[#81758f]">No eligible active coupons right now. New coupons will appear here when Lokli publishes them for your account.</p>:<div className="mt-3 grid gap-2 sm:grid-cols-2">{coupons.map(c=> <article key={c.coupon_id} className="rounded-2xl border border-dashed border-[#d9c9f0] bg-[#fbf8ff] p-3"><div className="flex items-center justify-between gap-2"><span className="rounded-md bg-[#eee5ff] px-2 py-1 text-[10px] font-black tracking-wider text-[#5c2aa5]">{c.code}</span><span className="text-[9px] font-bold text-[#a05b91]">{c.discount_type==="percentage"?(`${Number(c.discount_value)}% OFF`):(`${money(Math.round(Number(c.discount_value)*100))} OFF`)}</span></div><h3 className="mt-2 text-sm font-black text-[#2b1b4a]">{c.title}</h3>{c.description?<p className="mt-1 text-[10px] leading-4 text-[#81758f]">{c.description}</p>:null}<p className="mt-2 text-[9px] text-[#7d718e]">Min. order {money(Number(c.minimum_order_paise))}{c.max_discount_paise!=null?(` · Max saving ${money(Number(c.max_discount_paise))}`):""}</p><p className="mt-1 text-[9px] font-semibold text-[#8a6b43]">Valid till {dateLabel(c.ends_at)}</p><button type="button" onClick={()=>{try{sessionStorage.setItem("lokli.customer.coupon",c.code);window.location.assign("/customer/checkout");}catch{setError("Coupon code save nahi ho paaya. Checkout par code manually enter karein.");}}} className="mt-3 w-full rounded-xl bg-[#5420b5] px-3 py-2.5 text-[10px] font-extrabold text-white">Use at checkout</button></article>)}</div>}
   </section>
   {!loading&&showCampaigns?<section className="mb-6"><div className="mb-3 flex items-end justify-between"><div><p className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#9c5a9b]">Lokli & neighbourhood</p><h2 className="text-lg font-black text-[#2b1b4a]">Active campaigns</h2></div><span className="rounded-full bg-[#f0eaff] px-3 py-1.5 text-[9px] font-bold text-[#6532b6]">{campaigns.length+groups.length} live</span></div>
    {campaigns.length+groups.length===0?<p className="rounded-2xl border border-dashed border-[#dfd4f0] bg-white p-5 text-xs text-[#81758f]">Abhi koi active campaign nahi hai. Nayi campaign publish hote hi yahan dikhegi.</p>:<div className="grid gap-3 sm:grid-cols-2">
     {campaigns.map(c=><article key={c.id} className="rounded-2xl border border-[#e6def7] bg-white p-4 shadow-[0_7px_22px_rgba(49,30,100,.05)]"><div className="flex items-center gap-2 text-[#7a36d6]"><Sparkles className="h-4 w-4"/><span className="text-[9px] font-black uppercase tracking-wide">Lokli campaign</span></div><h3 className="mt-2 text-sm font-black text-[#2b1b4a]">{c.name}</h3>{c.description?<p className="mt-1 text-xs leading-5 text-[#81758f]">{c.description}</p>:null}<p className="mt-3 flex items-center gap-1.5 text-[10px] font-semibold text-[#8a6b43]"><Clock3 className="h-3.5 w-3.5"/> Ends {dateLabel(c.ends_at)}</p><button type="button" disabled={busy===c.id} onClick={()=>void exploreCampaign(c.id)} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#5420b5] px-4 py-2 text-[10px] font-extrabold text-white disabled:opacity-50">Explore <ArrowRight className="h-3 w-3"/></button></article>)}
     {groups.map(c=><article key={c.id} className="rounded-2xl border border-[#f3dfc8] bg-gradient-to-br from-white to-[#fff5e9] p-4"><div className="flex items-center gap-2 text-[#c16b20]"><Users className="h-4 w-4"/><span className="text-[9px] font-black uppercase tracking-wide">Mart group deal · {c.storeName}</span></div><h3 className="mt-2 text-sm font-black text-[#2b1b4a]">{c.title}</h3>{c.description?<p className="mt-1 text-xs leading-5 text-[#81758f]">{c.description}</p>:null}<p className="mt-3 flex items-center gap-1.5 text-[10px] font-semibold text-[#8a6b43]"><Clock3 className="h-3.5 w-3.5"/> Ends {dateLabel(c.ends_at)}</p><Link href="/customer/group-buying" className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#ff8a24] px-4 py-2 text-[10px] font-extrabold text-white">View group deal <ArrowRight className="h-3 w-3"/></Link></article>)}
    </div>}
   </section>:null}
   {!loading&&filter!=="campaigns"?<section><div className="mb-3 flex items-end justify-between"><div><p className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#9c5a9b]">Store price reductions</p><h2 className="text-lg font-black text-[#2b1b4a]">Product deals</h2><p className="mt-0.5 text-[10px] text-[#81758f]">Discount is calculated from the mart's listed MRP and selling price.</p></div><span className="rounded-full bg-[#effbdc] px-3 py-1.5 text-[9px] font-bold text-[#4f7a20]">{visibleProducts.length} products</span></div>
    {visibleProducts.length===0?<p className="rounded-2xl border border-dashed border-[#dfd4f0] bg-white p-5 text-xs text-[#81758f]">No discounted products are live right now. Check again later.</p>:<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{visibleProducts.map(p=>{const discount=Math.round((Number(p.mrp_paise)-Number(p.selling_price_paise))/Number(p.mrp_paise)*100);const image=imageUrl(p.image_path);return <article key={p.sku_id+p.storeId} className="overflow-hidden rounded-[20px] border border-[#e8e1f3] bg-white shadow-[0_7px_22px_rgba(49,30,100,.05)]"><div className="relative grid h-32 place-items-center bg-[#f5f0ff]">{image?<img src={image} alt={p.title} loading="lazy" className="h-full w-full object-contain p-3"/>:<Gift className="h-8 w-8 text-[#9674c4]"/>}<span className="absolute left-2 top-2 rounded-full bg-[#e92c83] px-2 py-1 text-[9px] font-black text-white">{discount}% OFF</span></div><div className="p-3"><p className="truncate text-[9px] font-bold uppercase tracking-wide text-[#8b809c]">{p.brand||p.storeName}</p><h3 className="mt-1 line-clamp-2 min-h-9 text-[11px] font-extrabold leading-4 text-[#2b1b4a]">{p.title}</h3><p className="mt-1 text-[9px] text-[#897f98]">{p.pack_size||"Standard pack"} · {p.quantity_unit}</p><div className="mt-2 flex items-baseline gap-1.5"><strong className="text-sm text-[#2b1b4a]">{money(p.selling_price_paise)}</strong><span className="text-[9px] text-[#9ba3b1] line-through">{money(p.mrp_paise)}</span></div><p className="mt-1 truncate text-[9px] text-[#81758f]">{p.storeName}</p><Link href="/customer" className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-xl bg-[#5420b5] px-2 py-2.5 text-[10px] font-extrabold text-white">Shop this deal <ArrowRight className="h-3 w-3"/></Link></div></article>})}</div>}
   </section>:null}
   <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dfecc9] bg-[#f5ffe9] p-4"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#dff4bf] text-[#4f7a20]"><WalletCards className="h-5 w-5"/></span><div><h2 className="text-sm font-black text-[#2b4a1b]">Your rewards & loyalty points</h2><p className="mt-0.5 text-[10px] text-[#66804f]">Apne wallet aur store loyalty points ka live balance dekhein.</p></div></div><Link href="/customer/loyalty" className="rounded-full bg-[#5b842c] px-4 py-2.5 text-[10px] font-extrabold text-white">View rewards</Link></section>
   <div className="mt-5 flex justify-center"><Link href="/customer" className="text-xs font-bold text-[#6336a3]">Back to shopping</Link></div>
  </main>
  <CustomerMobileNav active="offers"/>
 </div>;
}
