import React, { useCallback, useEffect, useState } from "react";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { CustomerMobileNav } from "@/components/CustomerMobileNav";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";
import { Clock3, Store, ShoppingBasket, CheckCircle2 } from "lucide-react";
import { Link } from "wouter";

const paymentStatusLabel = (status:string) => ({
  cod_due:"COD due",pending:"Payment pending",authorized:"Payment authorised",paid:"Paid",
  partially_refunded:"Partially refunded",refunded:"Refunded",failed:"Payment failed",
  cancelled:"Cancelled · no collection due"
}[status]??status.replaceAll("_"," "));

type Campaign = { id:string; store_id:string; title:string; description:string|null; starts_at:string; ends_at:string; status:string; stores?:{name?:string}|{name?:string}[] };
type CampaignItem = { id:string; campaign_id:string; selection_type:"product"|"category"; sku_id:string|null; category_id:string|null; discount_percent:number; max_quantity_per_customer:number; max_total_quantity:number|null };
type Offer = { store_id:string; sku_id:string; selling_price_paise:number; stores?:{name?:string}|{name?:string}[]; product_skus?:{id:string;pack_size_label?:string;quantity_unit?:string;products?:{id:string;title?:string;category_id?:string|null}|{id:string;title?:string;category_id?:string|null}[]}|{id:string;pack_size_label?:string;quantity_unit?:string;products?:{id:string;title?:string;category_id?:string|null}|{id:string;title?:string;category_id?:string|null}[]}[] };
type Booking = { id:string; campaign_id:string; status:string; booked_at:string; checkout_group_id:string|null; store_order_id:string|null; converted_at:string|null; market_group_buy_campaigns?:{title?:string;ends_at?:string;status?:string;stores?:{name?:string}|{name?:string}[]}|{title?:string;ends_at?:string;status?:string;stores?:{name?:string}|{name?:string}[]}[] };
type LinkedOrder = { id:string; order_number:string; status:string; billing_status:string; payment_status:string; grand_total_paise:number };
type BookingItem = { booking_id:string; campaign_item_id:string; sku_id:string; quantity:number; deal_price_paise:number; product_skus?:{sku_code?:string;products?:{title?:string}|{title?:string}[]}|{sku_code?:string;products?:{title?:string}|{title?:string}[]}[] };
type Address = { id:string; label:string; recipient_name:string; address_line1:string; locality:string; city:string; state:string; postal_code:string; is_default:boolean };

