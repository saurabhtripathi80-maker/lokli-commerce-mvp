import React, { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";

type Payment = { id:string; sale_id:string; payment_method:string; amount_paise:number; reference_note:string|null; created_at:string };
type Sale = { id:string; sale_number:string; source_order_number:string|null; grand_total_paise:number };
type Refund = { id:string; payment_id:string; sale_id:string; amount_paise:number; refund_method:string; reference_note:string|null; reason:string; created_at:string };
const money=(v:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(v||0)/100);
const when=(v:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(v));
const modes=["cash","upi","card","bank_transfer","cheque","wallet","other"];

export function SupabasePaymentRefunds({storeId}:{storeId:string}){
 const [payments,setPayments]=useState<Payment[]>([]);
 const [sales,setSales]=useState<Sale[]>([]);
 const [refunds,setRefunds]=useState<Refund[]>([]);
 const [refundTotals,setRefundTotals]=useState<Record<string,number>>({});
 const [selectedId,setSelectedId]=useState("");
 const [amount,setAmount]=useState("");
 const [method,setMethod]=useState("upi");
 const [reference,setReference]=useState("");
 const [reason,setReason]=useState("");
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const load=useCallback(async()=>{
  setLoading(true);
  try{
   const db=getSupabaseClient();
   const [p,r]=await Promise.all([
    db.from("pos_payments").select("id,sale_id,payment_method,amount_paise,reference_note,created_at").eq("store_id",storeId).order("created_at",{ascending:false}).limit(200),
    db.from("pos_payment_refunds").select("id,payment_id,sale_id,amount_paise,refund_method,reference_note,reason,created_at").eq("store_id",storeId).order("created_at",{ascending:false}).limit(200)
   ]);
   if(p.error)throw p.error;if(r.error)throw r.error;
   const ps=(p.data||[]) as Payment[], rs=(r.data||[]) as Refund[];
   const paymentIds=ps.map(x=>x.id);
   const totals:Record<string,number>={};
   const pageSize=1000;
   if(paymentIds.length){
    let offset=0;
    while(true){
     const page=await db.from("pos_payment_refunds").select("id,payment_id,amount_paise")
      .eq("store_id",storeId).in("payment_id",paymentIds)
      .order("created_at",{ascending:true}).order("id",{ascending:true})
      .range(offset,offset+pageSize-1);
     if(page.error)throw page.error;
     const rows=page.data||[];
     for(const row of rows)totals[row.payment_id]=(totals[row.payment_id]||0)+Number(row.amount_paise);
     if(rows.length<pageSize)break;
     offset+=pageSize;
    }
   }
   const saleIds=Array.from(new Set([...ps.map(x=>x.sale_id),...rs.map(x=>x.sale_id)]));
   const sr=saleIds.length?await db.from("pos_sales").select("id,sale_number,source_order_number,grand_total_paise").eq("store_id",storeId).in("id",saleIds):{data:[],error:null};
   if(sr.error)throw sr.error;
   setPayments(ps);setRefunds(rs);setRefundTotals(totals);setSales((sr.data||[]) as Sale[]);
   setSelectedId(current=>current&&ps.some(x=>x.id===current)?current:ps[0]?.id||"");
  }catch(e){toast.error(e instanceof Error?e.message:"Refund register could not be loaded.");}
  finally{setLoading(false);}
 },[storeId]);
 useEffect(()=>{void load();},[load]);
 const salesById=useMemo(()=>new Map(sales.map(s=>[s.id,s])),[sales]);
 const refundedByPayment=refundTotals;
 const selected=payments.find(p=>p.id===selectedId)||null;
 const remaining=selected?Math.max(0,Number(selected.amount_paise)-(refundedByPayment[selected.id]||0)):0;
 const record=async()=>{
  if(!selected)return;
  const paise=Math.round(Number(amount)*100);
  if(!Number.isSafeInteger(paise)||paise<=0||paise>remaining){toast.error("Refund must be within the remaining refundable amount.");return;}
  if(reason.trim().length<3){toast.error("Enter a refund reason.");return;}
  setSaving(true);
  try{
   const {error}=await getSupabaseClient().rpc("record_lokli_pos_payment_refund",{
    p_payment_id:selected.id,p_amount_paise:paise,p_refund_method:method,
    p_reference_note:reference.trim()||null,p_reason:reason.trim(),p_request_id:crypto.randomUUID()
   });
   if(error)throw error;
   toast.success("Issued refund recorded in the store ledger. No money transfer was initiated by Lokli.");
   setAmount("");setReference("");setReason("");await load();
  }catch(e){toast.error(e instanceof Error?e.message:"Refund could not be recorded.");}
  finally{setSaving(false);}
 };
 return <section className="mt-5 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#6d836f]">Refund controls</p><h3 className="mt-1 text-lg font-semibold">Refund register</h3><p className="mt-1 text-xs text-[#718176]">Record a refund only after it has actually been issued outside Lokli. Balances include full refund history for the listed payments.</p></div>
   <button type="button" onClick={()=>void load()} disabled={loading||saving} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] px-3 py-2 text-xs font-semibold"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button>
  </div>
  <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1fr]">
   <div className="rounded-xl bg-[#f7f9f5] p-3">
    <h4 className="text-sm font-semibold">Original payment</h4>
    <label className="mt-3 block text-xs font-semibold text-[#526257]">Select POS payment
     <select value={selectedId} onChange={e=>{const p=payments.find(x=>x.id===e.target.value);setSelectedId(e.target.value);setAmount(p?String(Math.max(0,Number(p.amount_paise)-(refundedByPayment[p.id]||0))/100):"");setMethod(p&&modes.includes(p.payment_method)?p.payment_method:"upi");}} className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white px-3 py-2.5 text-sm">
      {payments.map(p=>{const sale=salesById.get(p.sale_id);const left=Math.max(0,Number(p.amount_paise)-(refundedByPayment[p.id]||0));return <option key={p.id} value={p.id}>{sale?.sale_number||"POS bill"} · {p.payment_method.toUpperCase()} · {money(left)} refundable</option>;})}
     </select>
    </label>
    {selected?<div className="mt-3 space-y-1 text-xs text-[#718176]"><p>Original receipt: <strong className="text-[#20382c]">{salesById.get(selected.sale_id)?.sale_number||"—"}</strong></p><p>Original paid: <strong className="text-[#20382c]">{money(Number(selected.amount_paise))}</strong></p><p>Already refunded: <strong className="text-[#20382c]">{money(refundedByPayment[selected.id]||0)}</strong></p><p>Remaining refundable: <strong className="text-[#20382c]">{money(remaining)}</strong></p></div>:<p className="mt-3 text-xs text-[#718176]">{loading?"Loading payment records…":"No POS payment records found."}</p>}
   </div>
   <div className="rounded-xl border border-[#e7ece4] p-3">
    <h4 className="text-sm font-semibold">Record issued refund</h4>
    <label className="mt-3 block text-xs font-semibold text-[#526257]">Refund amount (₹)<input type="number" min="0.01" step="0.01" max={remaining/100} value={amount} onChange={e=>setAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-[#dbe0d7] px-3 py-2.5 text-sm"/></label>
    <label className="mt-3 block text-xs font-semibold text-[#526257]">Refund mode<select value={method} onChange={e=>setMethod(e.target.value)} className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white px-3 py-2.5 text-sm">{modes.map(m=><option key={m} value={m}>{m.replaceAll("_"," ")}</option>)}</select></label>
    <label className="mt-3 block text-xs font-semibold text-[#526257]">UTR / refund reference<input value={reference} onChange={e=>setReference(e.target.value)} maxLength={120} placeholder="Optional bank / UPI reference" className="mt-1 w-full rounded-lg border border-[#dbe0d7] px-3 py-2.5 text-sm"/></label>
    <label className="mt-3 block text-xs font-semibold text-[#526257]">Reason<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={300} placeholder="Reason for refund" className="mt-1 w-full rounded-lg border border-[#dbe0d7] px-3 py-2.5 text-sm"/></label>
    <button type="button" disabled={!selected||remaining<=0||saving} onClick={()=>void record()} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5"/>{saving?"Saving…":"Record issued refund"}</button>
   </div>
  </div>
  <div className="mt-5"><h4 className="text-sm font-semibold">Recent refunds</h4><p className="mt-1 text-[10px] text-[#718176]">Latest 200 records shown.</p>{refunds.length?<div className="mt-2 overflow-x-auto"><table className="w-full min-w-[600px] text-left text-xs"><thead><tr className="border-b text-[#718176]"><th className="py-2 pr-3">Date</th><th className="px-3 py-2">Receipt</th><th className="px-3 py-2">Mode / reference</th><th className="py-2 pl-3 text-right">Refunded</th></tr></thead><tbody>{refunds.map(r=><tr key={r.id} className="border-b border-[#f0f2ee]"><td className="py-2 pr-3">{when(r.created_at)}</td><td className="px-3 py-2">{salesById.get(r.sale_id)?.sale_number||"POS bill"}<p className="mt-1 text-[10px] text-[#718176]">{r.reason}</p></td><td className="px-3 py-2 capitalize">{r.refund_method.replaceAll("_"," ")} · {r.reference_note||"—"}</td><td className="py-2 pl-3 text-right font-semibold text-[#a14a33]">{money(r.amount_paise)}</td></tr>)}</tbody></table></div>:<p className="mt-2 rounded-xl border border-dashed border-[#dbe0d7] p-5 text-center text-xs text-[#718176]">No refunds recorded in this store yet.</p>}</div>
  <p className="mt-3 text-[10px] leading-4 text-[#718176]">Refund records are append-only, store-scoped and limited to the unrefunded amount of the original payment. Online order payment status updates when a refund is recorded. Lokli does not initiate bank or UPI transfers.</p>
 </section>;
}
