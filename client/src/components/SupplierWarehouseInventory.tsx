import React,{useCallback,useEffect,useMemo,useState} from "react";
import {AlertTriangle,PackagePlus,RefreshCw,Warehouse} from "lucide-react";
import {toast} from "sonner";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";

type Org={id:string;name:string};
type SKU={id:string;sku_code:string;pack_size_label:string|null;products?:{title?:string}|{title?:string}[]};
type WarehouseRow={id:string;supplier_organization_id:string;warehouse_code:string;name:string;city:string|null;state:string|null;postal_code:string|null;service_pincodes:string[];delivery_days:string[];estimated_delivery_days:number|null;is_default:boolean;is_active:boolean};
type StockRow={id:string;warehouse_id:string;supplier_organization_id:string;sku_id:string;available_quantity:number;reserved_quantity:number;reorder_level:number;batch_number:string|null;manufactured_on:string|null;expires_on:string|null;updated_at:string;warehouse?:WarehouseRow|WarehouseRow[];product_skus?:SKU|SKU[]};
type MovementRow={id:string;warehouse_id:string|null;sku_id:string;purchase_order_id:string;movement_type:string;direction:string;quantity:number;note:string|null;created_at:string};
const field="mt-1 w-full rounded-xl border border-[#d9dfd4] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#315e45]";
const productLabel=(sku?:SKU)=>{const product=Array.isArray(sku?.products)?sku?.products[0]:sku?.products;return product?.title??"Catalogue product";};
const quantity=(value:number)=>Number(value||0).toLocaleString("en-IN",{maximumFractionDigits:3});

