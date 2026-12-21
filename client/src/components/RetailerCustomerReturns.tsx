import React,{useCallback,useEffect,useState} from "react";
import {RefreshCw,ShieldAlert,ShieldCheck} from "lucide-react";
import {toast} from "sonner";
import {getSupabaseClient} from "@/lib/supabase";

type ReturnRow={id:string;return_number:string;store_order_id:string;status:string;reason:string;customer_note:string|null;retailer_note:string|null;created_at:string};
type ReturnItem={id:string;return_id:string;requested_quantity:number;received_quantity:number;inspection_condition:string;disposition:string;store_order_items:{product_title_snapshot:string;quantity_unit_snapshot:string}|null};
type Quarantine={id:string;return_item_id:string;sku_id:string;quantity:number;condition:string;reason:string|null;status:string;created_at:string};
const conditions=[["sealed_good","Sealed & saleable"],["damaged","Damaged"],["expired","Expired"],["broken_seal","Broken seal"],["wrong_item","Wrong item"]];
const label=(value:string)=>value.replaceAll("_"," ");

export function RetailerCustomerReturns({storeId}:{storeId:string}){
 const [rows,setRows]=useState<ReturnRow[]>([]);
 const [items,setItems]=useState<ReturnItem[]>([]);
 const [quarantine,setQuarantine]=useState<Quarantine[]>([]);
 const [conditionsById,setConditionsById]=useState<Record<string,string>>({});
 const [qtyById,setQtyById]=useState<Record<string,string>>({});
 const [expiryById,setExpiryById]=useState<Record<string,string>>({});
 const [notesById,setNotesById]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const db=getSupabaseClient();
   const [r,i,q]=await Promise.all([
    db.from("customer_order_returns").select("id,return_number,store_order_id,status,reason,customer_note,retailer_note,created_at").eq("store_id",storeId).order("created_at",{ascending:false}).limit(100),
    db.from("store_return_quarantine").select("id,return_item_id,sku_id,quantity,condition,reason,status,created_at").eq("store_id",storeId).order("created_at",{ascending:false}).limit(100)
   ]);
   if(r.error)throw r.error;if(q.error)throw q.error;
   const rr=(r.data??[]) as ReturnRow[];setRows(rr);setQuarantine((q.data??[]) as Quarantine[]);
   if(rr.length){const ir=await db.from("customer_order_return_items").select("id,return_id,requested_quantity,received_quantity,inspection_condition,disposition,store_order_items(product_title_snapshot,quantity_unit_snapshot)").in("return_id",rr.map(x=>x.id));if(ir.error)throw ir.error;setItems((ir.data??[]) as unknown as ReturnItem[]);}else setItems([]);
  }catch(e){const m=e instanceof Error?e.message:"Customer returns could not be loaded.";setError(m);toast.error(m);}
  finally{setLoading(false);}
 },[storeId]);
 useEffect(()=>{void load();const db=getSupabaseClient();const channel=db.channel("retailer-returns-"+storeId).on("postgres_changes",{event:"*",schema:"public",table:"customer_order_returns",filter:"store_id=eq."+storeId},()=>void load()).subscribe();return()=>{void db.removeChannel(channel);};},[load,storeId]);
 const respond=async(id:string,action:"approve"|"reject")=>{setBusy(id);try{const {error}=await getSupabaseClient().rpc("respond_lokli_customer_return",{p_return_id:id,p_action:action,p_note:notesById[id]||null});if(error)throw error;toast.success(action==="approve"?"Return approved. Ask customer to bring/send the item for inspection.":"Return request rejected.");await load();}catch(e){toast.error(e instanceof Error?e.message:"Return decision failed.");}finally{setBusy(null);}};
 const inspect=async(row:ReturnRow)=>{
  const lines=items.filter(i=>i.return_id===row.id).map(i=>({return_item_id:i.id,received_quantity:Number(qtyById[i.id]??i.requested_quantity),condition:conditionsById[i.id]??"sealed_good",expires_on:expiryById[i.id]||null,note:notesById[i.id]||null}));
  setBusy(row.id);
  try{const {data,error}=await getSupabaseClient().rpc("inspect_lokli_customer_return",{p_return_id:row.id,p_items:lines,p_note:notesById[row.id]||null});if(error)throw error;const result=data as {restocked_quantity?:number;quarantined_quantity?:number};toast.success("Inspection complete · saleable restocked: "+Number(result?.restocked_quantity??0)+" · quarantined: "+Number(result?.quarantined_quantity??0));await load();}
  catch(e){toast.error(e instanceof Error?e.message:"Return inspection failed.");}
  finally{setBusy(null);}
 };
 return <section className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Customer returns & inspection</h3><p className="mt-1 text-xs text-[#718176]">Approve customer requests, inspect received items, and restock only sealed saleable goods.</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="rounded-full border px-3 py-2 text-xs"><RefreshCw className="mr-1 inline h-3.5 w-3.5"/>{loading?"Loading…":"Refresh"}</button></div>
  {error?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</p>:null}
  {loading?<p className="py-6 text-center text-xs text-[#718176]">Loading return requests…</p>:rows.filter(r=>["requested","approved"].includes(r.status)).length? <div className="mt-3 space-y-3">{rows.filter(r=>["requested","approved"].includes(r.status)).map(row=><article key={row.id} className="rounded-xl border border-[#e8ece5] p-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">{row.return_number}</p><p className="mt-1 text-[10px] text-[#718176]">Order {row.store_order_id.slice(0,8)} · {label(row.reason)} · {new Date(row.created_at).toLocaleString("en-IN")}</p></div><span className="rounded-full bg-[#f2f6ef] px-2.5 py-1 text-[10px] capitalize">{label(row.status)}</span></div>
   {row.customer_note?<p className="mt-2 text-xs text-[#59665d]">Customer note: {row.customer_note}</p>:null}
   <div className="mt-3 space-y-2">{items.filter(i=>i.return_id===row.id).map(item=><div key={item.id} className="rounded-lg bg-[#f8faf7] p-3"><p className="text-xs font-semibold">{item.store_order_items?.product_title_snapshot??"Returned product"}</p><p className="mt-1 text-[10px] text-[#718176]">Requested: {Number(item.requested_quantity)} {item.store_order_items?.quantity_unit_snapshot??""}</p>{row.status==="approved"?<div className="mt-2 grid gap-2 sm:grid-cols-3"><label className="text-[10px] font-semibold">Received qty<input type="number" min="0.001" max={Number(item.requested_quantity)} step="0.001" value={qtyById[item.id]??String(item.requested_quantity)} onChange={e=>setQtyById(v=>({...v,[item.id]:e.target.value}))} className="mt-1 w-full rounded-lg border bg-white p-2 text-xs"/></label><label className="text-[10px] font-semibold">Inspection<select value={conditionsById[item.id]??"sealed_good"} onChange={e=>setConditionsById(v=>({...v,[item.id]:e.target.value}))} className="mt-1 w-full rounded-lg border bg-white p-2 text-xs">{conditions.map(c=><option value={c[0]}>{c[1]}</option>)}</select></label><label className="text-[10px] font-semibold">Expiry date (optional)<input type="date" value={expiryById[item.id]??""} onChange={e=>setExpiryById(v=>({...v,[item.id]:e.target.value}))} className="mt-1 w-full rounded-lg border bg-white p-2 text-xs"/></label></div>:null}</div>)}</div>
   <textarea value={notesById[row.id]??""} onChange={e=>setNotesById(v=>({...v,[row.id]:e.target.value}))} rows={2} maxLength={1000} placeholder="Retailer note / inspection remarks" className="mt-3 w-full rounded-lg border p-2 text-xs"/>
   {row.status==="requested"?<div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy===row.id} onClick={()=>void respond(row.id,"approve")} className="rounded-full bg-[#1d4837] px-4 py-2 text-xs font-semibold text-white">Approve return</button><button type="button" disabled={busy===row.id} onClick={()=>void respond(row.id,"reject")} className="rounded-full border border-[#e8c7b8] bg-[#fff2eb] px-4 py-2 text-xs font-semibold text-[#934b35]">Reject</button></div>:<button type="button" disabled={busy===row.id} onClick={()=>void inspect(row)} className="mt-3 rounded-full bg-[#1d4837] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy===row.id?"Saving inspection…":"Mark received & complete inspection"}</button>}
  </article>)}</div>:<p className="py-6 text-center text-xs text-[#718176]">No pending customer return requests.</p>}
  <div className="mt-5 border-t border-[#edf0ea] pt-4"><div className="flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-[#a44b35]"/><div><h4 className="text-sm font-semibold">Damage, expiry & broken-seal quarantine</h4><p className="text-[10px] text-[#718176]">These returned items are not added to saleable store inventory.</p></div></div>{quarantine.length?<div className="mt-3 space-y-2">{quarantine.map(q=><div key={q.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-[#fff8f2] p-3 text-xs"><span><strong>{Number(q.quantity)}</strong> units · {label(q.condition)}<span className="block text-[10px] text-[#718176]">{q.reason||"No inspection note"}</span></span><span className="rounded-full bg-white px-2 py-1 text-[10px] capitalize">{label(q.status)}</span></div>)}</div>:<p className="mt-3 text-xs text-[#718176]">No returned goods in quarantine.</p>}</div>
 </section>;
}

export function RetailerReturnQuarantinePanel({storeId}:{storeId:string}){
 const [rows,setRows]=useState<Quarantine[]>([]);
 const [error,setError]=useState("");
 const load=useCallback(async()=>{const {data,error}=await getSupabaseClient().from("store_return_quarantine").select("id,return_item_id,sku_id,quantity,condition,reason,status,created_at").eq("store_id",storeId).order("created_at",{ascending:false}).limit(100);if(error){setError(error.message);return;}setRows((data??[]) as Quarantine[]);},[storeId]);
 useEffect(()=>{void load();const db=getSupabaseClient();const channel=db.channel("return-quarantine-"+storeId).on("postgres_changes",{event:"*",schema:"public",table:"store_return_quarantine",filter:"store_id=eq."+storeId},()=>void load()).subscribe();return()=>{void db.removeChannel(channel);};},[load,storeId]);
 return <section className="mt-5 rounded-2xl border border-[#ead8c7] bg-white p-4"><h3 className="text-sm font-semibold">Returned goods · Damage & expiry</h3><p className="mt-1 text-xs text-[#718176]">Quarantined returns stay outside saleable stock.</p>{error?<p className="mt-2 text-xs text-red-700">{error}</p>:rows.length?<div className="mt-3 space-y-2">{rows.map(q=><div key={q.id} className="rounded-lg bg-[#fff8f2] p-3 text-xs"><strong>{Number(q.quantity)}</strong> · {label(q.condition)} · {label(q.status)}<p className="mt-1 text-[10px] text-[#718176]">{q.reason||"No inspection note"}</p></div>)}</div>:<p className="mt-3 text-xs text-[#718176]">No quarantined returns.</p>}</section>;
}
