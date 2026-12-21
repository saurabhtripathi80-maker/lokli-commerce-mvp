import React,{useCallback,useEffect,useState} from "react";
import {RefreshCw,RotateCcw} from "lucide-react";
import {toast} from "sonner";
import {getSupabaseClient} from "@/lib/supabase";

type Item={id:string;product_title_snapshot:string;quantity:number;billed_quantity:number;quantity_unit_snapshot:string};
type ReturnRow={id:string;return_number:string;status:string;reason:string;retailer_note:string|null;created_at:string};
type ReturnItem={id:string;requested_quantity:number;received_quantity:number;inspection_condition:string;disposition:string};
const label=(value:string)=>value.replaceAll("_"," ");

export function CustomerOrderReturnPanel({orderId,items}:{orderId:string;items:Item[]}){
 const [returns,setReturns]=useState<ReturnRow[]>([]);
 const [returnItems,setReturnItems]=useState<ReturnItem[]>([]);
 const [open,setOpen]=useState(false);
 const [reason,setReason]=useState("wrong_item");
 const [note,setNote]=useState("");
 const [quantities,setQuantities]=useState<Record<string,string>>({});
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const load=useCallback(async()=>{
  setLoading(true);
  try{
   const db=getSupabaseClient();
   const {data,error}=await db.from("customer_order_returns").select("id,return_number,status,reason,retailer_note,created_at").eq("store_order_id",orderId).order("created_at",{ascending:false});
   if(error)throw error;
   const rows=(data??[]) as ReturnRow[];setReturns(rows);
   if(rows.length){const result=await db.from("customer_order_return_items").select("id,return_id,requested_quantity,received_quantity,inspection_condition,disposition").in("return_id",rows.map(r=>r.id));if(result.error)throw result.error;setReturnItems((result.data??[]) as ReturnItem[]);}else setReturnItems([]);
  }catch(e){toast.error(e instanceof Error?e.message:"Return history could not be loaded.");}
  finally{setLoading(false);}
 },[orderId]);
 useEffect(()=>{void load();const db=getSupabaseClient();const channel=db.channel("customer-return-"+orderId).on("postgres_changes",{event:"*",schema:"public",table:"customer_order_returns",filter:"store_order_id=eq."+orderId},()=>void load()).subscribe();return()=>{void db.removeChannel(channel);};},[load,orderId]);
 const request=async()=>{
  if(busy)return;
  const lines=items.map(item=>({store_order_item_id:item.id,quantity:Number(quantities[item.id]||0)})).filter(x=>x.quantity>0);
  if(!lines.length){toast.error("Select at least one delivered item and quantity.");return;}
  setBusy(true);
  try{const {error}=await getSupabaseClient().rpc("create_lokli_customer_return_request",{p_store_order_id:orderId,p_reason:reason,p_note:note.trim()||null,p_items:lines});if(error)throw error;toast.success("Return request sent to the mart for review.");setOpen(false);setQuantities({});setNote("");await load();}
  catch(e){toast.error(e instanceof Error?e.message:"Return request could not be submitted.");}
  finally{setBusy(false);}
 };
 return <section className="mt-4 rounded-xl border border-[#dce5d9] bg-white p-3">
  <div className="flex items-center justify-between gap-2"><div><p className="text-xs font-semibold">Returns & issue resolution</p><p className="mt-1 text-[10px] text-[#718176]">Request a return within 7 days of verified delivery.</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="rounded-full border px-2.5 py-1.5 text-[10px]"><RefreshCw className="inline h-3 w-3"/> Refresh</button></div>
  {returns.map(row=><article key={row.id} className="mt-2 rounded-lg bg-[#f7f9f5] p-3"><div className="flex flex-wrap justify-between gap-2"><strong className="text-xs">{row.return_number}</strong><span className="rounded-full bg-white px-2 py-1 text-[10px] capitalize">{label(row.status)}</span></div><p className="mt-1 text-[10px] text-[#718176]">{label(row.reason)} · {new Date(row.created_at).toLocaleString("en-IN")}</p>{row.retailer_note?<p className="mt-1 text-[10px]">Mart note: {row.retailer_note}</p>:null}{returnItems.filter(i=>i.id&&returns.some(r=>r.id===row.id)).length?null:null}</article>)}
  <button type="button" onClick={()=>setOpen(v=>!v)} className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#202c46] px-3 py-2 text-[10px] font-semibold text-white"><RotateCcw className="h-3 w-3"/>{open?"Close return form":"Request a return"}</button>
  {open?<div className="mt-3 space-y-3 rounded-lg border border-[#e4e9e1] p-3">
   <label className="block text-[11px] font-semibold">Reason<select value={reason} onChange={e=>setReason(e.target.value)} className="mt-1 w-full rounded-lg border p-2 text-xs"><option value="wrong_item">Wrong item delivered</option><option value="damaged_on_delivery">Damaged on delivery</option><option value="quality_issue">Quality issue</option><option value="other">Other</option></select></label>
   <div className="space-y-2">{items.filter(i=>Number(i.billed_quantity)>0).map(item=><label key={item.id} className="flex items-center justify-between gap-3 rounded-lg bg-[#f8faf7] p-2"><span className="min-w-0 text-[11px]"><strong>{item.product_title_snapshot}</strong><span className="block text-[10px] text-[#718176]">Delivered/billed: {Number(item.billed_quantity)} {item.quantity_unit_snapshot}</span></span><input aria-label={"Return quantity for "+item.product_title_snapshot} type="number" min="0" max={Number(item.billed_quantity)} step="0.001" value={quantities[item.id]??"0"} onChange={e=>setQuantities(v=>({...v,[item.id]:e.target.value}))} className="w-20 rounded-lg border bg-white px-2 py-1.5 text-center text-xs"/></label>)}</div>
   <textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={1000} rows={2} placeholder="Explain the issue (optional)" className="w-full rounded-lg border p-2 text-xs"/>
   <button type="button" disabled={busy} onClick={()=>void request()} className="w-full rounded-lg bg-[#1d4837] px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy?"Submitting…":"Submit return request"}</button>
   <p className="text-[10px] text-[#718176]">The mart must approve and physically inspect the returned goods. Refund/payment handling is tracked separately from this goods-return intake.</p>
  </div>:null}
 </section>;
}
