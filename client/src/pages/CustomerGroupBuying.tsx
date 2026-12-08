import React, { useCallback, useEffect, useState } from "react";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { CustomerMobileNav } from "@/components/CustomerMobileNav";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";
import { Clock3, Store, ShoppingBasket, CheckCircle2 } from "lucide-react";
import { Link } from "wouter";

type Campaign = { id:string; store_id:string; title:string; description:string|null; starts_at:string; ends_at:string; status:string; stores?:{name?:string}|{name?:string}[] };
type CampaignItem = { id:string; campaign_id:string; selection_type:"product"|"category"; sku_id:string|null; category_id:string|null; discount_percent:number; max_quantity_per_customer:number; max_total_quantity:number|null };
type Offer = { store_id:string; sku_id:string; selling_price_paise:number; stores?:{name?:string}|{name?:string}[]; product_skus?:{id:string;pack_size_label?:string;quantity_unit?:string;products?:{id:string;title?:string;category_id?:string|null}|{id:string;title?:string;category_id?:string|null}[]}|{id:string;pack_size_label?:string;quantity_unit?:string;products?:{id:string;title?:string;category_id?:string|null}|{id:string;title?:string;category_id?:string|null}[]}[] };
type Booking = { id:string; campaign_id:string; status:string };
type BookingItem = { campaign_item_id:string; sku_id:string; quantity:number };

