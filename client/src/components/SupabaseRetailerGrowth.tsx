import React, { useCallback, useEffect, useState } from "react";
import { Award, Users, PlusCircle, Trash2, Layers3 } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { toast } from "sonner";

type ProductRef={id:string;title?:string;category_id?:string|null};
type Offer={sku_id:string;selling_price_paise:number;product_skus?:{sku_code?:string;pack_size_label?:string;products?:ProductRef|ProductRef[]}|{sku_code?:string;pack_size_label?:string;products?:ProductRef|ProductRef[]}[]};
type Category={id:string;name:string};
type Campaign={id:string;title:string;description:string|null;starts_at:string;ends_at:string;status:string};
type CampaignItem={id:string;campaign_id:string;selection_type:"product"|"category";sku_id:string|null;category_id:string|null;discount_percent:number;max_quantity_per_customer:number;max_total_quantity:number|null;product_skus?:{sku_code?:string;pack_size_label?:string;products?:ProductRef|ProductRef[]}|{sku_code?:string;pack_size_label?:string;products?:ProductRef|ProductRef[]}[]};
type BookingSummary={booking_id:string;customer_name:string;booked_at:string;items:{sku_id:string;product_name:string;quantity:number;regular_price_paise:number;deal_price_paise:number}[]};
type Program={id:string;name:string;points_per_100_rupees:number;minimum_order_paise:number;is_active:boolean};
type DraftItem={key:string;selection_type:"product"|"category";sku_id?:string;category_id?:string;label:string;discount_percent:string;max_quantity_per_customer:string;max_total_quantity:string};