export default function CustomerGroupBuying() {
  const { user } = useOptionalSupabaseAuth();
  const [campaigns,setCampaigns]=useState<Campaign[]>([]);
  const [items,setItems]=useState<CampaignItem[]>([]);
  const [offers,setOffers]=useState<Offer[]>([]);
  const [booked,setBooked]=useState<Record<string,number>>({});
  const [customerBookings,setCustomerBookings]=useState<Booking[]>([]);
  const [customerBookingItems,setCustomerBookingItems]=useState<Record<string,BookingItem[]>>({});
  const [linkedOrders,setLinkedOrders]=useState<Record<string,LinkedOrder>>({});
  const [addresses,setAddresses]=useState<Address[]>([]);
  const [addressChoice,setAddressChoice]=useState<Record<string,string>>({});
  const [bookingBusy,setBookingBusy]=useState<string|null>(null);
  const [notice,setNotice]=useState("");
  const [quantities,setQuantities]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState("");
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try {
    const db=getSupabaseClient();
    const now=new Date().toISOString();
    const [campaignResult,bookingResult,addressResult]=await Promise.all([
      db.from("market_group_buy_campaigns").select("id,store_id,title,description,starts_at,ends_at,status,stores(name)").eq("status","active").lte("starts_at",now).gt("ends_at",now).order("ends_at").limit(100),
      user?db.from("market_group_buy_bookings").select("id,campaign_id,status,booked_at,checkout_group_id,store_order_id,converted_at,market_group_buy_campaigns(title,ends_at,status,stores(name))").eq("customer_id",user.id).order("booked_at",{ascending:false}).limit(100):Promise.resolve({data:[],error:null}),
      user?db.from("customer_addresses").select("id,label,recipient_name,address_line1,locality,city,state,postal_code,is_default").eq("user_id",user.id).order("is_default",{ascending:false}).order("created_at",{ascending:false}):Promise.resolve({data:[],error:null})
    ]);
    if(campaignResult.error){setError(campaignResult.error.message);setLoading(false);return;}
    if(bookingResult.error)setError(bookingResult.error.message);
    if(addressResult.error)setError(addressResult.error.message);
    const cs=(campaignResult.data??[]) as Campaign[];setCampaigns(cs);
    const bookings=(bookingResult.data??[]) as Booking[];setCustomerBookings(bookings);
    const savedAddresses=(addressResult.data??[]) as Address[];setAddresses(savedAddresses);
    const linkedOrderIds=bookings.map(b=>b.store_order_id).filter((id):id is string=>Boolean(id));
    if(linkedOrderIds.length){
      const orderResult=await db.from("store_orders").select("id,order_number,status,billing_status,payment_status,grand_total_paise").in("id",linkedOrderIds);
      if(orderResult.error)setError(orderResult.error.message);
      const orderMap:Record<string,LinkedOrder>={};
      for(const order of (orderResult.data??[]) as LinkedOrder[])orderMap[order.id]=order;
      setLinkedOrders(orderMap);
    }else setLinkedOrders({});
    setAddressChoice(current=>{
      const next={...current};
      for(const booking of bookings){
        if(!savedAddresses.some(address=>address.id===next[booking.id])){
          next[booking.id]=savedAddresses.find(address=>address.is_default)?.id??savedAddresses[0]?.id??"";
        }
      }
      return next;
    });
    const bookingIds=bookings.map(b=>b.id);
    const grouped:Record<string,BookingItem[]>={};
    const bookedMap:Record<string,number>={};
    if(bookingIds.length){
      const bi=await db.from("market_group_buy_booking_items").select("booking_id,campaign_item_id,sku_id,quantity,deal_price_paise,product_skus(sku_code,products(title))").in("booking_id",bookingIds);
      if(bi.error)setError(bi.error.message);
      for(const row of (bi.data??[]) as BookingItem[]){
        (grouped[row.booking_id]??=[]).push(row);
        const owner=bookings.find(b=>b.id===row.booking_id);
        if(owner?.status==="booked")bookedMap[row.campaign_item_id+":"+row.sku_id]=(bookedMap[row.campaign_item_id+":"+row.sku_id]??0)+Number(row.quantity);
      }
    }
    setCustomerBookingItems(grouped);setBooked(bookedMap);
    const ids=cs.map(c=>c.id),storeIds=Array.from(new Set(cs.map(c=>c.store_id)));
    if(!ids.length){setItems([]);setOffers([]);setLoading(false);return;}
    const [itemResult,offerResult]=await Promise.all([
      db.from("market_group_buy_items").select("id,campaign_id,selection_type,sku_id,category_id,discount_percent,max_quantity_per_customer,max_total_quantity").in("campaign_id",ids),
      db.from("store_product_offers").select("store_id,sku_id,selling_price_paise,stores(name),product_skus(id,pack_size_label,quantity_unit,products(id,title,category_id))").in("store_id",storeIds).eq("status","published").eq("available_for_sale",true).limit(1000)
    ]);
    if(itemResult.error)setError(itemResult.error.message);
    if(offerResult.error)setError(offerResult.error.message);
    setItems((itemResult.data??[]) as CampaignItem[]);setOffers((offerResult.data??[]) as Offer[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load group-buy deals. Please try again.");
    } finally {
      setLoading(false);
    }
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
    try {
      const {error:rpcError}=await getSupabaseClient().rpc("book_lokli_market_group_buy",{p_campaign_id:campaign.id,p_items:lines});
      if(rpcError)setError(rpcError.message);else{setQuantities(current=>{const next={...current};for(const line of lines)next[key(line.campaign_item_id,line.sku_id)]="";return next;});await load();}
    } catch (bookingError) {
      setError(bookingError instanceof Error ? bookingError.message : "Could not book this group deal. Please try again.");
    } finally {
      setBusy(null);
    }
  };
  const bookingCampaign=(booking:Booking)=>{
    const value=booking.market_group_buy_campaigns;
    return Array.isArray(value)?value[0]:value;
  };
  const bookingStoreName=(booking:Booking)=>{
    const campaign=bookingCampaign(booking);const value=campaign?.stores;
    return Array.isArray(value)?value[0]?.name??"Local mart":value?.name??"Local mart";
  };
  const placeBookingOrder=async(booking:Booking)=>{
    const addressId=addressChoice[booking.id];
    if(!addressId){setError("Add a delivery address in Account settings before placing this order.");return;}
    if(bookingBusy)return;
    setBookingBusy("convert:"+booking.id);setError("");setNotice("");
    try {
      const {error:rpcError}=await getSupabaseClient().rpc("convert_lokli_market_group_buy_booking",{
        p_booking_id:booking.id,p_address_id:addressId,p_customer_note:null
      });
      if(rpcError)setError(rpcError.message);
      else setNotice("Your Group Buying order has been placed with Cash on Delivery.");
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not place this group-buy order. Please try again.");
    } finally {
      setBookingBusy(null);
    }
  };
  const cancelConvertedOrder=async(booking:Booking)=>{
    if(!booking.store_order_id||bookingBusy)return;
    setBookingBusy("order-cancel:"+booking.id);setError("");setNotice("");
    try {
      const {error:rpcError}=await getSupabaseClient().rpc("cancel_lokli_customer_order",{
        p_store_order_id:booking.store_order_id,p_reason:"Customer cancelled Group Buying COD order before store acceptance"
      });
      if(rpcError)setError(rpcError.message);
      else setNotice("Your Group Buying COD order has been cancelled. No payment refund was needed because payment had not been collected.");
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not cancel this COD order. Please try again.");
    } finally {
      setBookingBusy(null);
    }
  };
  const cancelBooking=async(booking:Booking)=>{
    if(bookingBusy)return;
    setBookingBusy("cancel:"+booking.id);setError("");setNotice("");
    try {
      const {error:rpcError}=await getSupabaseClient().rpc("cancel_lokli_market_group_buy_booking",{
        p_booking_id:booking.id,p_reason:"Customer cancelled the booking"
      });
      if(rpcError)setError(rpcError.message);
      else setNotice("Your group deal booking has been cancelled.");
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not cancel this group booking. Please try again.");
    } finally {
      setBookingBusy(null);
    }
  };
  return <div className="min-h-screen bg-[#f5f7fb] text-[#18233d]"><PlatformTopbar role="customer"/><main className="mx-auto max-w-[1080px] px-4 py-7 pb-24 sm:px-7 sm:pb-7">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">LOKLI community deals</p><h1 className="display-face mt-2 text-4xl tracking-[-.05em]">Group Buying</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#69766b]">Special offers from nearby marts. Choose multiple products from a mart's deal bucket and book within the offer period.</p></div><Link href="/customer" className="rounded-full border border-[#b8ccb9] px-4 py-2 text-xs font-semibold text-[#6253c1]">Back to shopping</Link></div>
    <div className="mt-5 rounded-2xl border border-[#e8d8b7] bg-[#fff8e9] p-4 text-xs leading-5 text-[#795d2c]">A booking saves your requested quantity and price snapshot; it does not collect payment or reserve stock. After the deal closes, choose a delivery address and place a COD order. The order then follows the mart’s normal billing and delivery flow. All valid bookings can proceed—there is no minimum target.</div>
    {notice?<p role="status" className="mt-4 rounded-xl bg-[#eaf5e8] p-3 text-xs text-[#426e43]">{notice}</p>:null}
    {customerBookings.length>0?<section className="mt-6 rounded-[24px] border border-[#e3e8f1] bg-white p-5 shadow-[0_10px_22px_rgba(38,74,55,.04)]">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#6d816f]">Your activity</p><h2 className="mt-1 text-xl font-semibold">Your Group Buying bookings</h2></div><Link href="/customer/orders" className="text-xs font-semibold text-[#6253c1]">View orders</Link></div>
      <div className="mt-4 space-y-3">{customerBookings.map(booking=>{
        const campaign=bookingCampaign(booking);const endTime=campaign?.ends_at?new Date(campaign.ends_at).getTime():Number.POSITIVE_INFINITY;
        const isClosed=Number.isFinite(endTime)&&endTime<=Date.now();
        const cancelledByMart=campaign?.status==="cancelled";
        const lines=customerBookingItems[booking.id]??[];
        return <article key={booking.id} className="rounded-2xl border border-[#e8ece4] bg-[#fbfcf9] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d816f]">{bookingStoreName(booking)}</p><h3 className="mt-1 font-semibold">{campaign?.title??"Group deal"}</h3><p className="mt-1 text-[11px] text-[#7a8796]">{lines.length} product line(s) · Booked {new Date(booking.booked_at).toLocaleDateString("en-IN")}</p></div>
          <span className={`rounded-full px-3 py-1 text-[10px] font-bold ${booking.status==="converted"?"bg-[#e8f3e6] text-[#477248]":booking.status==="cancelled"||cancelledByMart?"bg-[#fcece7] text-[#9b5142]":"bg-[#fff4dc] text-[#8b682d]"}`}>{booking.status==="converted"?"Order placed":booking.status==="cancelled"?"Cancelled":cancelledByMart?"Deal cancelled by mart":isClosed?"Ready to order":"Booked"}</span></div>
          {lines.length?<div className="mt-3 space-y-1 border-t border-[#e9eee6] pt-2">{lines.map((line,i)=>{const sku=Array.isArray(line.product_skus)?line.product_skus[0]:line.product_skus;const product=Array.isArray(sku?.products)?sku?.products[0]:sku?.products;return <div key={line.booking_id+":"+line.sku_id+":"+i} className="flex justify-between gap-3 text-xs"><span>{product?.title??sku?.sku_code??"Booked product"} × {Number(line.quantity)}</span><strong>{money(Math.round(Number(line.deal_price_paise)))}/unit</strong></div>;})}</div>:null}
          {booking.status==="converted"?<div className="mt-3 rounded-xl border border-[#e5e8ef] bg-white p-3">
            {linkedOrders[booking.store_order_id??""]?<><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold">Order {linkedOrders[booking.store_order_id??""]?.order_number}</p><span className="rounded-full bg-[#eef2ff] px-2.5 py-1 text-[10px] font-bold capitalize text-[#5551a8]">{linkedOrders[booking.store_order_id??""]?.status.replaceAll("_"," ")}</span></div><p className="mt-1 text-xs text-[#69766b]">COD · {paymentStatusLabel(linkedOrders[booking.store_order_id??""]?.payment_status??"pending")} · {money(Number(linkedOrders[booking.store_order_id??""]?.grand_total_paise??0))}</p>{linkedOrders[booking.store_order_id??""]?.payment_status==="cancelled"?<p className="mt-1 text-[11px] text-[#69766b]">No payment was collected, so no refund is due.</p>:null}
            {linkedOrders[booking.store_order_id??""]?.status==="placed"&&linkedOrders[booking.store_order_id??""]?.billing_status==="not_billed"?<button disabled={bookingBusy!==null} onClick={()=>void cancelConvertedOrder(booking)} className="mt-3 rounded-full border border-[#e3c8bd] px-3 py-2 text-xs font-semibold text-[#9b5142] disabled:opacity-50">{bookingBusy==="order-cancel:"+booking.id?"Cancelling…":"Cancel COD order"}</button>:null}
            </>:<p className="text-xs text-[#9b5142]">Order details are temporarily unavailable. <Link href="/customer/orders" className="font-semibold underline">Open your orders</Link></p>}
            <p className="mt-2 text-[11px] text-[#477248]"><Link href="/customer/orders" className="font-semibold underline">Track order details</Link></p>
          </div>:booking.status==="booked"?<div className="mt-3 flex flex-wrap items-center gap-2">
            {cancelledByMart?<p className="text-xs text-[#9b5142]">The mart cancelled this deal. You can clear this booking.</p>:isClosed?<><select aria-label="Delivery address for group-buy order" value={addressChoice[booking.id]??""} onChange={e=>setAddressChoice(v=>({...v,[booking.id]:e.target.value}))} className="min-w-[190px] flex-1 rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-xs"><option value="">Choose delivery address</option>{addresses.map(address=><option key={address.id} value={address.id}>{address.label} · {address.locality}, {address.city}</option>)}</select>{addresses.length===0?<Link href="/customer/settings" className="text-xs font-semibold text-[#6253c1] underline">Add address</Link>:<button disabled={bookingBusy!==null} onClick={()=>void placeBookingOrder(booking)} className="rounded-full bg-[#202c46] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{bookingBusy==="convert:"+booking.id?"Placing…":"Place COD order"}</button>}</>:<p className="text-xs text-[#77839a]">Deal closes {campaign?.ends_at?new Date(campaign.ends_at).toLocaleString("en-IN"):"soon"}. You can place the order after it closes.</p>}
            <button disabled={bookingBusy!==null} onClick={()=>void cancelBooking(booking)} className="rounded-full border border-[#e3c8bd] px-3 py-2 text-xs font-semibold text-[#9b5142] disabled:opacity-50">{bookingBusy==="cancel:"+booking.id?"Cancelling…":"Cancel booking"}</button>
          </div>:null}
        </article>;
      })}</div>
    </section>:null}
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
