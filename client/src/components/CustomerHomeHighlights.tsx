import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Clock3, Flame, Gift, Minus, Plus, ShoppingBag, Sparkles, Users } from "lucide-react";
import { toast } from "sonner";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type StoreRow = { store_id:string; store_name:string; area?:string|null; city?:string|null; postal_code?:string|null };
type ProductRow = { sku_id:string; title:string; brand:string|null; pack_size:string|null; quantity_unit:string; selling_price_paise:number; mrp_paise:number; image_path:string|null; offer_created_at:string; can_order?:boolean };
type Campaign = { id:string; store_id:string; title:string; description:string|null; starts_at:string; ends_at:string; created_at:string; stores?:{name?:string;locality?:string|null;city?:string|null;postal_code?:string|null}|{name?:string;locality?:string|null;city?:string|null;postal_code?:string|null}[] };
type CampaignItem = { campaign_id:string; discount_percent:number };
type PlatformCampaignCard = {id:string;name:string;description:string|null;campaign_type:string;starts_at:string;ends_at:string};
type DealCard = Campaign & { storeName:string; maxDiscount:number; itemCount:number };

const money=(paise:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(Number(paise)/100);
const imageUrl=(path:string|null)=>path?getSupabaseClient().storage.from("product-media").getPublicUrl(path).data.publicUrl:null;

export function CustomerHomeHighlights({preferredLocation=null}:{preferredLocation?:{locality:string;city:string;postalCode:string}|null}){
 const { user } = useOptionalSupabaseAuth();
 const [deals,setDeals]=useState<DealCard[]>([]);
 const [offers,setOffers]=useState<Array<ProductRow&{storeName:string;storeId:string}>>([]);
 const [platformCampaigns,setPlatformCampaigns]=useState<PlatformCampaignCard[]>([]);
 const [loading,setLoading]=useState(true);
 const [failed,setFailed]=useState(false);
 const [quantityOffer,setQuantityOffer]=useState<(ProductRow&{storeName:string;storeId:string})|null>(null);
 const [selectedQuantity,setSelectedQuantity]=useState("1");
 const [cartCount,setCartCount]=useState(0);
 const [addingSku,setAddingSku]=useState<string|null>(null);

 useEffect(()=>{
  let active=true;
  const loadCartCount=async()=>{
   if(!user){setCartCount(0);return;}
   try{
    const db=getSupabaseClient();
    const {data:cart,error:cartError}=await db.from("carts").select("id").eq("customer_id",user.id).eq("status","active").maybeSingle();
    if(!active)return;
    if(cartError)throw cartError;
    if(!cart){setCartCount(0);return;}
    const {data,error}=await db.from("cart_items").select("quantity").eq("cart_id",cart.id);
    if(!active)return;
    if(error)throw error;
    setCartCount((data??[]).reduce((sum,item)=>sum+Number(item.quantity),0));
   }catch{if(active)setCartCount(0);}
  };
  void loadCartCount();
  const onCartUpdated=()=>void loadCartCount();
  window.addEventListener("lokli:cart-updated",onCartUpdated);
  return()=>{active=false;window.removeEventListener("lokli:cart-updated",onCartUpdated);};
 },[user]);

 const addOfferToCart=async(offer:ProductRow&{storeName:string;storeId:string},quantity:number)=>{
  if(!user){toast.error("Sign in to add products to your live cart.");return;}
  if(offer.can_order===false){toast.info("This product is not available to order yet.");return;}
  if(addingSku)return;
  setAddingSku(offer.sku_id);
  try{
   const {data,error}=await getSupabaseClient().rpc("add_lokli_cart_item",{p_store_id:offer.storeId,p_sku_id:offer.sku_id,p_quantity:quantity});
   if(error)throw error;
   const result=data as {item_quantity_total?:number}|null;
   setCartCount(Number(result?.item_quantity_total??cartCount+quantity));
   window.dispatchEvent(new Event("lokli:cart-updated"));
   setQuantityOffer(null);
   toast.success(`${quantity} × ${offer.title} added to your live cart.`);
  }catch(error){
   const message=error instanceof Error?error.message:"This product could not be added to your cart. Please try again.";
   toast.error(message);
  }finally{setAddingSku(null);}
 };

 useEffect(()=>{
  let active=true;
  const load=async()=>{
   setLoading(true);setFailed(false);
   const db=getSupabaseClient();
   const now=new Date().toISOString();
   const [storeResult,campaignResult,platformCampaignResult]=await Promise.all([
    db.rpc("get_lokli_marketplace_stores_v2"),
    db.from("market_group_buy_campaigns").select("id,store_id,title,description,starts_at,ends_at,created_at,stores(name,locality,city,postal_code)").eq("status","active").lte("starts_at",now).gt("ends_at",now).order("created_at",{ascending:false}).limit(6),
    db.rpc("get_lokli_customer_platform_campaigns")
   ]);
   if(!active)return;
   if(campaignResult.error||storeResult.error){setFailed(true);}
   setPlatformCampaigns(platformCampaignResult.error?[]:(platformCampaignResult.data??[]) as PlatformCampaignCard[]);
   const campaigns=(campaignResult.data??[]) as Campaign[];
   const locationScore=(row:{locality?:string|null;city?:string|null;postal_code?:string|null})=>{
    if(!preferredLocation)return 0;
    const pin=preferredLocation.postalCode.replace(/\D/g,"");
    const area=preferredLocation.locality.trim().toLowerCase();
    const city=preferredLocation.city.trim().toLowerCase();
    const rowPin=(row.postal_code??"").replace(/\D/g,"");
    const rowArea=(row.locality??"").trim().toLowerCase();
    const rowCity=(row.city??"").trim().toLowerCase();
    if(pin&&rowPin&&pin===rowPin)return 0;
    if(area&&rowArea===area)return 1;
    if(area&&rowArea&&(rowArea.includes(area)||area.includes(rowArea)))return 2;
    if(city&&rowCity===city)return 3;
    if(city&&rowCity&&(rowCity.includes(city)||city.includes(rowCity)))return 4;
    return 5;
   };
   const storeRows=((storeResult.data??[]) as StoreRow[]).sort((a,b)=>locationScore({locality:a.area,city:a.city,postal_code:a.postal_code})-locationScore({locality:b.area,city:b.city,postal_code:b.postal_code}));
   const rankedCampaigns=[...campaigns].sort((a,b)=>{
    const sa=Array.isArray(a.stores)?a.stores[0]:a.stores;
    const sb=Array.isArray(b.stores)?b.stores[0]:b.stores;
    return locationScore(sa??{})-locationScore(sb??{})||new Date(b.created_at).getTime()-new Date(a.created_at).getTime();
   });
   if(campaigns.length){
    const itemResult=await db.from("market_group_buy_items").select("campaign_id,discount_percent").in("campaign_id",campaigns.map(c=>c.id));
    if(!active)return;
    if(itemResult.error)setFailed(true);
    const itemMap=new Map<string,{max:number;count:number}>();
    for(const item of (itemResult.data??[]) as CampaignItem[]){const value=itemMap.get(item.campaign_id)??{max:0,count:0};value.max=Math.max(value.max,Number(item.discount_percent));value.count+=1;itemMap.set(item.campaign_id,value);}
    setDeals(rankedCampaigns.filter(c=>itemMap.has(c.id)).map(c=>{const summary=itemMap.get(c.id)!;const name=Array.isArray(c.stores)?c.stores[0]?.name??"Local mart":c.stores?.name??"Local mart";return {...c,storeName:name,maxDiscount:summary.max,itemCount:summary.count};}));
   }else setDeals([]);
   const storeSlice=storeRows.slice(0,12);
   const catalogResults=await Promise.all(storeSlice.map(async store=>{
    try {
     const result=await db.rpc("get_lokli_marketplace_store_catalog_v2",{p_store_id:store.store_id});
     return {store,data:result.error?[] as ProductRow[]:(result.data??[]) as ProductRow[],error:result.error};
    } catch(error) {
     return {store,data:[] as ProductRow[],error};
    }
   }));
   if(!active)return;
   if(catalogResults.some(result=>Boolean(result.error)))setFailed(true);
   const liveOffers=catalogResults.flatMap(({store,data})=>data.filter(p=>Number(p.mrp_paise)>Number(p.selling_price_paise)).map(p=>({...p,storeName:store.store_name,storeId:store.store_id})));
   liveOffers.sort((a,b)=>{const da=Number(a.mrp_paise)>0?(Number(a.mrp_paise)-Number(a.selling_price_paise))/Number(a.mrp_paise):0;const db=Number(b.mrp_paise)>0?(Number(b.mrp_paise)-Number(b.selling_price_paise))/Number(b.mrp_paise):0;return db-da||new Date(b.offer_created_at).getTime()-new Date(a.offer_created_at).getTime();});
   setOffers(liveOffers.slice(0,8));
   setLoading(false);
  };
  void load().catch(()=>{if(active){setFailed(true);setLoading(false);}});
  return()=>{active=false;};
 },[preferredLocation?.locality,preferredLocation?.city,preferredLocation?.postalCode]);

 const featuredDeal=deals[0];
 const extraDeals=useMemo(()=>deals.slice(1,4),[deals]);
 return <div className="mt-5 space-y-4">
  {platformCampaigns.length>0?<section aria-label="Lokli platform campaigns" className="overflow-hidden rounded-[26px] border border-[#e7e1ff] bg-gradient-to-r from-[#fff7fc] via-white to-[#f1efff] p-4 sm:p-5"><div className="flex items-center justify-between gap-2"><div><p className="text-[9px] font-extrabold uppercase tracking-[.16em] text-[#7a36d6]">Lokli campaigns</p><h2 className="mt-1 text-lg font-black text-[#202c46]">Offers picked for you</h2></div><span className="rounded-full bg-[#eee8ff] px-2.5 py-1 text-[9px] font-bold text-[#6745b8]">Limited time</span></div><div className="mt-3 grid gap-2 sm:grid-cols-2">{platformCampaigns.map(campaign=><Link key={campaign.id} href="#shop-local" onClick={()=>{try{sessionStorage.setItem("lokli.campaign.attribution",campaign.id);}catch{/* optional */}void (async()=>{const db=getSupabaseClient();const {data}=await db.auth.getSession();if(data.session?.user)await db.rpc("track_lokli_platform_campaign_event",{p_campaign_id:campaign.id,p_event_type:"click"});})().catch(()=>undefined);}} className="rounded-2xl border border-[#e8e3f5] bg-white p-3 transition hover:-translate-y-0.5 hover:shadow-md"><p className="text-xs font-extrabold text-[#202c46]">{campaign.name}</p>{campaign.description?<p className="mt-1 line-clamp-2 text-[10px] text-[#77839a]">{campaign.description}</p>:null}<p className="mt-2 text-[9px] font-bold text-[#7a36d6]">Explore campaign · Ends {new Date(campaign.ends_at).toLocaleDateString("en-IN")}</p></Link>)}</div></section>:null}
  <section aria-labelledby="lokli-group-buying-heading" className="relative isolate overflow-hidden rounded-[28px] bg-gradient-to-br from-[#5011bd] via-[#7116d2] to-[#211064] p-5 text-white shadow-[0_18px_50px_rgba(39,27,75,.16)] sm:rounded-[32px] sm:p-7">
   <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[#ff4fbd]/40 blur-3xl"/>
   <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-[35%] h-52 w-52 rounded-full bg-[#c8ff3d]/25 blur-3xl"/>
   <div className="relative grid gap-5 lg:grid-cols-[1fr_auto] lg:items-center">
    <div>
     <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-[.16em] text-[#e2ff76]"><Users className="h-3.5 w-3.5"/> Community savings</div>
     <h2 id="lokli-group-buying-heading" className="mt-3 text-2xl font-black tracking-[-.045em] sm:text-3xl">More together. <span className="text-[#c9ff83]">Pay less.</span></h2>
     <p className="mt-1.5 max-w-xl text-xs leading-5 text-[#d0c9e3]">Join a neighbourhood mart deal and book your essentials at a special group price.</p>
    </div>
    <Link href="/customer/group-buying" className="inline-flex items-center justify-center gap-2 rounded-full bg-[#c8ff3d] px-5 py-3 text-xs font-extrabold text-[#21104f] transition hover:-translate-y-0.5 hover:bg-[#dcffa8]">Explore group deals <ArrowRight className="h-4 w-4"/></Link>
   </div>
   {loading?<div className="relative mt-5 h-28 animate-pulse rounded-2xl bg-white/10"/>:featuredDeal?<div className="relative mt-5 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
    <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-[#c8ff3d] px-2.5 py-1 text-[9px] font-black text-[#21104f]">LIVE GROUP DEAL</span><span className="text-[10px] text-[#d4cde5]">{featuredDeal.storeName}</span></div><p className="mt-2 text-lg font-extrabold tracking-tight">{featuredDeal.title}</p>{featuredDeal.description?<p className="mt-1 line-clamp-2 text-[11px] text-[#d0c9e3]">{featuredDeal.description}</p>:null}<div className="mt-3 flex flex-wrap gap-3 text-[10px] text-[#e1dced]"><span className="inline-flex items-center gap-1"><Flame className="h-3.5 w-3.5 text-[#c8ff83]"/>{featuredDeal.maxDiscount}% special group discount</span><span>{featuredDeal.itemCount} deal item{featuredDeal.itemCount===1?"":"s"}</span><span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5"/>{new Date(featuredDeal.ends_at).toLocaleDateString("en-IN",{day:"numeric",month:"short"})} tak</span></div></div>
    <Link href="/customer/group-buying" className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-5 py-4 text-xs font-bold text-white hover:bg-white/15">Join this deal <ArrowRight className="h-4 w-4"/></Link>
   </div>:<div className="relative mt-5 rounded-2xl border border-white/15 bg-white/8 p-4 text-xs text-[#d0c9e3]">{failed?"Live deals could not be loaded right now.":"No active group deals at the moment. New neighbourhood deals will appear here when a mart publishes them."}</div>}
   {extraDeals.length>0?<div className="relative mt-3 grid gap-2 sm:grid-cols-3">{extraDeals.map(deal=><Link key={deal.id} href="/customer/group-buying" className="rounded-xl border border-white/10 bg-white/8 p-3 transition hover:bg-white/15"><p className="truncate text-xs font-bold">{deal.title}</p><p className="mt-1 text-[10px] text-[#d0c9e3]">{deal.storeName} · Up to {deal.maxDiscount}% off</p></Link>)}</div>:null}
  </section>

  <section aria-labelledby="lokli-latest-offers-heading" className="overflow-hidden rounded-[28px] border border-[#eee7ff] bg-gradient-to-br from-white via-[#fffaff] to-[#f4efff] p-5 shadow-[0_12px_38px_rgba(83,36,157,.08)] sm:rounded-[32px] sm:p-6">
   <div className="flex flex-wrap items-end justify-between gap-3"><div><div className="inline-flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[.16em] text-[#d52b83]"><Gift className="h-3.5 w-3.5"/> Worth a look</div><h2 id="lokli-latest-offers-heading" className="mt-1 text-xl font-black tracking-[-.04em] text-[#17223a] sm:text-2xl">Top products <span className="text-[#7a36d6]">with top discounts.</span></h2><p className="mt-1 text-[11px] text-[#7b879c]">Top 8 live discounted products across nearby local marts</p></div><div className="flex items-center gap-3"><Link href="/customer/checkout" className="inline-flex items-center gap-1.5 rounded-full bg-[#202c46] px-3 py-2 text-[10px] font-extrabold text-white"><ShoppingBag className="h-3.5 w-3.5"/> Cart · {cartCount}</Link><Link href="#shop-local" className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#6253c1]">See all products <ArrowRight className="h-3.5 w-3.5"/></Link></div></div>
   {loading?<div className="mt-4 flex gap-3 overflow-hidden">{Array.from({length:4}).map((_,i)=><div key={i} className="h-48 min-w-[150px] flex-1 animate-pulse rounded-2xl bg-[#f2f4f8]"/>)}</div>:offers.length===0?<div className="mt-4 rounded-2xl bg-[#f7f8fc] p-5 text-center text-xs text-[#77839a]">{failed?"Offers are temporarily unavailable.":"No discounted products are live right now. Check back soon for fresh local deals."}</div>:<div className="-mx-1 mt-4 flex snap-x gap-3 overflow-x-auto px-1 pb-2">{offers.map((offer,index)=>{const discount=Math.round((Number(offer.mrp_paise)-Number(offer.selling_price_paise))/Number(offer.mrp_paise)*100);const src=imageUrl(offer.image_path);return <article aria-label={offer.title+" from "+offer.storeName} key={offer.sku_id+offer.storeId} className="w-[158px] shrink-0 snap-start overflow-hidden rounded-[20px] border border-[#e8ebf2] bg-white transition hover:-translate-y-1 hover:shadow-lg sm:w-[178px]"><div className={`relative grid h-28 place-items-center ${["bg-[#edf5e8]","bg-[#f1edff]","bg-[#eaf4fb]","bg-[#fff1e8]"][index%4]}`}>{src?<img src={src} alt={offer.title} loading="lazy" className="h-full w-full object-contain p-3"/>:<Sparkles className="h-8 w-8 text-[#8190a3]"/>}<span className="absolute left-2 top-2 rounded-full bg-[#e92c83] px-2 py-1 text-[9px] font-black text-white">{discount}% OFF</span></div><div className="flex h-[190px] flex-col p-3"><p className="truncate text-[9px] font-bold uppercase tracking-wide text-[#8b95a9]">{offer.brand||offer.storeName}</p><h3 className="mt-1 line-clamp-2 min-h-9 text-[11px] font-extrabold leading-4 text-[#202c46]">{offer.title}</h3><p className="mt-1 text-[9px] text-[#8994a9]">{offer.pack_size||"Standard pack"} · {offer.quantity_unit}</p><div className="mt-2 flex items-baseline gap-1.5"><strong className="text-sm text-[#202c46]">{money(offer.selling_price_paise)}</strong><span className="text-[9px] text-[#9ba3b1] line-through">{money(offer.mrp_paise)}</span></div><p className="mt-1 truncate text-[9px] text-[#7b879c]">{offer.storeName}</p><button type="button" disabled={!user||offer.can_order===false||addingSku===offer.sku_id} onClick={()=>{if(!user){toast.error("Sign in to add products to your live cart.");return;}setQuantityOffer(offer);setSelectedQuantity("1");}} className="mt-auto w-full rounded-xl bg-[#202c46] px-2 py-2.5 text-[10px] font-extrabold text-white disabled:opacity-45">{!user?"Sign in to add":offer.can_order===false?"Unavailable":"Add to cart"}</button></div></article>;})}</div>}
  </section>
  {quantityOffer?<div className="fixed inset-0 z-[70] flex items-end justify-center bg-[#10182b]/55 p-3 sm:items-center" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setQuantityOffer(null);}}><section role="dialog" aria-modal="true" aria-labelledby="lokli-featured-quantity-title" className="w-full max-w-sm rounded-[24px] bg-white p-5 shadow-2xl"><div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-extrabold uppercase tracking-[.14em] text-[#7160d7]">{quantityOffer.storeName}</p><h3 id="lokli-featured-quantity-title" className="mt-1 text-lg font-black text-[#202c46]">Choose quantity</h3><p className="mt-1 text-xs text-[#7b879d]">{quantityOffer.title} · {quantityOffer.pack_size||"Standard pack"} · {quantityOffer.quantity_unit}</p></div><button type="button" onClick={()=>setQuantityOffer(null)} className="rounded-full border border-[#e5e8f0] px-3 py-1.5 text-xs font-bold text-[#68758e]">Close</button></div><label className="mt-5 block text-xs font-bold text-[#596780]" htmlFor="lokli-featured-quantity">Quantity</label><div className="mt-2 flex items-center gap-2"><button type="button" aria-label="Decrease quantity" onClick={()=>setSelectedQuantity(value=>String(Math.max(.001,Number(value||1)-1)))} className="grid h-11 w-11 place-items-center rounded-xl border border-[#dce2ed]"><Minus className="h-4 w-4"/></button><input id="lokli-featured-quantity" type="number" min="0.001" max="9999" step="0.001" value={selectedQuantity} onChange={event=>setSelectedQuantity(event.target.value)} className="h-11 min-w-0 flex-1 rounded-xl border border-[#dce2ed] px-3 text-center text-lg font-extrabold text-[#202c46]"/><button type="button" aria-label="Increase quantity" onClick={()=>setSelectedQuantity(value=>String(Math.min(9999,Number(value||0)+1)))} className="grid h-11 w-11 place-items-center rounded-xl border border-[#dce2ed]"><Plus className="h-4 w-4"/></button></div><p className="mt-3 text-xs text-[#7b879d]">Price: {money(Number(quantityOffer.selling_price_paise))} per {quantityOffer.quantity_unit} · Estimated total: {money(Math.round(Number(quantityOffer.selling_price_paise)*Number(selectedQuantity||0)))}</p><button type="button" disabled={addingSku===quantityOffer.sku_id||!Number.isFinite(Number(selectedQuantity))||Number(selectedQuantity)<=0||Number(selectedQuantity)>9999||Math.round(Number(selectedQuantity)*1000)!==Number(selectedQuantity)*1000} onClick={()=>void addOfferToCart(quantityOffer,Number(selectedQuantity))} className="mt-5 w-full rounded-xl bg-[#202c46] px-4 py-3 text-sm font-extrabold text-white disabled:opacity-45">{addingSku===quantityOffer.sku_id?"Adding to cart…":"Add selected quantity to cart"}</button></section></div>:null}
 </div>;
}
