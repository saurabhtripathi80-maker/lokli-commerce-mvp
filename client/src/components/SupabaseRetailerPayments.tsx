import React, { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Clock3, Search } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { SupabasePaymentRefunds } from "@/components/SupabasePaymentRefunds";

type PosSale = { id:string; sale_number:string; source_order_number:string|null; source_store_order_id:string|null; grand_total_paise:number; created_at:string; status:string };
type PosPayment = { id:string; sale_id:string; payment_method:string; amount_paise:number; reference_note:string|null; created_at:string };
type PosRefundSummary = { id:string; sale_id:string; amount_paise:number; created_at:string };
type PosInvoicePayment = { sale_id:string; amount_paise:number };
type OrderInvoiceGroup = { orderId:string; orderNumber:string; invoices:PosSale[]; billed:number; collected:number; refunded:number; netCollected:number; outstanding:number };
type KhataReceipt = { id:string; customer_id:string; amount_paise:number; payment_method:string|null; reference_number:string|null; note:string|null; created_at:string };
type PendingOrder = { id:string; order_number:string; payment_status:string; grand_total_paise:number; billed_total_paise:number|null; billing_status:string; created_at:string; status:string };
type Collection = { id:string; source:"POS"|"Khata repayment"; reference:string; method:string; amount:number; createdAt:string; note:string|null };
const money=(v:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(v||0)/100);
const dateTime=(v:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(v));
const dayStart=(days:number)=>{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));const utcMidnight=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day)-days,0,0,0);return new Date(utcMidnight-330*60*1000).toISOString();};
const panel="rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5";