export function SupplierWarehouseInventory({orgs}:{orgs:Org[]}){
 const {user}=useOptionalSupabaseAuth();
 const [organizationId,setOrganizationId]=useState(orgs[0]?.id??"");
 const [warehouses,setWarehouses]=useState<WarehouseRow[]>([]);
 const [stock,setStock]=useState<StockRow[]>([]);
 const [movements,setMovements]=useState<MovementRow[]>([]);
 const [skus,setSkus]=useState<SKU[]>([]);
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [warehouseName,setWarehouseName]=useState("");
 const [address,setAddress]=useState("");
 const [locality,setLocality]=useState("");
 const [city,setCity]=useState("");
 const [state,setState]=useState("");
 const [postalCode,setPostalCode]=useState("");
 const [contactName,setContactName]=useState("");
 const [contactPhone,setContactPhone]=useState("");
 const [pincodes,setPincodes]=useState("");
 const [deliveryDays,setDeliveryDays]=useState("");
 const [etaDays,setEtaDays]=useState("");
 const [isDefault,setIsDefault]=useState(false);
 const [warehouseId,setWarehouseId]=useState("");
 const [skuId,setSkuId]=useState("");
 const [available,setAvailable]=useState("");
 const [reserved,setReserved]=useState("0");
 const [reorder,setReorder]=useState("0");
 const [batch,setBatch]=useState("");
 const [manufacturedOn,setManufacturedOn]=useState("");
 const [expiresOn,setExpiresOn]=useState("");
 const [search,setSearch]=useState("");

 useEffect(()=>{if(!organizationId&&orgs[0])setOrganizationId(orgs[0].id);},[orgs,organizationId]);

 const load=useCallback(async()=>{
  if(!organizationId){setWarehouses([]);setStock([]);setSkus([]);setMovements([]);return;}
  setLoading(true);
  try{
   const db=getSupabaseClient();
   const [wr,sr,kr,mr]=await Promise.all([
    db.from("supplier_warehouses").select("id,supplier_organization_id,warehouse_code,name,city,state,postal_code,service_pincodes,delivery_days,estimated_delivery_days,is_default,is_active").eq("supplier_organization_id",organizationId).order("is_default",{ascending:false}).order("name"),
    db.from("supplier_warehouse_stock").select("id,warehouse_id,supplier_organization_id,sku_id,available_quantity,reserved_quantity,reorder_level,batch_number,manufactured_on,expires_on,updated_at").eq("supplier_organization_id",organizationId).order("updated_at",{ascending:false}),
    db.from("product_skus").select("id,sku_code,pack_size_label,products(title)").eq("status","active").limit(1000),
    db.from("supplier_warehouse_stock_movements").select("id,warehouse_id,sku_id,purchase_order_id,movement_type,direction,quantity,note,created_at").eq("supplier_organization_id",organizationId).order("created_at",{ascending:false}).limit(50)
   ]);
   if(wr.error)throw wr.error;if(sr.error)throw sr.error;if(kr.error)throw kr.error;if(mr.error)throw mr.error;
   const warehouseRows=(wr.data??[]) as WarehouseRow[];
   setWarehouses(warehouseRows);setStock((sr.data??[]) as StockRow[]);setSkus((kr.data??[]) as SKU[]);setMovements((mr.data??[]) as MovementRow[]);
   setWarehouseId(current=>warehouseRows.some(w=>w.id===current)?current:warehouseRows[0]?.id??"");
   setSkuId(current=>(kr.data??[]).some((s:any)=>s.id===current)?current:(kr.data?.[0] as any)?.id??"");
  }catch(error){toast.error(error instanceof Error?error.message:"Unable to load supplier warehouse and stock records.");}
  finally{setLoading(false);}
 },[organizationId]);
 useEffect(()=>{void load();},[load]);

 const lowStock=useMemo(()=>stock.filter(row=>Number(row.available_quantity)-Number(row.reserved_quantity)<=Number(row.reorder_level)),[stock]);
 const expiring=useMemo(()=>stock.filter(row=>row.expires_on&&new Date(row.expires_on+"T00:00:00").getTime()<=Date.now()+30*86400000),[stock]);
 const visibleStock=useMemo(()=>stock.filter(row=>{
  const sku=skus.find(s=>s.id===row.sku_id);
  const q=search.trim().toLowerCase();
  return !q||productLabel(sku).toLowerCase().includes(q)||sku?.sku_code.toLowerCase().includes(q)||(row.batch_number??"").toLowerCase().includes(q);
 }),[stock,skus,search]);

 async function createWarehouse(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(!user||!organizationId||warehouseName.trim().length<2)return;
  setBusy(true);
  try{
   const db=getSupabaseClient();
   if(isDefault){const reset=await db.from("supplier_warehouses").update({is_default:false}).eq("supplier_organization_id",organizationId);if(reset.error)throw reset.error;}
   const result=await db.from("supplier_warehouses").insert({
    supplier_organization_id:organizationId,name:warehouseName.trim(),address_line1:address.trim()||null,locality:locality.trim()||null,
    city:city.trim()||null,state:state.trim()||null,postal_code:postalCode.trim()||null,contact_name:contactName.trim()||null,
    contact_phone:contactPhone.trim()||null,service_pincodes:pincodes.split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean),
    delivery_days:deliveryDays.split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean),
    estimated_delivery_days:etaDays.trim()?Number(etaDays):null,is_default:isDefault||warehouses.length===0,created_by:user.id
   });
   if(result.error)throw result.error;
   setWarehouseName("");setAddress("");setLocality("");setCity("");setState("");setPostalCode("");setContactName("");setContactPhone("");setPincodes("");setDeliveryDays("");setEtaDays("");setIsDefault(false);
   toast.success("Supplier warehouse saved.");await load();
  }catch(error){toast.error(error instanceof Error?error.message:"Warehouse could not be saved.");}
  finally{setBusy(false);}
 }

 async function saveStock(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  const qty=Number(available),held=Number(reserved),level=Number(reorder);
  if(!user||!organizationId||!warehouseId||!skuId||!Number.isFinite(qty)||qty<0||!Number.isFinite(held)||held<0||held>qty||!Number.isFinite(level)||level<0){toast.error("Enter valid stock quantities. Reserved quantity cannot exceed on-hand quantity.");return;}
  if(manufacturedOn&&expiresOn&&expiresOn<manufacturedOn){toast.error("Expiry date cannot be earlier than manufacturing date.");return;}
  setBusy(true);
  try{
   const db=getSupabaseClient();
   let lookup=db.from("supplier_warehouse_stock").select("id").eq("warehouse_id",warehouseId).eq("sku_id",skuId);
   lookup=batch.trim()?lookup.eq("batch_number",batch.trim()):lookup.is("batch_number",null);
   const existing=await lookup.maybeSingle();if(existing.error)throw existing.error;
   const values={supplier_organization_id:organizationId,warehouse_id:warehouseId,sku_id:skuId,available_quantity:qty,reserved_quantity:held,reorder_level:level,batch_number:batch.trim()||null,manufactured_on:manufacturedOn||null,expires_on:expiresOn||null,updated_by:user.id,updated_at:new Date().toISOString()};
   const result=existing.data
    ?await db.from("supplier_warehouse_stock").update(values).eq("id",existing.data.id)
    :await db.from("supplier_warehouse_stock").insert(values);
   if(result.error)throw result.error;
   setAvailable("");setReserved("0");setReorder("0");setBatch("");setManufacturedOn("");setExpiresOn("");
   toast.success("Warehouse stock updated.");await load();
  }catch(error){toast.error(error instanceof Error?error.message:"Warehouse stock could not be saved.");}
  finally{setBusy(false);}
 }

 async function setWarehouseActive(row:WarehouseRow){
  setBusy(true);
  try{const result=await getSupabaseClient().from("supplier_warehouses").update({is_active:!row.is_active,updated_at:new Date().toISOString()}).eq("id",row.id);if(result.error)throw result.error;toast.success(row.name+(row.is_active?" paused.":" activated."));await load();}
  catch(error){toast.error(error instanceof Error?error.message:"Warehouse status could not be changed.");}
  finally{setBusy(false);}
 }

 if(!orgs.length)return null;
 return <section className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5" aria-labelledby="supplier-warehouse-title">
  <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-center gap-2"><Warehouse className="h-5 w-5 text-[#55725b]"/><div><h2 id="supplier-warehouse-title" className="font-semibold">Warehouses & stock</h2><p className="text-xs text-[#68756b]">Manage supplier locations, delivery coverage, SKU availability, batch and expiry details.</p></div></div><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d9ddd3] px-3 py-2 text-xs font-semibold"><RefreshCw className="h-3.5 w-3.5"/>{loading?"Refreshing…":"Refresh"}</button></div>
  <label className="mt-4 block max-w-md text-xs font-semibold">Supplier organisation<select value={organizationId} onChange={e=>setOrganizationId(e.target.value)} className={field}>{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="rounded-xl bg-[#f7f8f4] p-3"><p className="text-[10px] text-[#68756b]">Warehouses</p><strong className="text-lg">{warehouses.length}</strong></div><div className="rounded-xl bg-[#f7f8f4] p-3"><p className="text-[10px] text-[#68756b]">Stock lines</p><strong className="text-lg">{stock.length}</strong></div><div className="rounded-xl bg-[#fff7eb] p-3"><p className="text-[10px] text-[#8a6335]">Low / reorder</p><strong className="text-lg">{lowStock.length}</strong></div><div className="rounded-xl bg-[#fff7eb] p-3"><p className="text-[10px] text-[#8a6335]">Expiry within 30 days</p><strong className="text-lg">{expiring.length}</strong></div></div>
  <div className="mt-5 grid gap-4 xl:grid-cols-2">
   <form onSubmit={createWarehouse} className="rounded-xl border border-[#e5ece4] p-4"><h3 className="text-sm font-semibold">Add warehouse / distribution point</h3><div className="mt-3 grid gap-2 sm:grid-cols-2">
    <label className="text-xs font-semibold sm:col-span-2">Warehouse name *<input required minLength={2} maxLength={120} value={warehouseName} onChange={e=>setWarehouseName(e.target.value)} className={field}/></label>
    <label className="text-xs font-semibold sm:col-span-2">Address<input value={address} onChange={e=>setAddress(e.target.value)} className={field}/></label>
    <label className="text-xs font-semibold">Locality<input value={locality} onChange={e=>setLocality(e.target.value)} className={field}/></label><label className="text-xs font-semibold">City<input value={city} onChange={e=>setCity(e.target.value)} className={field}/></label>
    <label className="text-xs font-semibold">State<input value={state} onChange={e=>setState(e.target.value)} className={field}/></label><label className="text-xs font-semibold">Pincode<input value={postalCode} onChange={e=>setPostalCode(e.target.value)} maxLength={12} className={field}/></label>
    <label className="text-xs font-semibold">Contact person<input value={contactName} onChange={e=>setContactName(e.target.value)} className={field}/></label><label className="text-xs font-semibold">Contact phone<input value={contactPhone} onChange={e=>setContactPhone(e.target.value)} className={field}/></label>
    <label className="text-xs font-semibold sm:col-span-2">Service pincodes (comma separated)<input value={pincodes} onChange={e=>setPincodes(e.target.value)} placeholder="208001, 208002, 208003" className={field}/></label>
    <label className="text-xs font-semibold">Delivery days<input value={deliveryDays} onChange={e=>setDeliveryDays(e.target.value)} placeholder="Mon, Wed, Fri" className={field}/></label><label className="text-xs font-semibold">Estimated delivery days<input type="number" min="0" max="90" value={etaDays} onChange={e=>setEtaDays(e.target.value)} className={field}/></label>
   </div><label className="mt-3 flex items-center gap-2 text-xs"><input type="checkbox" checked={isDefault||warehouses.length===0} onChange={e=>setIsDefault(e.target.checked)} disabled={warehouses.length===0}/>Set as default warehouse</label><button disabled={busy||!warehouseName.trim()} className="mt-3 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy?"Saving…":"Save warehouse"}</button></form>
   <form onSubmit={saveStock} className="rounded-xl border border-[#e5ece4] p-4"><h3 className="text-sm font-semibold">Add / update SKU stock</h3><div className="mt-3 grid gap-2 sm:grid-cols-2">
    <label className="text-xs font-semibold sm:col-span-2">Warehouse<select required value={warehouseId} onChange={e=>setWarehouseId(e.target.value)} className={field}><option value="">Select warehouse</option>{warehouses.filter(w=>w.is_active).map(w=><option key={w.id} value={w.id}>{w.name} · {w.warehouse_code}</option>)}</select></label>
    <label className="text-xs font-semibold sm:col-span-2">Product / SKU<select required value={skuId} onChange={e=>setSkuId(e.target.value)} className={field}><option value="">Select SKU</option>{skus.map(s=><option key={s.id} value={s.id}>{productLabel(s)} · {s.pack_size_label||s.sku_code} · {s.sku_code}</option>)}</select></label>
    <label className="text-xs font-semibold">On-hand quantity *<input required type="number" min="0" step="0.001" value={available} onChange={e=>setAvailable(e.target.value)} className={field}/></label><label className="text-xs font-semibold">Reserved quantity<input type="number" min="0" max={available||undefined} step="0.001" value={reserved} onChange={e=>setReserved(e.target.value)} className={field}/></label><label className="text-xs font-semibold">Reorder level<input type="number" min="0" step="0.001" value={reorder} onChange={e=>setReorder(e.target.value)} className={field}/></label>
    <label className="text-xs font-semibold">Batch / lot number<input value={batch} onChange={e=>setBatch(e.target.value)} maxLength={80} className={field}/></label><label className="text-xs font-semibold">Manufacturing date<input type="date" value={manufacturedOn} onChange={e=>setManufacturedOn(e.target.value)} className={field}/></label>
    <label className="text-xs font-semibold">Expiry / best before<input type="date" value={expiresOn} onChange={e=>setExpiresOn(e.target.value)} className={field}/></label>
   </div><p className="mt-2 text-[10px] text-[#68756b]">Existing warehouse + SKU + batch combinations update the same stock line. Net available for orders is calculated as on-hand quantity minus the reserved quantity you enter.</p><button disabled={busy||!warehouses.some(w=>w.id===warehouseId&&w.is_active)||!skuId||available.trim()===""} className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"><PackagePlus className="h-4 w-4"/>{busy?"Saving…":"Save stock"}</button></form>
  </div>
  <div className="mt-5"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Warehouse directory</h3><span className="text-[10px] text-[#68756b]">{warehouses.length} location(s)</span></div>{warehouses.length===0?<p className="mt-2 rounded-xl bg-[#f7f8f4] p-4 text-xs text-[#68756b]">No warehouse yet. Add your first supplier distribution point above.</p>:<div className="mt-2 grid gap-2 md:grid-cols-2">{warehouses.map(w=><article key={w.id} className="rounded-xl border border-[#edf0e9] p-3"><div className="flex items-start justify-between gap-2"><div><p className="text-sm font-semibold">{w.name} {w.is_default?<span className="ml-1 rounded-full bg-[#edf5eb] px-2 py-0.5 text-[9px]">Default</span>:null}</p><p className="text-[10px] text-[#68756b]">{w.warehouse_code} · {[w.city,w.state,w.postal_code].filter(Boolean).join(", ")||"Location details not added"}</p><p className="mt-1 text-[10px] text-[#68756b]">Pincodes: {w.service_pincodes?.join(", ")||"Not specified"} · ETA {w.estimated_delivery_days??"—"} days</p></div><button type="button" disabled={busy} onClick={()=>void setWarehouseActive(w)} className="rounded-full border border-[#d9ddd3] px-3 py-1.5 text-[10px] font-semibold">{w.is_active?"Pause":"Activate"}</button></div></article>)}</div>}</div>
  <div className="mt-5"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Stock by warehouse / batch</h3><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search product, SKU or batch" className="max-w-xs rounded-xl border border-[#d9dfd4] px-3 py-2 text-xs"/></div>{visibleStock.length===0?<p className="mt-2 rounded-xl bg-[#f7f8f4] p-4 text-xs text-[#68756b]">No stock lines recorded for this supplier.</p>:<div className="mt-2 overflow-x-auto rounded-xl border border-[#edf0e9]"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-[#f7f8f4] text-[#68756b]"><tr>{["Product / SKU","Warehouse","Batch","On hand","Reserved","Net available","Reorder level","Expiry"].map(x=><th key={x} className="px-3 py-2 font-semibold">{x}</th>)}</tr></thead><tbody>{visibleStock.map(row=>{const sku=skus.find(s=>s.id===row.sku_id),warehouse=warehouses.find(w=>w.id===row.warehouse_id),net=Number(row.available_quantity)-Number(row.reserved_quantity);return <tr key={row.id} className="border-t border-[#edf0e9]"><td className="px-3 py-2"><p className="font-semibold">{productLabel(sku)}</p><p className="text-[10px] text-[#68756b]">{sku?.sku_code??"SKU"}</p></td><td className="px-3 py-2">{warehouse?.name??"Warehouse"}</td><td className="px-3 py-2">{row.batch_number||"—"}</td><td className="px-3 py-2 tabular-nums">{quantity(Number(row.available_quantity))}</td><td className="px-3 py-2 tabular-nums">{quantity(Number(row.reserved_quantity))}</td><td className="px-3 py-2 tabular-nums font-semibold">{quantity(net)}{net<=Number(row.reorder_level)?<AlertTriangle className="ml-1 inline h-3 w-3 text-amber-600"/>:null}</td><td className="px-3 py-2 tabular-nums">{quantity(Number(row.reorder_level))}</td><td className="px-3 py-2">{row.expires_on?new Date(row.expires_on+"T00:00:00").toLocaleDateString("en-IN"):"—"}</td></tr>;})}</tbody></table></div>}</div>
  <div className="mt-5"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Dispatch stock movement ledger</h3><span className="text-[10px] text-[#68756b]">Latest {movements.length} movement(s)</span></div>{movements.length===0?<p className="mt-2 rounded-xl bg-[#f7f8f4] p-4 text-xs text-[#68756b]">No dispatch movements recorded yet. Dispatch deductions and any untracked test-phase shortfalls will appear here.</p>:<div className="mt-2 overflow-x-auto rounded-xl border border-[#edf0e9]"><table className="w-full min-w-[680px] text-left text-xs"><thead className="bg-[#f7f8f4] text-[#68756b]"><tr>{["Date","Product / SKU","Warehouse","Movement","Quantity","Purchase order","Note"].map(x=><th key={x} className="px-3 py-2 font-semibold">{x}</th>)}</tr></thead><tbody>{movements.map(m=>{const sku=skus.find(s=>s.id===m.sku_id),warehouse=warehouses.find(w=>w.id===m.warehouse_id);return <tr key={m.id} className="border-t border-[#edf0e9]"><td className="px-3 py-2 whitespace-nowrap">{new Date(m.created_at).toLocaleString("en-IN")}</td><td className="px-3 py-2"><p className="font-semibold">{productLabel(sku)}</p><p className="text-[10px] text-[#68756b]">{sku?.sku_code??"SKU"}</p></td><td className="px-3 py-2">{warehouse?.name??"Untracked / not allocated"}</td><td className="px-3 py-2">{m.movement_type.replaceAll("_"," ")}</td><td className="px-3 py-2 tabular-nums font-semibold">{m.direction==="out"?"−":"+"}{quantity(Number(m.quantity))}</td><td className="px-3 py-2">{m.purchase_order_id.slice(0,8)}</td><td className="px-3 py-2">{m.note??"—"}</td></tr>;})}</tbody></table></div>}</div>
 </section>;
}
