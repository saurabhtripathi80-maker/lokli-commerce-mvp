import React,{useCallback,useEffect,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";

type Warehouse={id:string;name:string;warehouse_code:string;city:string|null;state:string|null;service_pincodes:string[];is_default:boolean;is_active:boolean};
type Stock={id:string;available_quantity:number;reserved_quantity:number;reorder_level:number;expires_on:string|null;warehouse_id:string};
export function CompanyAdminSupplierWarehouseSummary({organizationId}:{organizationId:string}){
 const [warehouses,setWarehouses]=useState<Warehouse[]>([]);
 const [stock,setStock]=useState<Stock[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const refresh=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const db=getSupabaseClient();
   const [w,s]=await Promise.all([
    db.from("supplier_warehouses").select("id,name,warehouse_code,city,state,service_pincodes,is_default,is_active").eq("supplier_organization_id",organizationId).order("name"),
    db.from("supplier_warehouse_stock").select("id,available_quantity,reserved_quantity,reorder_level,expires_on,warehouse_id").eq("supplier_organization_id",organizationId)
   ]);
   if(w.error)throw w.error;if(s.error)throw s.error;
   setWarehouses((w.data??[]) as Warehouse[]);setStock((s.data??[]) as Stock[]);
  }catch(e){setError(e instanceof Error?e.message:"Supplier warehouse visibility is unavailable for this Admin role.");}
  finally{setLoading(false);}
 },[organizationId]);
 useEffect(()=>{void refresh();},[refresh]);
 const low=stock.filter(x=>Number(x.available_quantity)-Number(x.reserved_quantity)<=Number(x.reorder_level)).length;
 const expiring=stock.filter(x=>x.expires_on&&new Date(x.expires_on+"T00:00:00").getTime()<=Date.now()+30*86400000).length;
 return <div className="rounded-xl border border-[#e5ece4] p-3">
  <div className="flex items-center justify-between gap-2"><div><h4 className="text-xs font-semibold">Warehouse & stock oversight</h4><p className="text-[9px] text-[#87948a]">Read-only Admin visibility into supplier locations, availability and batch alerts.</p></div><button type="button" onClick={()=>void refresh()} disabled={loading} className="rounded-lg border px-2 py-1 text-[9px] font-semibold">Refresh</button></div>
  {error?<p role="status" className="mt-2 text-[10px] text-[#87948a]">{error}</p>:<><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="rounded-lg bg-[#f7faf6] p-2"><p className="text-[9px] text-[#87948a]">Warehouses</p><strong>{warehouses.length}</strong></div><div className="rounded-lg bg-[#f7faf6] p-2"><p className="text-[9px] text-[#87948a]">Active locations</p><strong>{warehouses.filter(w=>w.is_active).length}</strong></div><div className="rounded-lg bg-[#fff8ec] p-2"><p className="text-[9px] text-[#927044]">Low stock lines</p><strong>{low}</strong></div><div className="rounded-lg bg-[#fff8ec] p-2"><p className="text-[9px] text-[#927044]">Expiry within 30 days</p><strong>{expiring}</strong></div></div>
  {warehouses.length?<div className="mt-2 space-y-1">{warehouses.map(w=><div key={w.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-[#edf1ec] p-2 text-[10px]"><span className="font-semibold">{w.name} {w.is_default?"· Default":""}</span><span className="text-[#87948a]">{[w.city,w.state].filter(Boolean).join(", ")||"Location not specified"} · {w.service_pincodes?.join(", ")||"No service pincodes"} · {w.is_active?"Active":"Paused"}</span></div>)}</div>:<p className="mt-2 text-[10px] text-[#87948a]">No supplier warehouses have been recorded yet.</p>}</>}
 </div>;
}