export function SupabaseRetailerGrowth({storeId,storeName,canManage}:{storeId:string;storeName:string;canManage:boolean}) {
  const {user}=useOptionalSupabaseAuth();
  const [program,setProgram]=useState<Program|null>(null);
  const [programName,setProgramName]=useState("Lokli Rewards");
  const [pointsRate,setPointsRate]=useState("1");
  const [minimumOrder,setMinimumOrder]=useState("0");
  const [offers,setOffers]=useState<Offer[]>([]);
  const [categories,setCategories]=useState<Category[]>([]);
  const [campaigns,setCampaigns]=useState<Campaign[]>([]);
  const [campaignItems,setCampaignItems]=useState<CampaignItem[]>([]);
  const [editingCampaignId,setEditingCampaignId]=useState<string|null>(null);
  const [bookingCounts,setBookingCounts]=useState<Record<string,number>>({});
  const [bookingSummaries,setBookingSummaries]=useState<Record<string,BookingSummary[]>>({});
  const [productChoice,setProductChoice]=useState("");
  const [categoryChoice,setCategoryChoice]=useState("");
  const [title,setTitle]=useState("");
  const [description,setDescription]=useState("");
  const [startsAt,setStartsAt]=useState(()=>toLocalDateTimeInput(new Date()));
  const [endsAt,setEndsAt]=useState(()=>toLocalDateTimeInput(new Date(Date.now()+3*86400000)));
  const [draftItems,setDraftItems]=useState<DraftItem[]>([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    const db=getSupabaseClient();
    try {
    const [pr,or,cr,catr]=await Promise.all([
      db.from("store_loyalty_programs").select("id,name,points_per_100_rupees,minimum_order_paise,is_active").eq("store_id",storeId).maybeSingle(),
      db.from("store_product_offers").select("sku_id,selling_price_paise,product_skus(sku_code,pack_size_label,products(id,title,category_id))").eq("store_id",storeId).eq("available_for_sale",true).eq("status","published").limit(500),
      db.from("market_group_buy_campaigns").select("id,title,description,starts_at,ends_at,status").eq("store_id",storeId).order("created_at",{ascending:false}).limit(50),
      db.from("product_categories").select("id,name").eq("is_active",true).order("name")
    ]);
    const failure=pr.error||or.error||cr.error||catr.error;if(failure)setError(failure.message);
    if(pr.data){const p=pr.data as Program;setProgram(p);setProgramName(p.name);setPointsRate(String(p.points_per_100_rupees));setMinimumOrder(String(Number(p.minimum_order_paise)/100));}else setProgram(null);
    const available=(or.data??[]) as Offer[];setOffers(available);if(!productChoice&&available[0])setProductChoice(available[0].sku_id);
    setCategories((catr.data??[]) as Category[]);
    const cs=(cr.data??[]) as Campaign[];setCampaigns(cs);
    if(cs.length){
      const [itemResult, summariesResult]=await Promise.all([
        db.from("market_group_buy_items").select("id,campaign_id,selection_type,sku_id,category_id,discount_percent,max_quantity_per_customer,max_total_quantity,product_skus(sku_code,pack_size_label,products(title))").in("campaign_id",cs.map(c=>c.id)),
        Promise.all(cs.map(async campaign=>({campaignId:campaign.id,result:await db.rpc("get_lokli_market_group_buy_summary",{p_campaign_id:campaign.id})})))
      ]);
      if(itemResult.error)setError(itemResult.error.message);
      setCampaignItems((itemResult.data??[]) as CampaignItem[]);
      const counts:Record<string,number>={},summaries:Record<string,BookingSummary[]>={};
      for(const entry of summariesResult){if(entry.result.error)setError(entry.result.error.message);summaries[entry.campaignId]=(entry.result.data??[]) as BookingSummary[];counts[entry.campaignId]=summaries[entry.campaignId].length;}
      setBookingCounts(counts);setBookingSummaries(summaries);
    }else{setBookingCounts({});setBookingSummaries({});setCampaignItems([]);}
    } catch(error) {
      setError(error instanceof Error?error.message:"Loyalty and group-buy data could not be loaded.");
    } finally {
      setLoading(false);
    }
  },[storeId,productChoice]);
  useEffect(()=>{void load();},[load]);
  const getSku=(o:Offer)=>Array.isArray(o.product_skus)?o.product_skus[0]:o.product_skus;
  const getProduct=(o:Offer)=>{const s=getSku(o);return Array.isArray(s?.products)?s?.products[0]:s?.products;};
  const rupees=(p:number)=>"₹"+(Number(p)/100).toLocaleString("en-IN",{maximumFractionDigits:2});
const toLocalDateTimeInput=(value:Date)=>new Date(value.getTime()-value.getTimezoneOffset()*60000).toISOString().slice(0,16);
  const addItem=(type:"product"|"category")=>{
    if(type==="product"){
      const o=offers.find(x=>x.sku_id===productChoice);if(!o)return;
      if(draftItems.some(x=>x.selection_type==="product"&&x.sku_id===o.sku_id)){setError("This product is already in the deal bucket.");return;}
      const p=getProduct(o),s=getSku(o);setDraftItems(v=>[...v,{key:"p:"+o.sku_id,selection_type:"product",sku_id:o.sku_id,label:(p?.title??"Product")+" · "+(s?.pack_size_label??s?.sku_code??"SKU"),discount_percent:"10",max_quantity_per_customer:"5",max_total_quantity:""}]);
    }else{
      const c=categories.find(x=>x.id===categoryChoice);if(!c)return;
      if(draftItems.some(x=>x.selection_type==="category"&&x.category_id===c.id)){setError("This category is already in the deal bucket.");return;}
      setDraftItems(v=>[...v,{key:"c:"+c.id,selection_type:"category",category_id:c.id,label:"Category · "+c.name,discount_percent:"10",max_quantity_per_customer:"5",max_total_quantity:""}]);
    }
    setError("");
  };
  const updateItem=(key:string,field:"discount_percent"|"max_quantity_per_customer"|"max_total_quantity",value:string)=>setDraftItems(v=>v.map(x=>x.key===key?{...x,[field]:value}:x));
  const saveProgram=async()=>{
    if(!canManage||!user)return;const rate=Number(pointsRate),minPaise=Math.round(Number(minimumOrder)*100);
    if(!Number.isInteger(rate)||rate<1||rate>100||!Number.isFinite(minPaise)||minPaise<0){setError("Enter a valid earn rate (1–100 points per ₹100) and minimum order.");return;}
    setSaving(true);setError("");const db=getSupabaseClient();const payload={name:programName.trim()||"Lokli Rewards",points_per_100_rupees:rate,minimum_order_paise:minPaise,is_active:true};
    try {
      const result=program?await db.from("store_loyalty_programs").update(payload).eq("id",program.id).select("id,name,points_per_100_rupees,minimum_order_paise,is_active").single():await db.from("store_loyalty_programs").insert({...payload,store_id:storeId,created_by:user.id}).select("id,name,points_per_100_rupees,minimum_order_paise,is_active").single();
      if(result.error)throw result.error;
      setProgram(result.data as Program);toast.success("Store loyalty programme saved.");
    } catch(error) {
      setError(error instanceof Error?error.message:"Loyalty settings could not be saved.");
    } finally {setSaving(false);}
  };
  const createCampaign=async()=>{
    if(!canManage||!user)return;
    const start=new Date(startsAt),end=new Date(endsAt);
    if(title.trim().length<3||draftItems.length===0||Number.isNaN(start.getTime())||Number.isNaN(end.getTime())||end<=start||end<=new Date()){setError("Add a deal title, at least one product/category and a valid future expiry.");return;}
    for(const item of draftItems){const d=Number(item.discount_percent),q=Number(item.max_quantity_per_customer),total=item.max_total_quantity===""?null:Number(item.max_total_quantity);if(!Number.isFinite(d)||d<=0||d>90||!Number.isFinite(q)||q<=0||(total!==null&&(!Number.isFinite(total)||total<=0))){setError("Each deal item needs a discount from 1–90%, a positive per-customer limit and an optional positive total cap.");return;}}
    setSaving(true);setError("");
    const payload=draftItems.map(x=>({selection_type:x.selection_type,sku_id:x.sku_id??null,category_id:x.category_id??null,discount_percent:Number(x.discount_percent),max_quantity_per_customer:Number(x.max_quantity_per_customer),max_total_quantity:x.max_total_quantity===""?null:Number(x.max_total_quantity)}));
    try {
      const {error:rpcError}=await getSupabaseClient().rpc(editingCampaignId?"update_lokli_market_group_buy_campaign":"create_lokli_market_group_buy_campaign",editingCampaignId?{p_campaign_id:editingCampaignId,p_title:title.trim(),p_description:description.trim()||null,p_starts_at:start.toISOString(),p_ends_at:end.toISOString(),p_items:payload}:{p_store_id:storeId,p_title:title.trim(),p_description:description.trim()||null,p_starts_at:start.toISOString(),p_ends_at:end.toISOString(),p_items:payload});
      if(rpcError)throw rpcError;
      setTitle("");setDescription("");setDraftItems([]);setEditingCampaignId(null);toast.success(editingCampaignId?"Mart group deal updated.":"Mart group deal published.");await load();
    } catch(error) {
      setError(error instanceof Error?error.message:"Group-buy campaign could not be saved.");
    } finally {setSaving(false);}
  };
  const editCampaign=(campaign:Campaign)=>{
    setEditingCampaignId(campaign.id);setTitle(campaign.title);setDescription(campaign.description??"");
    const local=(value:string)=>toLocalDateTimeInput(new Date(value));
    setStartsAt(local(campaign.starts_at));setEndsAt(local(campaign.ends_at));
    setDraftItems(campaignItems.filter(item=>item.campaign_id===campaign.id).map(item=>{
      const sku=Array.isArray(item.product_skus)?item.product_skus[0]:item.product_skus;
      const product=Array.isArray(sku?.products)?sku?.products[0]:sku?.products;
      const category=categories.find(x=>x.id===item.category_id);
      return {key:item.selection_type==="product"?"p:"+item.sku_id:"c:"+item.category_id,selection_type:item.selection_type,sku_id:item.sku_id??undefined,category_id:item.category_id??undefined,label:item.selection_type==="product"?(product?.title??"Product")+" · "+(sku?.pack_size_label??sku?.sku_code??"SKU"):"Category · "+(category?.name??"Category"),discount_percent:String(item.discount_percent),max_quantity_per_customer:String(item.max_quantity_per_customer),max_total_quantity:item.max_total_quantity==null?"":String(item.max_total_quantity)};
    }));
    setError("");
  };
  const cancelCampaignEdit=()=>{setEditingCampaignId(null);setTitle("");setDescription("");setDraftItems([]);};
  const editingHasBookings=Boolean(editingCampaignId&&(bookingCounts[editingCampaignId]??0)>0);
  return <div className="space-y-6">
    <div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#6d836f]">Store growth · {storeName}</p><h1 className="mt-1 text-2xl font-semibold text-[#20382c]">Loyalty & Group Buying</h1><p className="mt-2 text-sm text-[#68756b]">Create category-wise offers or club several products into one deal bucket. Set a discount and customer/total quantity limits for each item, with an automatic expiry.</p></div>
    {error?<p role="alert" className="rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p>:null}
    <section className="rounded-2xl border border-[#dbe0d7] bg-white p-5"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#eaf4e8] text-[#315e45]"><Award className="h-5 w-5"/></span><div><h2 className="font-semibold">Store loyalty programme</h2><p className="text-xs text-[#68756b]">Points are awarded automatically after eligible orders are delivered.</p></div></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3"><label className="text-xs font-semibold text-[#52665a]">Programme name<input value={programName} onChange={e=>setProgramName(e.target.value)} maxLength={80} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label><label className="text-xs font-semibold text-[#52665a]">Points per ₹100<input type="number" min="1" max="100" value={pointsRate} onChange={e=>setPointsRate(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label><label className="text-xs font-semibold text-[#52665a]">Minimum order (₹)<input type="number" min="0" step="1" value={minimumOrder} onChange={e=>setMinimumOrder(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label></div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-[11px] text-[#778077]">{program?"Current programme active":"No loyalty programme configured yet"}. Points are store-specific and non-transferable.</p><button disabled={!canManage||saving||loading} onClick={()=>void saveProgram()} className="rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{saving?"Saving…":"Save loyalty settings"}</button></div>
    </section>
    <section className="rounded-2xl border border-[#dbe0d7] bg-white p-5"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#f7efdc] text-[#8a6834]"><Users className="h-5 w-5"/></span><div><h2 className="font-semibold">{editingCampaignId?"Edit mart deal bucket":"Build a mart deal bucket"}</h2>{editingHasBookings?<p className="mt-2 rounded-lg bg-[#fff7e6] p-2 text-[11px] text-[#8a6834]">This deal already has customer bookings. Product/category discounts and quantity limits are locked; you can still update the title, description and schedule.</p>:null}<p className="text-xs text-[#68756b]">Add one or many products or a whole category. Customers can choose eligible items from the bucket; each item keeps its own discount and quantity limits.</p></div></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-[#52665a] sm:col-span-2">Deal title<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={160} placeholder="e.g. Weekend family essentials" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label><label className="text-xs font-semibold text-[#52665a] sm:col-span-2">Description<input value={description} onChange={e=>setDescription(e.target.value)} maxLength={2000} placeholder="What makes this offer special?" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label>
        <div className="flex gap-2"><select value={productChoice} onChange={e=>setProductChoice(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-[#d9ddd3] bg-white px-3 py-2.5 text-xs">{offers.map(o=>{const p=getProduct(o),s=getSku(o);return <option key={o.sku_id} value={o.sku_id}>{p?.title??"Product"} · {s?.pack_size_label??s?.sku_code??"SKU"}</option>;})}</select><button type="button" disabled={!offers.length||saving||editingHasBookings} onClick={()=>addItem("product")} className="rounded-xl border border-[#cbd8c8] px-3 text-xs font-bold">Add product</button></div>
        <div className="flex gap-2"><select value={categoryChoice} onChange={e=>setCategoryChoice(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-[#d9ddd3] bg-white px-3 py-2.5 text-xs">{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><button type="button" disabled={!categories.length||saving||editingHasBookings} onClick={()=>addItem("category")} className="rounded-xl border border-[#cbd8c8] px-3 text-xs font-bold">Add category</button></div>
        <label className="text-xs font-semibold text-[#52665a]">Starts at<input type="datetime-local" value={startsAt} onChange={e=>setStartsAt(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label><label className="text-xs font-semibold text-[#52665a]">Auto close at<input type="datetime-local" value={endsAt} onChange={e=>setEndsAt(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label>
      </div>
      <div className="mt-4 space-y-3">{draftItems.map(item=><div key={item.key} className="rounded-xl border border-[#e1e6dc] bg-[#f8faf6] p-3"><div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">{item.label}</p><button type="button" disabled={editingHasBookings} onClick={()=>setDraftItems(v=>v.filter(x=>x.key!==item.key))} aria-label="Remove item"><Trash2 className="h-4 w-4 text-[#9a4934]"/></button></div><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"><label className="text-[11px] font-semibold text-[#52665a]">Discount %<input type="number" min="1" max="90" value={item.discount_percent} disabled={editingHasBookings} onChange={e=>updateItem(item.key,"discount_percent",e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[11px] font-semibold text-[#52665a]">Max / customer<input type="number" min="0.001" step="0.001" value={item.max_quantity_per_customer} disabled={editingHasBookings} onChange={e=>updateItem(item.key,"max_quantity_per_customer",e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[11px] font-semibold text-[#52665a]">Total cap (optional)<input type="number" min="0.001" step="0.001" value={item.max_total_quantity} disabled={editingHasBookings} onChange={e=>updateItem(item.key,"max_total_quantity",e.target.value)} placeholder="No cap" className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label></div></div>)}</div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="max-w-2xl text-[11px] leading-5 text-[#778077]">Bookings save a price snapshot; they do not collect payment or reserve stock. After expiry, customers confirm a COD order from Customer → Group Buying. That order enters your normal Orders → POS billing → Delivery flow. All valid bookings can proceed; there is no minimum target.</p><button disabled={!canManage||saving||!draftItems.length} onClick={()=>void createCampaign()} className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50"><PlusCircle className="h-4 w-4"/>Publish deal bucket</button></div>
    </section>
    <section className="rounded-2xl border border-[#dbe0d7] bg-white p-5"><div className="flex items-center gap-2"><Layers3 className="h-5 w-5 text-[#315e45]"/><h2 className="font-semibold">Your deal buckets</h2></div>{loading?<p className="mt-3 text-xs text-[#68756b]">Loading campaigns…</p>:campaigns.length?<div className="mt-4 space-y-3">{campaigns.map(c=><div key={c.id} className="rounded-xl bg-[#f7f8f4] p-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold">{c.title}</p><p className="mt-1 text-[11px] text-[#68756b]">{bookingCounts[c.id]??0} customer bookings · closes {new Date(c.ends_at).toLocaleString("en-IN")}</p></div><span className="rounded-full bg-white px-3 py-1 text-[10px] font-bold capitalize text-[#315e45]">{c.status}</span></div>{c.status!=="completed"&&c.status!=="cancelled"&&new Date(c.ends_at)>new Date()?<button type="button" onClick={()=>editCampaign(c)} className="mt-2 rounded-full border border-[#cbd8c8] px-3 py-2 text-[10px] font-semibold">Edit / reschedule</button>:null}{(bookingSummaries[c.id]??[]).map(b=><div key={b.booking_id} className="mt-3 rounded-lg border border-[#e3e8df] bg-white p-3"><p className="text-xs font-semibold">{b.customer_name} · {new Date(b.booked_at).toLocaleString("en-IN")}</p>{b.items.map(x=><p key={x.sku_id} className="mt-1 text-[11px] text-[#68756b]">{x.product_name} · {x.quantity} × ₹{(Number(x.deal_price_paise)/100).toLocaleString("en-IN",{maximumFractionDigits:2})}</p>)}</div>)}</div>)}</div>:<p className="mt-3 text-xs text-[#68756b]">No group deals created for this store yet.</p>}</section>
    {!canManage?<p className="text-xs text-[#8a6834]">Your store role can view growth settings, but only an owner, admin or manager can change them.</p>:null}
  </div>;
}