export function SupabaseRetailerPayments({storeId,storeName}:{storeId:string;storeName:string}) {
 const [sales,setSales]=useState<PosSale[]>([]),[referenceSales,setReferenceSales]=useState<PosSale[]>([]),[posPayments,setPosPayments]=useState<PosPayment[]>([]),[khata,setKhata]=useState<KhataReceipt[]>([]),[orders,setOrders]=useState<PendingOrder[]>([]),[invoiceHistorySales,setInvoiceHistorySales]=useState<PosSale[]>([]),[invoiceHistoryPayments,setInvoiceHistoryPayments]=useState<PosInvoicePayment[]>([]),[invoiceHistoryRefunds,setInvoiceHistoryRefunds]=useState<PosRefundSummary[]>([]);
 const [orderSaleMap,setOrderSaleMap]=useState<Record<string,number>>({});
 const [refundTotal,setRefundTotal]=useState(0);
 const [range,setRange]=useState<7|30|90>(30),[search,setSearch]=useState(""),[invoiceHistorySearch,setInvoiceHistorySearch]=useState(""),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const [collectingOrderId,setCollectingOrderId]=useState(""),[collectAmount,setCollectAmount]=useState(""),[collectMethod,setCollectMethod]=useState("cash"),[collectReference,setCollectReference]=useState(""),[savingCollection,setSavingCollection]=useState(false);
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const supabase=getSupabaseClient(), since=dayStart(range);
   const [salesResult,paymentsResult,khataResult,ordersResult,refundsResult]=await Promise.all([
    supabase.from("pos_sales").select("id,sale_number,source_order_number,source_store_order_id,grand_total_paise,created_at,status").eq("store_id",storeId).eq("status","completed").gte("created_at",since).order("created_at",{ascending:false}).limit(1000),
    supabase.from("pos_payments").select("id,sale_id,payment_method,amount_paise,reference_note,created_at").eq("store_id",storeId).gte("created_at",since).order("created_at",{ascending:false}).limit(2000),
    supabase.from("khata_transactions").select("id,customer_id,amount_paise,payment_method,reference_number,note,created_at").eq("store_id",storeId).eq("transaction_type","repayment").gte("created_at",since).order("created_at",{ascending:false}).limit(1000),
    supabase.from("store_orders").select("id,order_number,payment_status,grand_total_paise,billed_total_paise,billing_status,created_at,status").eq("store_id",storeId).in("payment_status",["pending","cod_due","authorized","failed"]).not("status","in","(cancelled,rejected)").order("created_at",{ascending:false}).limit(500),
    supabase.from("pos_payment_refunds").select("id,sale_id,amount_paise,created_at").eq("store_id",storeId).gte("created_at",since).limit(1000)
   ]);
   for(const r of [salesResult,paymentsResult,khataResult,ordersResult,refundsResult]) if(r.error) throw r.error;
   const orderRows=(ordersResult.data||[]) as PendingOrder[];
   const periodSales=(salesResult.data||[]) as PosSale[];
   const periodSaleIds=new Set(periodSales.map(s=>s.id));
   const transactionSaleIds=Array.from(new Set([
    ...(paymentsResult.data||[]).map(p=>p.sale_id),
    ...(refundsResult.data||[]).map(r=>r.sale_id)
   ])).filter(id=>!periodSaleIds.has(id));
   const referenceSalesChunks=await Promise.all(Array.from({length:Math.ceil(transactionSaleIds.length/500)},(_,i)=>
    supabase.from("pos_sales").select("id,sale_number,source_order_number,source_store_order_id,grand_total_paise,created_at,status")
     .eq("store_id",storeId).in("id",transactionSaleIds.slice(i*500,(i+1)*500))
   ));
   for(const result of referenceSalesChunks)if(result.error)throw result.error;
   const referencedSales=referenceSalesChunks.flatMap(result=>(result.data||[]) as PosSale[]);
   const allKnownSales=[...periodSales,...referencedSales];
   const sourceOrderIds=Array.from(new Set(allKnownSales.map(s=>s.source_store_order_id).filter((id):id is string=>Boolean(id))));
   const historySalesResult=sourceOrderIds.length?await supabase.from("pos_sales").select("id,sale_number,source_order_number,source_store_order_id,grand_total_paise,created_at,status").eq("store_id",storeId).in("source_store_order_id",sourceOrderIds).order("created_at",{ascending:false}).limit(2000):{data:[],error:null};
   if(historySalesResult.error)throw historySalesResult.error;
   const historySales=(historySalesResult.data||[]) as PosSale[];
   const historySaleIds=historySales.map(s=>s.id);
   const [historyPaymentsResult,historyRefundsResult]=await Promise.all([
    historySaleIds.length?supabase.from("pos_payments").select("sale_id,amount_paise").eq("store_id",storeId).in("sale_id",historySaleIds):{data:[],error:null},
    historySaleIds.length?supabase.from("pos_payment_refunds").select("id,sale_id,amount_paise,created_at").eq("store_id",storeId).in("sale_id",historySaleIds):{data:[],error:null}
   ]);
   if(historyPaymentsResult.error)throw historyPaymentsResult.error;if(historyRefundsResult.error)throw historyRefundsResult.error;
   setInvoiceHistorySales(historySales);setInvoiceHistoryPayments((historyPaymentsResult.data||[]) as PosInvoicePayment[]);setInvoiceHistoryRefunds((historyRefundsResult.data||[]) as PosRefundSummary[]);
   setSales(periodSales);setReferenceSales(referencedSales);setPosPayments((paymentsResult.data||[]) as PosPayment[]);setKhata((khataResult.data||[]) as KhataReceipt[]);setOrders(orderRows);setRefundTotal((refundsResult.data||[]).reduce((s,r)=>s+Number(r.amount_paise),0));
   const codIds=orderRows.filter(o=>o.payment_status==="cod_due"&&o.billing_status==="billed").map(o=>o.id);
   if(codIds.length){
    const codSales=await supabase.from("pos_sales").select("id,source_store_order_id").eq("store_id",storeId).in("source_store_order_id",codIds);
    if(codSales.error)throw codSales.error;
    const saleRows=(codSales.data||[]) as {id:string;source_store_order_id:string|null}[];
    const saleIds=saleRows.map(s=>s.id);
    const codPayments=saleIds.length?await supabase.from("pos_payments").select("sale_id,amount_paise").eq("store_id",storeId).in("sale_id",saleIds):{data:[],error:null};
    if(codPayments.error)throw codPayments.error;
    const orderIdBySaleId=new Map<string,string>(saleRows.filter(s=>s.source_store_order_id).map(s=>[s.id,s.source_store_order_id as string] as const));
    const collectedByOrder=(codPayments.data||[]).reduce<Record<string,number>>((totals,p)=>{
     const orderId=orderIdBySaleId.get(p.sale_id);
     if(orderId)totals[orderId]=(totals[orderId]||0)+Number(p.amount_paise);
     return totals;
    },{});
    setOrderSaleMap(collectedByOrder);
   }else setOrderSaleMap({});
  }catch(e){const m=e instanceof Error?e.message:"Payments could not be loaded.";setError(m);toast.error(m);}
  finally{setLoading(false);}
 },[storeId,range]);
 useEffect(()=>{void load();},[load]);
 const salesById=useMemo(()=>new Map([...sales,...referenceSales].map(s=>[s.id,s])),[sales,referenceSales]);
 const orderInvoiceGroups=useMemo<OrderInvoiceGroup[]>(()=>{
  const byOrder=new Map<string,PosSale[]>();
  const periodOrderIds=new Set([...sales,...referenceSales].map(s=>s.source_store_order_id).filter((id):id is string=>Boolean(id)));
  for(const sale of invoiceHistorySales){if(!sale.source_store_order_id||!periodOrderIds.has(sale.source_store_order_id))continue;const group=byOrder.get(sale.source_store_order_id)||[];group.push(sale);byOrder.set(sale.source_store_order_id,group);}
  const paidBySale=invoiceHistoryPayments.reduce<Record<string,number>>((a,p)=>({...a,[p.sale_id]:(a[p.sale_id]||0)+Number(p.amount_paise)}),{});
  const refundedBySale=invoiceHistoryRefunds.reduce<Record<string,number>>((a,r)=>({...a,[r.sale_id]:(a[r.sale_id]||0)+Number(r.amount_paise)}),{});
  return Array.from(byOrder.entries()).map(([orderId,invoices])=>{
   const billed=invoices.reduce((sum,s)=>sum+Number(s.grand_total_paise),0);
   const collected=invoices.reduce((sum,s)=>sum+(paidBySale[s.id]||0),0);
   const refunded=invoices.reduce((sum,s)=>sum+(refundedBySale[s.id]||0),0);
   const netCollected=Math.max(0,collected-refunded);
   return {orderId,orderNumber:invoices[0]?.source_order_number||orderId,invoices:[...invoices].sort((a,b)=>new Date(a.created_at).getTime()-new Date(b.created_at).getTime()),billed,collected,refunded,netCollected,outstanding:Math.max(0,billed-collected)};
  }).sort((a,b)=>new Date(b.invoices[b.invoices.length-1]?.created_at||0).getTime()-new Date(a.invoices[a.invoices.length-1]?.created_at||0).getTime());
 },[sales,referenceSales,invoiceHistorySales,invoiceHistoryPayments,invoiceHistoryRefunds]);
 const visibleInvoiceGroups=useMemo(()=>orderInvoiceGroups.filter(group=>{const q=invoiceHistorySearch.trim().toLowerCase();return !q||group.orderNumber.toLowerCase().includes(q)||group.invoices.some(invoice=>(invoice.sale_number+" "+invoice.status).toLowerCase().includes(q));}),[orderInvoiceGroups,invoiceHistorySearch]);
 const collections=useMemo<Collection[]>(()=>{
  const pos=posPayments.flatMap(p=>{const sale=salesById.get(p.sale_id);return sale?[{id:p.id,source:"POS" as const,reference:sale.source_order_number?sale.sale_number+" · "+sale.source_order_number:sale.sale_number,method:p.payment_method,amount:Number(p.amount_paise),createdAt:p.created_at,note:p.reference_note}]:[];});
  const credit=khata.map(k=>({id:k.id,source:"Khata repayment" as const,reference:"Khata recovery",method:k.payment_method||"other",amount:Number(k.amount_paise),createdAt:k.created_at,note:k.reference_number||k.note}));
  return [...pos,...credit].sort((a,b)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime());
 },[posPayments,khata,salesById]);
 const todayKey=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
 const todayTotal=collections.filter(c=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date(c.createdAt))===todayKey).reduce((s,c)=>s+c.amount,0);
 const total=collections.reduce((s,c)=>s+c.amount,0);
 const byMethod=collections.reduce<Record<string,number>>((a,c)=>({...a,[c.method]:(a[c.method]||0)+c.amount}),{});
 const pending=orders.reduce((s,o)=>s+(o.payment_status==="cod_due"&&o.billing_status==="billed"?Math.max(0,Number(o.billed_total_paise??o.grand_total_paise)-(orderSaleMap[o.id]||0)):Number(o.grand_total_paise)),0);
 const recordCodCollection=async(order:PendingOrder)=>{
  const amount=Math.round(Number(collectAmount)*100);
  if(!Number.isSafeInteger(amount)||amount<=0){toast.error("Enter a valid collection amount.");return;}
  setSavingCollection(true);
  try{
   const {data,error}=await getSupabaseClient().rpc("record_lokli_order_payment_collection",{p_store_order_id:order.id,p_amount_paise:amount,p_payment_method:collectMethod,p_reference_note:collectReference.trim()||null,p_request_id:crypto.randomUUID()});
   if(error)throw error;
   const result=data as {remaining_paise:number;payment_status:string};
   toast.success(result.payment_status==="paid"?"COD fully collected and order marked paid.":"Partial COD received · balance "+money(Number(result.remaining_paise)));
   setCollectingOrderId("");setCollectAmount("");setCollectReference("");
   await load();
  }catch(e){toast.error(e instanceof Error?e.message:"COD collection could not be recorded.");}
  finally{setSavingCollection(false);}
 };
 const visible=collections.filter(c=>(c.reference+" "+c.method+" "+c.source+" "+(c.note||"")).toLowerCase().includes(search.toLowerCase()));
 return <main className="min-h-screen bg-[#f4f6f1] text-[#20382c]">
  <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#6d836f]">Retailer · Collections register</p><h2 className="mt-1 text-2xl font-semibold">{storeName} Payments</h2><p className="mt-1 text-sm text-[#718176]">POS receipts and Khata recoveries from the existing store ledgers</p></div><div className="flex items-center gap-2"><select aria-label="Collection date range" value={range} onChange={e=>setRange(Number(e.target.value) as 7|30|90)} className="rounded-full border border-[#d8ddd3] bg-white px-3 py-2.5 text-xs font-semibold"><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select><button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button></div></header>
  {error?<p role="alert" className="mt-4 rounded-xl bg-[#fff0e9] p-3 text-sm text-[#9a4934]">Payments could not be loaded: {error}</p>:null}
  <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><article className={panel}><p className="text-xs text-[#718176]">Gross collections today</p><p className="mt-2 text-2xl font-semibold">{money(todayTotal)}</p><p className="mt-1 text-[11px] text-[#718176]">POS receipts + Khata repayments</p></article><article className={panel}><p className="text-xs text-[#718176]">Gross collections · selected period</p><p className="mt-2 text-2xl font-semibold">{money(total)}</p><p className="mt-1 text-[11px] text-[#718176]">Net after refunds: {money(total-refundTotal)} · {collections.length} entries</p></article><article className={panel}><p className="text-xs text-[#718176]">Refunds · selected period</p><p className="mt-2 text-2xl font-semibold text-[#a14a33]">{money(refundTotal)}</p><p className="mt-1 text-[11px] text-[#718176]">Recorded refunds</p></article><article className={panel}><p className="text-xs text-[#718176]">Unpaid / COD order value</p><p className="mt-2 text-2xl font-semibold">{money(pending)}</p><p className="mt-1 text-[11px] text-[#718176]">{orders.length} orders · not counted as collections</p></article><article className={panel}><p className="text-xs text-[#718176]">Payment methods</p><div className="mt-2 flex flex-wrap gap-2">{Object.entries(byMethod).length?Object.entries(byMethod).sort((a,b)=>b[1]-a[1]).map(([m,v])=><span key={m} className="rounded-full bg-[#edf3e9] px-2.5 py-1 text-[11px] font-semibold capitalize">{m.replaceAll("_"," ")} · {money(v)}</span>):<span className="text-sm text-[#718176]">No collections</span>}</div></article></section>
  <section className={panel+" mt-5"}><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Order invoice history</h3><p className="mt-1 text-xs text-[#718176]">Linked POS invoices and order-level collection/refund totals. Values are based on Lokli ledgers, not bank settlement confirmation.</p></div><div className="flex flex-wrap items-center gap-2"><label className="flex min-w-[210px] items-center gap-2 rounded-xl border border-[#dbe0d7] px-3 py-2"><Search className="h-4 w-4 text-[#718176]"/><input value={invoiceHistorySearch} onChange={e=>setInvoiceHistorySearch(e.target.value)} placeholder="Search order / invoice" className="w-full text-sm outline-none"/></label><span className="text-[11px] text-[#718176]">Last {range} days · {visibleInvoiceGroups.length} orders</span></div></div>
  {loading?<p className="mt-4 text-sm text-[#718176]">Loading invoice history…</p>:visibleInvoiceGroups.length?<div className="mt-4 space-y-3">{visibleInvoiceGroups.map(group=><article key={group.orderId} className="rounded-xl border border-[#e5eae1] p-3"><div className="flex flex-wrap items-start justify-between gap-3"><div><strong className="text-sm">{group.orderNumber}</strong><p className="mt-1 text-[10px] text-[#718176]">{group.invoices.length} invoice{group.invoices.length===1?"":"s"}</p></div><div className="text-right"><strong className="text-sm">{money(group.outstanding)}</strong><p className="text-[10px] text-[#718176]">Calculated uncollected balance</p></div></div><div className="mt-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4"><div><p className="text-[#718176]">Billed</p><strong>{money(group.billed)}</strong></div><div><p className="text-[#718176]">Collected</p><strong>{money(group.collected)}</strong></div><div><p className="text-[#718176]">Refunded</p><strong className="text-[#a14a33]">{money(group.refunded)}</strong></div><div><p className="text-[#718176]">Net collected</p><strong>{money(group.netCollected)}</strong></div></div><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[480px] text-left text-[11px]"><thead><tr className="border-b text-[#718176]"><th className="py-2 pr-2">Invoice</th><th className="px-2 py-2">Created</th><th className="px-2 py-2">Status</th><th className="py-2 pl-2 text-right">Invoice total</th></tr></thead><tbody>{group.invoices.map(invoice=><tr key={invoice.id} className="border-b border-[#f0f2ee]"><td className="py-2 pr-2 font-semibold">{invoice.sale_number}</td><td className="px-2 py-2 whitespace-nowrap">{dateTime(invoice.created_at)}</td><td className="px-2 py-2 capitalize">{invoice.status.replaceAll("_"," ")}</td><td className="py-2 pl-2 text-right font-semibold">{money(Number(invoice.grand_total_paise))}</td></tr>)}</tbody></table></div></article>)}</div>:<p className="mt-4 rounded-xl border border-dashed border-[#dbe0d7] p-5 text-center text-sm text-[#718176]">No linked online-order invoices match this search and period.</p>}</section>
  <section className={panel+" mt-5"}><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Collection register</h3><p className="mt-1 text-xs text-[#718176]">Each loaded POS payment line and Khata repayment is counted once. Online orders billed through POS appear under their POS receipt reference. Lists are capped to the latest 1,000 records per source for this first release.</p></div><label className="flex min-w-[220px] items-center gap-2 rounded-xl border border-[#dbe0d7] px-3 py-2"><Search className="h-4 w-4 text-[#718176]"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search receipt / UTR / method" className="w-full text-sm outline-none"/></label></div>
  {loading?<p className="mt-5 rounded-xl bg-[#f7f9f5] p-8 text-center text-sm text-[#718176]">Loading store collections…</p>:visible.length?<div className="mt-4 overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead><tr className="border-b border-[#e8ece5] text-[#718176]"><th className="py-3 pr-3">Date & time</th><th className="px-3 py-3">Source / reference</th><th className="px-3 py-3">Method</th><th className="px-3 py-3">Reference / UTR</th><th className="py-3 pl-3 text-right">Collected</th></tr></thead><tbody>{visible.map(c=><tr key={c.id} className="border-b border-[#f0f2ee]"><td className="py-3 pr-3 whitespace-nowrap">{dateTime(c.createdAt)}</td><td className="px-3 py-3"><strong>{c.source}</strong><p className="mt-1 text-[10px] text-[#718176]">{c.reference}</p></td><td className="px-3 py-3 capitalize">{c.method.replaceAll("_"," ")}</td><td className="px-3 py-3 text-[#718176]">{c.note||"—"}</td><td className="py-3 pl-3 text-right font-semibold">{money(c.amount)}</td></tr>)}</tbody></table></div>:<p className="mt-5 rounded-xl border border-dashed border-[#dbe0d7] p-8 text-center text-sm text-[#718176]">No collection entries found for this period.</p>}
  </section>
  <section className={panel+" mt-5"}><div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-[#718176]"/><h3 className="font-semibold">Pending customer payments</h3></div><p className="mt-1 text-xs text-[#718176]">Online orders that are pending, COD due, authorized or failed. This is outstanding order value, not collected revenue.</p>{orders.length?<div className="mt-3 divide-y divide-[#edf0ea]">{orders.map(o=>{const outstanding=o.payment_status==="cod_due"&&o.billing_status==="billed"?Math.max(0,Number(o.billed_total_paise??o.grand_total_paise)-(orderSaleMap[o.id]||0)):Number(o.grand_total_paise);const canCollect=o.payment_status==="cod_due"&&o.billing_status==="billed"&&["out_for_delivery","delivered"].includes(o.status);return <div key={o.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><strong className="text-sm">{o.order_number}</strong><p className="mt-1 text-[11px] capitalize text-[#718176]">{o.status.replaceAll("_"," ")} · {o.payment_status.replaceAll("_"," ")} · {dateTime(o.created_at)}</p>{o.payment_status==="cod_due"&&o.billing_status!=="billed"?<p className="mt-1 text-[11px] text-[#805b1c]">Create POS bill before dispatch; collect COD at delivery.</p>:null}</div><div className="text-right"><strong className="text-sm">{money(outstanding)}</strong><p className="mt-1 text-[10px] text-[#718176]">{o.payment_status==="cod_due"?"Balance due":"Order value"}</p></div></div>{canCollect?<div className="mt-3"><button type="button" onClick={()=>{setCollectingOrderId(collectingOrderId===o.id?"":o.id);setCollectAmount(String(outstanding/100));}} className="rounded-full bg-[#1d4837] px-4 py-2 text-xs font-semibold text-white">{collectingOrderId===o.id?"Close collection":"Record COD collection"}</button>{collectingOrderId===o.id?<div className="mt-3 grid gap-2 rounded-xl bg-[#f6f8f3] p-3 sm:grid-cols-4"><label className="text-[11px] font-semibold text-[#68736a]">Amount (₹)<input value={collectAmount} onChange={e=>setCollectAmount(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white px-2 py-2 text-sm"/></label><label className="text-[11px] font-semibold text-[#68736a]">Method<select value={collectMethod} onChange={e=>setCollectMethod(e.target.value)} className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white px-2 py-2 text-sm"><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="other">Other</option></select></label><label className="text-[11px] font-semibold text-[#68736a] sm:col-span-2">UPI ref / receipt note<input value={collectReference} onChange={e=>setCollectReference(e.target.value)} maxLength={100} placeholder="Optional UTR / reference" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white px-2 py-2 text-sm"/></label><div className="sm:col-span-4"><button type="button" disabled={savingCollection} onClick={()=>void recordCodCollection(o)} className="rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{savingCollection?"Recording…":"Save collection"}</button><p className="mt-1 text-[10px] text-[#718176]">Partial collections are allowed; remaining balance stays due. Duplicate requests are protected.</p></div></div>:null}</div>:null}</div>})}</div>:<p className="mt-3 text-sm text-[#718176]">No pending online / COD orders found.</p>}</section>
  <SupabasePaymentRefunds storeId={storeId} />
  <p className="mt-4 text-[11px] leading-5 text-[#7b877c]">Supplier invoice payments are outgoing payables and stay in Purchasing. Gateway settlement and bank statement matching are not enabled yet. Refunds are recorded only after an external refund is issued. Amounts reflect Lokli records, not independent bank confirmation.</p>
 </main>;
}
