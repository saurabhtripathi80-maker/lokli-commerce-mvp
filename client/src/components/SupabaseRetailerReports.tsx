import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Printer, RefreshCw, FileBarChart2, CalendarDays, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";

type Row = Record<string, unknown>;
type Summary = {
  from_date: string; to_date: string;
  daily_sales: Row[];\n  sales: { bill_count: number; gross_sales_paise: number; discount_paise: number; tax_paise: number; refund_paise: number; net_after_refunds_paise: number };
  orders: { order_count: number; delivered_count: number; cancelled_count: number; unbilled_count: number };
  inventory: { sku_count: number; low_stock_count: number; zero_stock_count: number; available_quantity: number };
  purchases: { po_count: number; po_value_paise: number; open_count: number; received_count: number };
  supplier_invoices: { invoice_count: number; invoice_total_paise: number; paid_paise: number; outstanding_paise: number; cgst_paise: number; sgst_paise: number; igst_paise: number };
  khata_collections: { repayments_paise: number; repayment_count: number };
  khata_outstanding: { customer_accounts: number; outstanding_paise: number };
  output_gst_by_rate: Row[];
  payment_methods: Row[];
  limitations: string[];
};
type Documents = Record<string, Row[]>;
const money=(v:unknown)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(v||0)/100);
const fmt=(v:unknown)=>{if(v===null||v===undefined)return "—";if(typeof v==="number"&&Number.isFinite(v))return v.toLocaleString("en-IN");if(typeof v==="string"&&/^\\d{4}-\\d{2}-\\d{2}T/.test(v))return new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(v));return String(v);};
const labels:Record<string,string>={sales_ledger:"Sales ledger",payment_ledger:"Collection ledger",refund_ledger:"Refund register",daily_sales:"Daily sales summary",stock_register:"Current stock register",stock_movements:"Stock movement register",purchase_register:"Purchase order register",supplier_invoice_register:"Supplier invoice & GST register",khata_ledger:"Khata transaction register",orders_register:"Customer order register",customer_summary:"Customer purchase summary",output_gst_by_rate:"Sales GST summary by rate"};
const reports=[
 {id:"sales_ledger",title:"Sales & billing",desc:"Bill-wise sales, discounts, tax and net sales."},\n {id:"daily_sales",title:"Daily sales summary",desc:"Daily, weekly and monthly period totals from actual POS bills."},
 {id:"payment_ledger",title:"Collections",desc:"Cash, UPI, card and other recorded POS collections."},
 {id:"refund_ledger",title:"Refund register",desc:"Recorded refunds, reasons and payment references."},
 {id:"stock_register",title:"Inventory / low stock",desc:"Current stock, reserved stock, available quantity and reorder level."},
 {id:"stock_movements",title:"Stock movement",desc:"Inward, sale, damage, expiry and adjustment ledger."},
 {id:"purchase_register",title:"Purchases / PO",desc:"Supplier-wise purchase orders, status and value."},
 {id:"supplier_invoice_register",title:"GST purchase invoices",desc:"Supplier invoice tax split, paid and outstanding."},
 {id:"output_gst_by_rate",title:"GST sales summary",desc:"Output GST taxable value and tax grouped by GST rate."},
 {id:"khata_ledger",title:"Khata ledger",desc:"Customer credit, opening balance and repayment transactions."},
 {id:"orders_register",title:"Customer orders",desc:"Store-wise order status, billing and payment values."},\n {id:"customer_summary",title:"Customer purchase summary",desc:"Customer-wise completed purchases, frequency and spend."},
] as const;
const columns:Record<string,string[]>={
 sales_ledger:["bill_number","date","status","source_order","subtotal_paise","discount_paise","tax_paise","delivery_fee_paise","total_paise"],\n daily_sales:["date","bill_count","sales_paise"],
 payment_ledger:["date","bill_number","method","amount_paise","reference"],
 refund_ledger:["date","bill_number","method","amount_paise","reason","reference"],
 stock_register:["product","brand","sku","barcode","hsn","unit","on_hand","reserved","available","reorder_level"],
 stock_movements:["date","product","sku","movement_type","quantity","on_hand_delta","reserved_delta","note"],
 purchase_register:["po_number","date","supplier","supplier_gstin","status","expected_delivery","subtotal_paise","tax_paise","total_paise"],
 supplier_invoice_register:["invoice_number","invoice_date","supplier_gstin","buyer_gstin","place_of_supply","taxable_paise","cgst_paise","sgst_paise","igst_paise","cess_paise","invoice_total_paise","paid_paise","outstanding_paise","payment_status"],
 khata_ledger:["date","customer","transaction_type","amount_paise","due_date","payment_method","reference","note"],
 orders_register:["order_number","date","status","payment_status","billing_status","subtotal_paise","discount_paise","tax_paise","delivery_fee_paise","total_paise"],\n customer_summary:["customer","purchase_count","total_spend_paise","last_purchase_at"],
 output_gst_by_rate:["gst_rate","taxable_paise","tax_paise","line_count"],
};
const displayValue=(key:string,value:unknown)=>key.endsWith("_paise")?money(value):key==="date"||key==="invoice_date"||key==="expected_delivery"||key==="due_date"||key==="last_purchase_at"?fmt(value):fmt(value);
export function SupabaseRetailerReports({storeId,storeName}:{storeId:string;storeName:string}) {
 const [from,setFrom]=useState(()=>{const d=new Date();d.setDate(d.getDate()-29);return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(d);});
 const [to,setTo]=useState(()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date()));
 const [summary,setSummary]=useState<Summary|null>(null),[documents,setDocuments]=useState<Documents>({});
 const [selected,setSelected]=useState<string>("sales_ledger"),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{
  if(!from||!to||from>to){setError("Select a valid date range.");return;}
  setLoading(true);setError("");
  try{
   const client=getSupabaseClient();
   const [a,b,c,d]=await Promise.all([
    client.rpc("get_lokli_store_reports",{p_store_id:storeId,p_from_date:from,p_to_date:to}),
    client.rpc("get_lokli_store_report_documents",{p_store_id:storeId,p_from_date:from,p_to_date:to}),
    client.rpc("get_lokli_store_customer_report",{p_store_id:storeId,p_from_date:from,p_to_date:to}),
    client.rpc("get_lokli_store_inventory_report",{p_store_id:storeId})
   ]);
   if(a.error)throw a.error;if(b.error)throw b.error;if(c.error)throw c.error;if(d.error)throw d.error;
   setSummary({...((a.data||{}) as Summary),inventory:d.data as Summary["inventory"]});
   setDocuments({...((b.data||{}) as Documents),customer_summary:(c.data||[]) as Row[]});
  }catch(e){const message=e instanceof Error?e.message:"Reports could not be loaded.";setError(message);toast.error(message);}
  finally{setLoading(false);}
 },[storeId,from,to]);
 useEffect(()=>{void load();},[load]);
 const rows=useMemo(()=>selected==="output_gst_by_rate"?(summary?.output_gst_by_rate||[]):selected==="daily_sales"?(summary?.daily_sales||[]):(documents[selected]||[]),[selected,summary,documents]);
 const cols=columns[selected]||Object.keys(rows[0]||{});
 const exportCsv=()=>{
  if(!rows.length){toast.info("No records are available for this report and period.");return;}
  const headers=cols;
  const csv=[headers.join(","),...rows.map(row=>headers.map(key=>{const v=row[key];const out=key.endsWith("_paise")?(Number(v||0)/100).toFixed(2):v??"";return '"'+String(out).replaceAll('"','""')+'"';}).join(","))].join("\\r\\n");
  const blob=new Blob(["\\uFEFF",csv],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="lokli-"+selected+"-"+from+"-to-"+to+".csv";link.click();URL.revokeObjectURL(url);
  toast.success(labels[selected]+" CSV downloaded.");
 };
 const cards=[
  ["Net sales after refunds",money(summary?.sales.net_after_refunds_paise),"Bills: "+(summary?.sales.bill_count??0)],
  ["Customer orders",String(summary?.orders.order_count??0),"Delivered: "+(summary?.orders.delivered_count??0)],
  ["Low / zero stock SKUs",String(summary?.inventory.low_stock_count??0)+" / "+String(summary?.inventory.zero_stock_count??0),"Available qty: "+Number(summary?.inventory.available_quantity??0).toLocaleString("en-IN")],
  ["Supplier payable",money(summary?.supplier_invoices.outstanding_paise),"Invoices: "+(summary?.supplier_invoices.invoice_count??0)],
  ["Khata outstanding",money(summary?.khata_outstanding.outstanding_paise),"Accounts: "+(summary?.khata_outstanding.customer_accounts??0)],
  ["Purchase order value",money(summary?.purchases.po_value_paise),"Open POs: "+(summary?.purchases.open_count??0)],
 ];
 return <main className="min-h-screen bg-[#f4f6f1] text-[#20382c]">
  <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#6d836f]">Retailer · Live data reports</p><h2 className="mt-1 text-2xl font-semibold">{storeName} Reports & Business Documents</h2><p className="mt-1 text-sm text-[#718176]">Store-scoped data · INR · India Standard Time</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button></header>
  <section className="mt-5 flex flex-wrap items-end gap-3 rounded-2xl border border-[#dbe0d7] bg-white p-4"><label className="text-xs font-semibold text-[#68736a]">From date<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)} className="mt-1 block rounded-xl border border-[#dbe0d7] px-3 py-2 text-sm"/></label><label className="text-xs font-semibold text-[#68736a]">To date<input type="date" value={to} min={from} max={new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date())} onChange={e=>setTo(e.target.value)} className="mt-1 block rounded-xl border border-[#dbe0d7] px-3 py-2 text-sm"/></label><button type="button" onClick={()=>void load()} disabled={loading||!from||!to||from>to} className="rounded-full bg-[#1d4837] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{loading?"Loading…":"Apply period"}</button><span className="text-xs text-[#718176]">Maximum period: 367 days</span></section>
  {error?<div className="mt-4 rounded-xl border border-[#e8c6b7] bg-[#fff6f1] p-3 text-sm text-[#8a3e2b]">{error}</div>:null}
  <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{cards.map(([label,value,sub])=><article key={label} className="rounded-2xl border border-[#dbe0d7] bg-white p-4"><p className="text-xs text-[#718176]">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p><p className="mt-1 text-[11px] text-[#718176]">{sub}</p></article>)}</section>
  <section className="mt-6"><div className="flex items-center gap-2"><FileBarChart2 className="h-5 w-5 text-[#47724f]"/><h3 className="text-lg font-semibold">Separate report & document downloads</h3></div><p className="mt-1 text-xs text-[#718176]">Each document exports only the selected store and date period. CSV is suitable for Excel / Google Sheets.</p>
   <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{reports.map(report=><article key={report.id} className={"rounded-2xl border bg-white p-4 "+(selected===report.id?"border-[#8dad91] ring-1 ring-[#d5e6d4]":"border-[#dbe0d7]")}><button type="button" onClick={()=>setSelected(report.id)} className="w-full text-left"><p className="font-semibold">{report.title}</p><p className="mt-1 text-xs leading-5 text-[#718176]">{report.desc}</p></button><div className="mt-4 flex items-center justify-between gap-2"><span className="text-[11px] text-[#718176]">{report.id==="output_gst_by_rate"?(summary?.output_gst_by_rate?.length??0):report.id==="daily_sales"?(summary?.daily_sales?.length??0):((documents[report.id]||[]).length)} rows</span><button type="button" onClick={()=>{setSelected(report.id);if(report.id==="output_gst_by_rate"?(summary?.output_gst_by_rate?.length??0)>0:report.id==="daily_sales"?(summary?.daily_sales?.length??0)>0:(documents[report.id]||[]).length>0)exportCsvFor(report.id,report.id==="output_gst_by_rate"?(summary?.output_gst_by_rate||[]):report.id==="daily_sales"?(summary?.daily_sales||[]):(documents[report.id]||[]));else toast.info("No records for this period.");}} className="inline-flex items-center gap-1 rounded-full border border-[#cbd8c9] px-3 py-2 text-xs font-semibold text-[#315e45]"><Download className="h-3.5 w-3.5"/>CSV</button></div></article>)}</div>
  </section>
  <section className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#6d836f]">Selected document</p><h3 className="mt-1 text-lg font-semibold">{labels[selected]||"Report"}</h3><p className="mt-1 text-xs text-[#718176]">{from} to {to} · {rows.length} records</p></div><div className="flex gap-2"><button type="button" onClick={()=>exportCsv()} className="inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white"><Download className="h-3.5 w-3.5"/>Download CSV</button><button type="button" onClick={()=>window.print()} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] px-4 py-2.5 text-xs font-semibold"><Printer className="h-3.5 w-3.5"/>Print / Save PDF</button></div></div>
   <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead><tr className="border-b border-[#e5eae2]">{cols.map(k=><th key={k} className="px-3 py-3 font-semibold text-[#68756b]">{k.replaceAll("_"," ")}</th>)}</tr></thead><tbody>{rows.slice(0,500).map((row,i)=><tr key={i} className="border-b border-[#eff2ed]">{cols.map(k=><td key={k} className="px-3 py-3 text-[#405347]">{displayValue(k,row[k])}</td>)}</tr>)}</tbody></table>{rows.length>500?<p className="mt-3 text-xs text-[#8a6a2c]">Showing first 500 rows. Use date filters to narrow this export; CSV contains the full result returned by the database.</p>:null}{!rows.length?<p className="py-10 text-center text-sm text-[#718176]">No records found for this report and date range.</p>:null}</div>
  </section>
  <section className="mt-5 rounded-2xl border border-[#e5d7b8] bg-[#fffaf0] p-4"><div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-[#9a722e]"/><h3 className="text-sm font-semibold">Accounting & GST notes</h3></div><ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-[#76613b]">{(summary?.limitations||[]).map(x=><li key={x}>{x}</li>)}</ul><p className="mt-2 text-xs text-[#76613b]">GST reports are management summaries, not statutory GSTR filing or CA-certified books. Profit is intentionally not shown until cost valuation is reliable.</p></section>
 </main>;

 function exportCsvFor(id:string,data:Row[]){
  const keys=columns[id]||Object.keys(data[0]||{});if(!data.length)return;
  const csv=[keys.join(","),...data.map(row=>keys.map(key=>{const v=row[key];const value=key.endsWith("_paise")?(Number(v||0)/100).toFixed(2):v??"";return '"'+String(value).replaceAll('"','""')+'"';}).join(","))].join("\\r\\n");
  const blob=new Blob(["\\uFEFF",csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="lokli-"+id+"-"+from+"-to-"+to+".csv";link.click();URL.revokeObjectURL(url);toast.success((labels[id]||"Report")+" CSV downloaded.");
 }
}
