import React,{useCallback,useEffect,useMemo,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {SupplierProcurementPanel} from "@/components/SupplierProcurementPanel";
import {AlertTriangle,ArrowRight,Plus,RefreshCw,ShoppingCart,Trash2} from "lucide-react";
import {toast} from "sonner";

type Supplier={id:string;name:string;legal_name:string|null;gstin:string|null};
type SKU={id:string;sku_code:string;barcode:string|null;pack_size_label:string|null;quantity_unit:string;mrp_paise:number;gst_rate:number;hsn_code:string|null;product_id:string;title:string;brand_name:string|null};
type Inventory={sku_id:string;on_hand_quantity:number;reserved_quantity:number;reorder_level:number};
type StockRow={sku:SKU;inventory:Inventory};
type DraftLine={id:string;sku_id:string;quantity:string;unit_price_rupees:string};
const inr=(paise:number)=>"₹"+(paise/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const todayIndia=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
const newLine=(skuId=""):DraftLine=>({id:crypto.randomUUID(),sku_id:skuId,quantity:"1",unit_price_rupees:""});

export function SupabaseRetailerPurchasing({storeId,storeName,organizationId,organizationName,canManage=true}:{storeId:string;storeName:string;organizationId:string;organizationName:string;canManage?:boolean}){
 const {user}=useOptionalSupabaseAuth();const db=getSupabaseClient();const procurementOrgs=useMemo(()=>[{id:organizationId,name:organizationName}],[organizationId,organizationName]);
 const [suppliers,setSuppliers]=useState<Supplier[]>([]);const [catalogue,setCatalogue]=useState<SKU[]>([]);const [stock,setStock]=useState<StockRow[]>([]);
 const [selectedSupplier,setSelectedSupplier]=useState("");const [expectedDate,setExpectedDate]=useState(()=>new Date(Date.now()+3*86400000).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}));
 const [note,setNote]=useState("");const [lines,setLines]=useState<DraftLine[]>([]);const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [poCount,setPoCount]=useState(0);
 const load=useCallback(async()=>{if(!user){setLoading(false);return;}setLoading(true);
  const [supplierResult,assortmentResult,inventoryResult,poResult]=await Promise.all([
   db.rpc("list_lokli_supplier_directory",{p_store_id:storeId}),
   db.from("retailer_assortments").select("sku_id").eq("retailer_organization_id",organizationId).eq("status","active"),
   db.from("store_inventory").select("sku_id,on_hand_quantity,reserved_quantity,reorder_level").eq("store_id",storeId),
   db.from("purchase_orders").select("id,status",{count:"exact",head:true}).eq("buyer_organization_id",organizationId)
  ]);
  if(supplierResult.error)toast.error(supplierResult.error.message);else{const list=(supplierResult.data??[]) as Supplier[];setSuppliers(list);setSelectedSupplier(v=>list.some(x=>x.id===v)?v:list[0]?.id??"");}
  if(assortmentResult.error)toast.error(assortmentResult.error.message);
  if(inventoryResult.error)toast.error(inventoryResult.error.message);
  if(poResult.error)toast.error(poResult.error.message);else setPoCount(poResult.count??0);
  const ids=(assortmentResult.data??[]).map((x:any)=>x.sku_id);
  if(!ids.length){setCatalogue([]);setStock([]);setLoading(false);return;}
  const [skuResult]=await Promise.all([db.from("product_skus").select("id,sku_code,barcode,pack_size_label,quantity_unit,mrp_paise,gst_rate,hsn_code,product_id").in("id",ids).eq("status","active")]);
  if(skuResult.error){toast.error(skuResult.error.message);setLoading(false);return;}
  const skuRows=(skuResult.data??[]) as Omit<SKU,"title"|"brand_name">[];
  const {data:products,error:productError}=await db.from("products").select("id,title,brand_name").in("id",Array.from(new Set(skuRows.map(x=>x.product_id)))).eq("status","active");
  if(productError)toast.error(productError.message);
  const productMap=new Map((products??[]).map((p:any)=>[p.id,p]));
  const full=skuRows.flatMap(s=>{const p=productMap.get(s.product_id) as any;return p?[{...s,title:p.title,brand_name:p.brand_name} as SKU]:[];}).sort((a,b)=>a.title.localeCompare(b.title));
  const invMap=new Map(((inventoryResult.data??[]) as Inventory[]).map(x=>[x.sku_id,x]));
  setCatalogue(full);setStock(full.map(s=>({sku:s,inventory:invMap.get(s.id)??{sku_id:s.id,on_hand_quantity:0,reserved_quantity:0,reorder_level:0}})));
  setLoading(false);
 },[user,storeId,organizationId]);
 useEffect(()=>{void load();},[load]);
 const lowStock=useMemo(()=>stock.map(row=>{const on=Number(row.inventory.on_hand_quantity),reserved=Number(row.inventory.reserved_quantity),available=on-reserved,reorder=Number(row.inventory.reorder_level);const needs=reorder>0?available<=reorder:available<=0;const suggested=Math.max(1,Math.ceil(Math.max(reorder*2,available+reorder)-available));return {...row,available,reorder,needs,suggested};}).filter(x=>x.needs).sort((a,b)=>a.available-b.available),[stock]);
 const total=useMemo(()=>lines.reduce((sum,line)=>sum+(Number(line.quantity)||0)*Math.round((Number(line.unit_price_rupees)||0)*100),0),[lines]);
 const addLine=(skuId="")=>setLines(v=>[...v,newLine(skuId)]);
 const addSuggestion=(skuId:string,quantity:number)=>setLines(v=>{const found=v.find(x=>x.sku_id===skuId);return found?v.map(x=>x.sku_id===skuId?{...x,quantity:String(Math.max(Number(x.quantity)||0,quantity))}:x):[...v,{...newLine(skuId),quantity:String(quantity)}];});
 const updateLine=(id:string,key:keyof DraftLine,value:string)=>setLines(v=>v.map(x=>x.id===id?{...x,[key]:value}:x));
 const createPO=async()=>{if(!canManage){toast.error("You do not have purchasing permission.");return;}if(!selectedSupplier){toast.error("Select a supplier.");return;}if(!expectedDate||expectedDate<todayIndia()){toast.error("Expected delivery date must be today or later.");return;}if(!lines.length){toast.error("Add at least one product.");return;}if(lines.some(x=>!x.sku_id||!Number.isFinite(Number(x.quantity))||Number(x.quantity)<=0||Number(Number(x.quantity).toFixed(3))!==Number(x.quantity)||x.unit_price_rupees===""||!Number.isFinite(Number(x.unit_price_rupees))||Number(x.unit_price_rupees)<0||Number(Number(x.unit_price_rupees).toFixed(2))!==Number(x.unit_price_rupees))){toast.error("Each PO line needs a product, valid quantity and unit price.");return;}const skuIds=lines.map(x=>x.sku_id);if(new Set(skuIds).size!==skuIds.length){toast.error("A product can appear only once. Combine its quantity in one line.");return;}
  setSaving(true);const {data,error}=await db.rpc("create_lokli_manual_purchase_order",{p_store_id:storeId,p_supplier_organization_id:selectedSupplier,p_expected_delivery_date:expectedDate,p_items:lines.map(x=>({sku_id:x.sku_id,quantity:Number(x.quantity),unit_price_paise:Math.round(Number(x.unit_price_rupees)*100)})),p_note:note.trim()||null,p_idempotency_key:crypto.randomUUID()});
  if(error)toast.error(error.message);else{toast.success(`Purchase order ${data?.purchase_order_number||""} created and sent for supplier confirmation.`);setLines([]);setNote("");await load();}
  setSaving(false);
 };
 const supplierName=(id:string)=>suppliers.find(x=>x.id===id)?.name??"Supplier";
 return <section className="mt-6">
  <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Live procurement · Supabase</p><h2 className="mt-2 text-3xl font-semibold tracking-[-.05em]">Purchasing & replenishment</h2><p className="mt-1 text-sm text-[#68736a]">{storeName} · Purchase orders, supplier confirmation, dispatch and GRN</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button></div>
  <div className="mt-5 grid gap-3 sm:grid-cols-3"><article className="rounded-2xl border border-[#dbe0d7] bg-white p-4"><p className="text-xs text-[#718176]">Active assortment SKUs</p><p className="mt-2 text-2xl font-semibold">{catalogue.length.toLocaleString("en-IN")}</p></article><article className="rounded-2xl border border-[#efdcb1] bg-[#fff9ed] p-4"><p className="text-xs text-[#806d43]">Reorder required</p><p className="mt-2 text-2xl font-semibold">{lowStock.length.toLocaleString("en-IN")}</p></article><article className="rounded-2xl border border-[#dbe0d7] bg-white p-4"><p className="text-xs text-[#718176]">Purchase orders</p><p className="mt-2 text-2xl font-semibold">{poCount.toLocaleString("en-IN")}</p></article></div>
  <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
   <section className="rounded-2xl border border-[#dbe0d7] bg-white p-4"><div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-[#a16d2b]"/><h3 className="font-semibold">Live reorder suggestions</h3></div><p className="mt-1 text-xs text-[#718176]">Based on physical stock minus reserved stock and your configured reorder levels. Suggested quantities are starting points; retailer decides the final PO quantity.</p>
    {loading?<p className="mt-4 text-xs text-[#718176]">Loading inventory…</p>:lowStock.length?<div className="mt-3 max-h-[460px] space-y-2 overflow-auto">{lowStock.map(row=><div key={row.sku.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#edf0e9] p-3"><div className="min-w-0"><p className="text-sm font-semibold">{row.sku.title}</p><p className="mt-1 text-[10px] text-[#718176]">{row.sku.sku_code} · {row.sku.pack_size_label||row.sku.quantity_unit} · Available {row.available} / reorder at {row.reorder}</p></div><div className="flex items-center gap-2"><span className="text-xs font-semibold">Suggest {row.suggested}</span><button type="button" onClick={()=>addSuggestion(row.sku.id,row.suggested)} className="rounded-full border px-3 py-2 text-[11px] font-semibold">Add to PO</button></div></div>)}</div>:<p className="mt-4 rounded-xl bg-[#f5f8f2] p-3 text-xs text-[#718176]">No SKUs are currently below their configured reorder level.</p>}
   </section>
   <section className="rounded-2xl border border-[#dbe0d7] bg-white p-4"><div className="flex items-center gap-2"><ShoppingCart className="h-4 w-4 text-[#42694a]"/><h3 className="font-semibold">Create supplier purchase order</h3></div><p className="mt-1 text-xs text-[#718176]">Retailer enters the proposed wholesale price. Supplier must confirm before dispatch; stock changes only when GRN is accepted.</p>
    <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-[11px] font-semibold text-[#657469]">Supplier organisation<select disabled={!canManage||loading} value={selectedSupplier} onChange={e=>setSelectedSupplier(e.target.value)} className="mt-1 w-full rounded-lg border border-[#dce2d8] bg-white p-2 text-sm"><option value="">Select supplier</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label className="text-[11px] font-semibold text-[#657469]">Expected delivery date<input disabled={!canManage} type="date" min={todayIndia()} value={expectedDate} onChange={e=>setExpectedDate(e.target.value)} className="mt-1 w-full rounded-lg border border-[#dce2d8] p-2 text-sm"/></label></div>
    {!suppliers.length&&!loading?<p className="mt-2 rounded-lg bg-[#fff8e9] p-2 text-[11px] text-[#8a6b38]">No active supplier organisations are available yet. Supplier onboarding must be completed before a PO can be sent.</p>:null}
    <div className="mt-3 flex items-center justify-between gap-2"><p className="text-xs font-semibold">PO items ({lines.length})</p><button type="button" disabled={!canManage||!catalogue.length} onClick={()=>addLine()} className="inline-flex items-center gap-1 rounded-full border px-3 py-2 text-[11px] font-semibold"><Plus className="h-3 w-3"/>Add product</button></div>
    <div className="mt-2 space-y-2">{lines.map((line,index)=>{const sku=catalogue.find(x=>x.id===line.sku_id);return <div key={line.id} className="rounded-xl border border-[#edf0e9] p-3"><div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold">Line {index+1}</p><button type="button" onClick={()=>setLines(v=>v.filter(x=>x.id!==line.id))} className="text-xs text-red-600"><Trash2 className="inline h-3 w-3"/> Remove</button></div><label className="mt-2 block text-[10px] font-semibold text-[#718176]">Product / SKU<select disabled={!canManage} value={line.sku_id} onChange={e=>updateLine(line.id,"sku_id",e.target.value)} className="mt-1 w-full rounded-lg border p-2 text-xs"><option value="">Select product</option>{catalogue.map(s=><option key={s.id} value={s.id}>{s.title} · {s.sku_code} · {s.pack_size_label||s.quantity_unit}</option>)}</select></label><div className="mt-2 grid grid-cols-2 gap-2"><label className="text-[10px] text-[#718176]">Quantity<input disabled={!canManage} type="number" min="0.001" step="0.001" value={line.quantity} onChange={e=>updateLine(line.id,"quantity",e.target.value)} className="mt-1 w-full rounded-lg border p-2 text-xs"/></label><label className="text-[10px] text-[#718176]">Proposed rate / unit (₹)<input disabled={!canManage} type="number" min="0" step="0.01" value={line.unit_price_rupees} onChange={e=>updateLine(line.id,"unit_price_rupees",e.target.value)} className="mt-1 w-full rounded-lg border p-2 text-xs"/></label></div>{sku?<p className="mt-2 text-[10px] text-[#718176]">HSN {sku.hsn_code||"Not set"} · GST {sku.gst_rate}% · MRP {inr(sku.mrp_paise)}</p>:null}</div>;})}</div>
    <label className="mt-3 block text-[11px] font-semibold text-[#657469]">Note to supplier<textarea disabled={!canManage} rows={2} value={note} onChange={e=>setNote(e.target.value)} placeholder="Delivery instructions, negotiated terms, etc." className="mt-1 w-full rounded-lg border border-[#dce2d8] p-2 text-sm"/></label>
    <div className="mt-3 flex items-center justify-between gap-3 border-t pt-3"><div><p className="text-[10px] text-[#718176]">PO subtotal before GST</p><p className="text-lg font-semibold">{inr(total)}</p></div><button type="button" disabled={!canManage||saving||!lines.length||!suppliers.length} onClick={()=>void createPO()} className="rounded-full bg-[#315e45] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-40">{saving?"Creating…":"Create & send PO"}</button></div>
   </section>
  </div>
  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dbe0d7] bg-[#f7f9f5] p-4"><div><p className="text-sm font-semibold">Supplier bulk deals</p><p className="mt-1 text-xs text-[#718176]">Use multi-mart wholesale campaigns when a supplier offers a group-buy price.</p></div><a href="/retailer/supplier-group-buying" className="inline-flex items-center gap-2 rounded-full border bg-white px-4 py-2 text-xs font-semibold">Browse bulk deals <ArrowRight className="h-3.5 w-3.5"/></a></div>
  <SupplierProcurementPanel mode="retailer" orgs={procurementOrgs}/>
 </section>;
}