export default function CustomerGroupBuying() {
  const { user } = useOptionalSupabaseAuth();
  const [campaigns,setCampaigns]=useState<Campaign[]>([]);
  const [items,setItems]=useState<CampaignItem[]>([]);
  const [offers,setOffers]=useState<Offer[]>([]);
  const [booked,setBooked]=useState<Record<string,number>>({});
  const [quantities,setQuantities]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState("");
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    const db=getSupabaseClient();
    const now=new Date().toISOString();
    const [campaignResult,bookingResult]=await Promise.all([
      db.from("market_group_buy_campaigns").select("id,store_id,title,description,starts_at,ends_at,status,stores(name)").eq("status","active").lte("starts_at",now).gt("ends_at",now).order("ends_at").limit(100),
      user?db.from("market_group_buy_bookings").select("id,campaign_id,status").eq("customer_id",user.id).eq("status","booked"):Promise.resolve({data:[],error:null})
    ]);
    if(campaignResult.error){setError(campaignResult.error.message);setLoading(false);return;}
    const cs=(campaignResult.data??[]) as Campaign[];setCampaigns(cs);
    const ids=cs.map(c=>c.id),storeIds=Array.from(new Set(cs.map(c=>c.store_id)));
    if(!ids.length){setItems([]);setOffers([]);setBooked({});setLoading(false);return;}
    const [itemResult,offerResult]=await Promise.all([
      db.from("market_group_buy_items").select("id,campaign_id,selection_type,sku_id,category_id,discount_percent,max_quantity_per_customer,max_total_quantity").in("campaign_id",ids),
      db.from("store_product_offers").select("store_id,sku_id,selling_price_paise,stores(name),product_skus(id,pack_size_label,quantity_unit,products(id,title,category_id))").in("store_id",storeIds).eq("status","published").eq("available_for_sale",true).limit(1000)
    ]);
    if(itemResult.error)setError(itemResult.error.message);
    if(offerResult.error)setError(offerResult.error.message);
    setItems((itemResult.data??[]) as CampaignItem[]);setOffers((offerResult.data??[]) as Offer[]);
    const bookings=(bookingResult.data??[]) as Booking[];
    if(bookingResult.error)setError(bookingResult.error.message);
    if(bookings.length){
      const bi=await db.from("market_group_buy_booking_items").select("campaign_item_id,sku_id,quantity").in("booking_id",bookings.map(b=>b.id));
      if(bi.error)setError(bi.error.message);
      const map:Record<string,number>={};
      for(const row of (bi.data??[]) as BookingItem[])map[row.campaign_item_id+":"+row.sku_id]=Number(row.quantity);
      setBooked(map);
    }else setBooked({});
    setLoading(false);
  },[user]);
  useEffect(()=>{void load();},[load]);
  const product=(offer:Offer)=>{const sku=Array.isArray(offer.product_skus)?offer.product_skus[0]:offer.product_skus;const p=Array.isArray(sku?.products)?sku?.products[0]:sku?.products;return {sku,p};};
  const storeName=(c:Campaign)=>Array.isArray(c.stores)?c.stores[0]?.name??"Local mart":c.stores?.name??"Local mart";
  const money=(p:number)=>"₹"+(Number(p)/100).toLocaleString("en-IN",{maximumFractionDigits:2});
  const key=(itemId:string,skuId:string)=>itemId+":"+skuId;
  const booking=async(campaign:Campaign)=>{
    if(!user){setError("Sign in to book a group deal.");return;}
    const lines=items.filter(i=>i.campaign_id===campaign.id).flatMap(item=>{
      const eligible=offers.filter(o=>o.store_id===campaign.store_id).filter(o=>{
        const {p}=product(o);return item.selection_type==="product"?o.sku_id===item.sku_id:p?.category_id===item.category_id;
      });
      return eligible.map(o=>({campaign_item_id:item.id,sku_id:o.sku_id,quantity:Number(quantities[key(item.id,o.sku_id)]||0)})).filter(x=>x.quantity>0);
    });
    if(!lines.length){setError("Select quantity for at least one product.");return;}
    for(const line of lines){const item=items.find(i=>i.id===line.campaign_item_id)!;const remaining=Number(item.max_quantity_per_customer)-(booked[key(item.id,line.sku_id)]??0);if(line.quantity>remaining){setError("Quantity exceeds the remaining per-customer limit.");return;}}
    setBusy(campaign.id);setError("");
    const {error:rpcError}=await getSupabaseClient().rpc("book_lokli_market_group_buy",{p_campaign_id:campaign.id,p_items:lines});
    if(rpcError)setError(rpcError.message);else{setQuantities(current=>{const next={...current};for(const line of lines)next[key(line.campaign_item_id,line.sku_id)]="";return next;});await load();}
    setBusy(null);
  };
  return <div className="min-h-screen bg-[#f5f7fb] text-[#18233d]"><PlatformTopbar role="customer"/><main className="mx-auto max-w-[1080px] px-4 py-7 pb-24 sm:px-7 sm:pb-7">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">LOKLI community deals</p><h1 className="display-face mt-2 text-4xl tracking-[-.05em]">Group Buying</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#69766b]">Special offers from nearby marts. Choose multiple products from a mart's deal bucket and book within the offer period.</p></div><Link href="/customer" className="rounded-full border border-[#b8ccb9] px-4 py-2 text-xs font-semibold text-[#6253c1]">Back to shopping</Link></div>
    <div className="mt-5 rounded-2xl border border-[#e8d8b7] bg-[#fff8e9] p-4 text-xs leading-5 text-[#795d2c]">A booking records your requested quantity at the displayed price snapshot. No payment or stock reservation is made here yet. Each deal closes automatically at its expiry with all valid bookings retained—there is no minimum target.</div>
    {error?<p role="alert" className="mt-4 rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p>:null}
    {loading?<p className="mt-5 rounded-2xl bg-white p-6 text-sm text-[#77839a]">Loading live mart deals…</p>:campaigns.length===0?<div className="mt-5 rounded-2xl border border-dashed border-[#c8d7c4] bg-white p-8 text-center text-sm text-[#77839a]">No active group deals are available right now.</div>:<div className="mt-6 grid gap-5 lg:grid-cols-2">{campaigns.map(c=>{
      const campaignItems=items.filter(i=>i.campaign_id===c.id);
      return <article key={c.id} className="rounded-[24px] border border-[#e3e8f1] bg-[#fffdf7] p-5 shadow-[0_10px_22px_rgba(38,74,55,.05)]">
        <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.13em] text-[#6d816f]">{storeName(c)}</p><h2 className="mt-1 text-xl font-semibold">{c.title}</h2>{c.description?<p className="mt-1 text-xs text-[#77839a]">{c.description}</p>:null}</div><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e6efe3] text-[#6253c1]"><ShoppingBasket className="h-5 w-5"/></span></div>
        <div className="mt-4 space-y-3">{campaignItems.map(item=>{
          const eligible=offers.filter(o=>o.store_id===c.store_id).filter(o=>{const {p}=product(o);return item.selection_type==="product"?o.sku_id===item.sku_id:p?.category_id===item.category_id;});
          return <div key={item.id} className="rounded-xl border border-[#e6e9e1] bg-white p-3"><p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-[#718071]">{item.selection_type==="category"?"Category deal":"Product deal"} · {item.discount_percent}% off · Max {item.max_quantity_per_customer} per customer / SKU</p>
            {eligible.length===0?<p className="text-xs text-[#8a9187]">No currently available products in this deal.</p>:eligible.map(o=>{const {sku,p}=product(o);const current=Number(o.selling_price_paise),deal=Math.round(current*(1-Number(item.discount_percent)/100)),k=key(item.id,o.sku_id),already=booked[k]??0,remaining=Math.max(0,Number(item.max_quantity_per_customer)-already);return <div key={o.sku_id} className="flex flex-wrap items-center justify-between gap-3 border-t border-[#f0f1ec] py-2 first:border-0"><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{p?.title??"Product"}</p><p className="text-[11px] text-[#778077]">{sku?.pack_size_label??"SKU"} · {money(deal)} <span className="line-through">{money(current)}</span> · Booked {already}</p></div><div className="flex items-center gap-2"><input aria-label={"Quantity for "+(p?.title??"product")} type="number" min="0" max={remaining} step="0.001" disabled={!user||remaining<=0} value={quantities[k]??""} onChange={e=>setQuantities(v=>({...v,[k]:e.target.value}))} placeholder={remaining>0?"Qty":"Limit reached"} className="w-24 rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm"/><span className="text-[10px] text-[#788176]">left {remaining}</span></div></div>;})}
          </div>;
        })}</div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#77839a]"><span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5"/>Closes {new Date(c.ends_at).toLocaleString("en-IN")}</span><button disabled={!user||busy===c.id||campaignItems.length===0} onClick={()=>void booking(c)} className="rounded-full px-5 py-3 text-xs font-bold ink-button disabled:opacity-50">{!user?"Sign in to book":busy===c.id?"Booking…":"Book selected products"}</button></div>
      </article>;
    })}</div>}
    <p className="mt-8 flex items-center gap-2 text-xs text-[#7a8179]"><Store className="h-4 w-4"/>Each mart publishes and fulfils its own deal. <CheckCircle2 className="h-4 w-4"/>Campaigns close on their expiry time.</p>
  </main><CustomerMobileNav active="deals" /></div>;
}
