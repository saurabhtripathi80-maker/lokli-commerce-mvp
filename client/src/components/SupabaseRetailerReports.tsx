import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Printer, RefreshCw, FileBarChart2, AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { SupabaseMonthlyReportPacks } from "@/components/SupabaseMonthlyReportPacks";

type Row = Record<string, unknown>;
type Summary = {
 from_date:string;to_date:string;
 daily_sales:Row[];
 sales:{bill_count:number;gross_sales_paise:number;discount_paise:number;tax_paise:number;refund_paise:number;net_after_refunds_paise:number};
 orders:{order_count:number;delivered_count:number;cancelled_count:number;unbilled_count:number};
 inventory:{sku_count:number;low_stock_count:number;zero_stock_count:number;available_quantity:number};
 purchases:{po_count:number;po_value_paise:number;open_count:number;received_count:number};
 supplier_invoices:{invoice_count:number;invoice_total_paise:number;paid_paise:number;outstanding_paise:number;cgst_paise:number;sgst_paise:number;igst_paise:number};
 khata_collections:{repayments_paise:number;repayment_count:number};
 khata_outstanding:{customer_accounts:number;outstanding_paise:number};
 output_gst_by_rate:Row[];payment_methods:Row[];limitations:string[];
};
type PageResult={rows:Row[];total_count:number;has_more:boolean;offset:number;limit:number};
type Profitability={known_cogs_paise:number;revenue_on_fully_costed_lines_paise:number;gross_profit_on_fully_costed_lines_paise:number;cost_coverage_percent:number|null;units_sold:number;costed_units:number;unknown_cost_units:number;fully_costed_lines:number;partially_costed_lines:number;uncosted_lines:number;methodology:string};
const PAGE_SIZE=100;
const money=(v:unknown)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(v||0)/100);
const fmt=(v:unknown)=>{if(v===null||v===undefined)return "—";if(typeof v==="number"&&Number.isFinite(v))return v.toLocaleString("en-IN");if(typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(v))return new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(v));return String(v);};
const labels:Record<string,string>={sales_ledger:"Sales ledger",payment_ledger:"Collection ledger",refund_ledger:"Refund register",daily_sales:"Daily sales summary",stock_register:"Current stock register",stock_movements:"Stock movement register",purchase_register:"Purchase order register",supplier_invoice_register:"Supplier invoice & GST register",khata_ledger:"Khata transaction register",orders_register:"Customer order register",customer_summary:"Customer purchase summary",output_gst_by_rate:"Sales GST summary by rate",cash_register_shifts:"Cashier shift & day-end register"};
const reports=[
 {id:"sales_ledger",title:"Sales & billing",desc:"Bill-wise sales, discounts, tax and net sales."},
 {id:"daily_sales",title:"Daily sales summary",desc:"Daily totals from actual POS bills."},
 {id:"payment_ledger",title:"Collections",desc:"Cash, UPI, card and other recorded POS collections."},
 {id:"refund_ledger",title:"Refund register",desc:"Recorded refunds, reasons and payment references."},
 {id:"stock_register",title:"Inventory / low stock",desc:"Current stock, reserved stock, available quantity and reorder level."},
 {id:"stock_movements",title:"Stock movement",desc:"Inward, sale, damage, expiry and adjustment ledger."},
 {id:"purchase_register",title:"Purchases / PO",desc:"Supplier-wise purchase orders, status and value."},
 {id:"supplier_invoice_register",title:"GST purchase invoices",desc:"Supplier invoice tax split, paid and outstanding."},
 {id:"output_gst_by_rate",title:"GST sales summary",desc:"Output GST taxable value and tax grouped by GST rate."},
 {id:"khata_ledger",title:"Khata ledger",desc:"Customer credit, opening balance and repayment transactions."},
 {id:"orders_register",title:"Customer orders",desc:"Store-wise order status, billing and payment values."},
 {id:"customer_summary",title:"Customer purchase summary",desc:"Customer-wise completed purchases, frequency and spend."},
 {id:"cash_register_shifts",title:"Cashier shift & day-end",desc:"Opening cash, collections, expected cash, physical closing and variance; manager review status."}
] as const;
const columns:Record<string,string[]>={
 sales_ledger:["bill_number","date","status","source_order","subtotal_paise","discount_paise","tax_paise","delivery_fee_paise","total_paise"],
 daily_sales:["date","bill_count","sales_paise"],
 payment_ledger:["date","bill_number","method","amount_paise","reference"],
 refund_ledger:["date","bill_number","method","amount_paise","reason","reference"],
 stock_register:["product","brand","sku","barcode","hsn","unit","on_hand","reserved","available","reorder_level"],
 stock_movements:["date","product","sku","movement_type","quantity","on_hand_delta","reserved_delta","note"],
 purchase_register:["po_number","date","supplier","supplier_gstin","status","expected_delivery","subtotal_paise","tax_paise","total_paise"],
 supplier_invoice_register:["invoice_number","invoice_date","supplier_gstin","buyer_gstin","place_of_supply","taxable_paise","cgst_paise","sgst_paise","igst_paise","cess_paise","invoice_total_paise","paid_paise","outstanding_paise","payment_status"],
 khata_ledger:["date","customer","transaction_type","amount_paise","due_date","payment_method","reference","note"],
 orders_register:["order_number","date","status","payment_status","billing_status","subtotal_paise","discount_paise","tax_paise","delivery_fee_paise","total_paise"],
 customer_summary:["customer","purchase_count","total_spend_paise","last_purchase_at"],
 output_gst_by_rate:["gst_rate","taxable_paise","tax_paise","line_count"],
 cash_register_shifts:["cashier_name","opened_at","closed_at","status","opening_cash_paise","cash_sales_paise","khata_cash_paise","cash_refunds_paise","paid_in_paise","paid_out_paise","expected_cash_paise","closing_cash_paise","variance_paise","manager_review_status","manager_review_note"]
};
const csvCell=(value:unknown)=>'"'+String(value??"").replaceAll('"','""')+'"';
const toCsv=(id:string,rows:Row[])=>{
 const keys=columns[id]||Object.keys(rows[0]||{});
 return "\uFEFF"+[keys.join(","),...rows.map(row=>keys.map(key=>key.endsWith("_paise")?(Number(row[key]||0)/100).toFixed(2):row[key]??"").map(csvCell).join(","))].join("\r\n");
};
const downloadCsv=(id:string,rows:Row[],from:string,to:string)=>{
 const blob=new Blob([toCsv(id,rows)],{type:"text/csv;charset=utf-8"});
 const url=URL.createObjectURL(blob),link=document.createElement("a");
 link.href=url;link.download="lokli-"+id+"-"+from+"-to-"+to+".csv";link.click();URL.revokeObjectURL(url);
};
export function SupabaseRetailerReports({storeId,storeName,canManageSchedule=false}:{storeId:string;storeName:string;canManageSchedule?:boolean}) {
 const [from,setFrom]=useState(()=>{const d=new Date();d.setDate(d.getDate()-29);return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(d);});
 const [to,setTo]=useState(()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date()));
 const [summary,setSummary]=useState<Summary|null>(null),[profitability,setProfitability]=useState<Profitability|null>(null),[selected,setSelected]=useState<string>("sales_ledger");
 const [rows,setRows]=useState<Row[]>([]),[total,setTotal]=useState(0),[page,setPage]=useState(0);
 const [loading,setLoading]=useState(true),[exporting,setExporting]=useState(false),[error,setError]=useState("");
 const loadSummary=useCallback(async()=>{
  if(!from||!to||from>to){setError("Select a valid date range.");return;}
  setLoading(true);setError("");
  try{
   const client=getSupabaseClient();
   const [a,b,c]=await Promise.all([
    client.rpc("get_lokli_store_reports",{p_store_id:storeId,p_from_date:from,p_to_date:to}),
    client.rpc("get_lokli_store_inventory_report",{p_store_id:storeId}),
    client.rpc("get_lokli_store_profitability_report",{p_store_id:storeId,p_from_date:from,p_to_date:to})
   ]);
   if(a.error)throw a.error;if(b.error)throw b.error;if(c.error)throw c.error;
   setSummary({...((a.data||{}) as Summary),inventory:b.data as Summary["inventory"]});
   setProfitability(c.data as Profitability);
  }catch(e){const message=e instanceof Error?e.message:"Reports could not be loaded.";setError(message);toast.error(message);}
  finally{setLoading(false);}
 },[storeId,from,to]);
 const loadPage=useCallback(async()=>{
  if(!from||!to||from>to)return;
  setLoading(true);setError("");
  try{
   const {data,error}=await getSupabaseClient().rpc("get_lokli_store_report_page",{
    p_store_id:storeId,p_report_key:selected,p_from_date:from,p_to_date:to,p_offset:page*PAGE_SIZE,p_limit:PAGE_SIZE
   });
   if(error)throw error;
   const result=data as PageResult;setRows(result.rows||[]);setTotal(Number(result.total_count||0));
  }catch(e){const message=e instanceof Error?e.message:"This report could not be loaded.";setError(message);toast.error(message);}
  finally{setLoading(false);}
 },[storeId,selected,from,to,page]);
 useEffect(()=>{void loadSummary();},[loadSummary]);
 useEffect(()=>{void loadPage();},[loadPage]);
 const cols=useMemo(()=>columns[selected]||Object.keys(rows[0]||{}),[selected,rows]);
 const exportAll=async()=>{
  setExporting(true);
  try{
   const client=getSupabaseClient(),all:Row[]=[];
   let offset=0,totalRows=0;
   do{
    const {data,error}=await client.rpc("get_lokli_store_report_page",{p_store_id:storeId,p_report_key:selected,p_from_date:from,p_to_date:to,p_offset:offset,p_limit:200});
    if(error)throw error;
    const result=data as PageResult;all.push(...(result.rows||[]));totalRows=Number(result.total_count||0);offset+=200;
   }while(offset<totalRows);
   if(!all.length){toast.info("No records are available for this report and period.");return;}
   downloadCsv(selected,all,from,to);toast.success(labels[selected]+" CSV downloaded ("+all.length.toLocaleString("en-IN")+" rows).");
  }catch(e){toast.error(e instanceof Error?e.message:"Full report export failed.");}
  finally{setExporting(false);}
 };
 const cards=[
  ["Net sales after refunds",money(summary?.sales?.net_after_refunds_paise),"Bills: "+(summary?.sales?.bill_count??0)],
  ["Customer orders",String(summary?.orders?.order_count??0),"Delivered: "+(summary?.orders?.delivered_count??0)],
  ["Low / zero stock SKUs",String(summary?.inventory?.low_stock_count??0)+" / "+String(summary?.inventory?.zero_stock_count??0),"Available qty: "+Number(summary?.inventory?.available_quantity??0).toLocaleString("en-IN")],
  ["Supplier payable",money(summary?.supplier_invoices?.outstanding_paise),"Invoices: "+(summary?.supplier_invoices?.invoice_count??0)],
  ["Khata outstanding",money(summary?.khata_outstanding?.outstanding_paise),"Accounts: "+(summary?.khata_outstanding?.customer_accounts??0)],
  ["Purchase order value",money(summary?.purchases?.po_value_paise),"Open POs: "+(summary?.purchases?.open_count??0)]
 ];
 const selectReport=(id:string)=>{setSelected(id);setPage(0);};
 return <main className="min-h-screen bg-[#f4f6f1] text-[#20382c]">
  <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#6d836f]">Retailer · Live data reports</p><h2 className="mt-1 text-2xl font-semibold">{storeName} Reports & Business Documents</h2><p className="mt-1 text-sm text-[#718176]">Store-scoped data · INR · India Standard Time</p></div><button type="button" onClick={()=>{void loadSummary();void loadPage();}} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button></header>
  <section className="mt-5 flex flex-wrap items-end gap-3 rounded-2xl border border-[#dbe0d7] bg-white p-4"><label className="text-xs font-semibold text-[#68736a]">From date<input type="date" value={from} max={to} onChange={e=>{setFrom(e.target.value);setPage(0);}} className="mt-1 block rounded-xl border border-[#dbe0d7] px-3 py-2 text-sm"/></label><label className="text-xs font-semibold text-[#68736a]">To date<input type="date" value={to} min={from} max={new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date())} onChange={e=>{setTo(e.target.value);setPage(0);}} className="mt-1 block rounded-xl border border-[#dbe0d7] px-3 py-2 text-sm"/></label><button type="button" onClick={()=>{void loadSummary();void loadPage();}} disabled={loading||!from||!to||from>to} className="rounded-full bg-[#1d4837] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{loading?"Loading…":"Apply period"}</button><span className="text-xs text-[#718176]">Maximum period: 367 days</span></section>
  {error?<div className="mt-4 rounded-xl border border-[#e8c6b7] bg-[#fff6f1] p-3 text-sm text-[#8a3e2b]">{error}</div>:null}
  <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{cards.map(([label,value,sub])=><article key={label} className="rounded-2xl border border-[#dbe0d7] bg-white p-4"><p className="text-xs text-[#718176]">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p><p className="mt-1 text-[11px] text-[#718176]">{sub}</p></article>)}</section>
  {profitability?<section className="mt-5 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-lg font-semibold">Gross profitability · FIFO cost</h3><p className="mt-1 text-xs text-[#718176]">Cost valuation from recorded purchase batches · ex-GST · {from} to {to}</p></div><span className="rounded-full bg-[#eff6ec] px-3 py-1.5 text-xs font-semibold text-[#315e45]">Cost coverage {profitability.cost_coverage_percent===null?"—":profitability.cost_coverage_percent+"%"}</span></div><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><article className="rounded-xl bg-[#f7f9f5] p-3"><p className="text-xs text-[#718176]">COGS on fully costed lines</p><p className="mt-1 text-xl font-semibold">{money(profitability.known_cogs_paise)}</p></article><article className="rounded-xl bg-[#f7f9f5] p-3"><p className="text-xs text-[#718176]">Revenue on fully costed lines</p><p className="mt-1 text-xl font-semibold">{money(profitability.revenue_on_fully_costed_lines_paise)}</p></article><article className="rounded-xl bg-[#f7f9f5] p-3"><p className="text-xs text-[#718176]">Gross profit (known cost only)</p><p className="mt-1 text-xl font-semibold">{money(profitability.gross_profit_on_fully_costed_lines_paise)}</p></article><article className="rounded-xl bg-[#f7f9f5] p-3"><p className="text-xs text-[#718176]">Unknown-cost quantity</p><p className="mt-1 text-xl font-semibold">{Number(profitability.unknown_cost_units).toLocaleString("en-IN")}</p></article></div><p className="mt-3 text-xs leading-5 text-[#718176]">{profitability.methodology} Fully costed lines: {profitability.fully_costed_lines}; partially costed: {profitability.partially_costed_lines}; uncosted: {profitability.uncosted_lines}. Refunds are not deducted from this FIFO gross-profit estimate; review the refund ledger separately.</p></section>:null}\n  <section className="mt-6"><div className="flex items-center gap-2"><FileBarChart2 className="h-5 w-5 text-[#47724f]"/><h3 className="text-lg font-semibold">Separate report & document downloads</h3></div><p className="mt-1 text-xs text-[#718176]">Paginated, store-scoped reports. CSV export fetches every page, not only the rows currently visible.</p>
   <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{reports.map(report=><article key={report.id} className={"rounded-2xl border bg-white p-4 "+(selected===report.id?"border-[#8dad91] ring-1 ring-[#d5e6d4]":"border-[#dbe0d7]")}><button type="button" onClick={()=>selectReport(report.id)} className="w-full text-left"><p className="font-semibold">{report.title}</p><p className="mt-1 text-xs leading-5 text-[#718176]">{report.desc}</p></button><div className="mt-4 flex items-center justify-between gap-2"><span className="text-[11px] text-[#718176]">{selected===report.id?total.toLocaleString("en-IN")+" rows": "Open report"}</span><button type="button" onClick={()=>{selectReport(report.id);}} className="rounded-full border border-[#cbd8c9] px-3 py-2 text-xs font-semibold text-[#315e45]">View</button></div></article>)}</div>
  </section>
  <section className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#6d836f]">Selected document</p><h3 className="mt-1 text-lg font-semibold">{labels[selected]||"Report"}</h3><p className="mt-1 text-xs text-[#718176]">{from} to {to} · {total.toLocaleString("en-IN")} records · Page {page+1} of {Math.max(1,Math.ceil(total/PAGE_SIZE))}</p></div><div className="flex gap-2"><button type="button" onClick={()=>void exportAll()} disabled={exporting||loading||total===0} className="inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"><Download className="h-3.5 w-3.5"/>{exporting?"Preparing full CSV…":"Download full CSV"}</button><button type="button" onClick={()=>window.print()} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] px-4 py-2.5 text-xs font-semibold"><Printer className="h-3.5 w-3.5"/>Print / Save PDF</button></div></div>
   <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead><tr className="border-b border-[#e5eae2]">{cols.map(k=><th key={k} className="px-3 py-3 font-semibold text-[#68756b]">{k.replaceAll("_"," ")}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i} className="border-b border-[#eff2ed]">{cols.map(k=><td key={k} className="px-3 py-3 text-[#405347]">{k.endsWith("_paise")?money(row[k]):fmt(row[k])}</td>)}</tr>)}</tbody></table>{!rows.length?<p className="py-10 text-center text-sm text-[#718176]">{loading?"Loading report…":"No records found for this report and date range."}</p>:null}</div>
   <div className="mt-4 flex items-center justify-between gap-3"><span className="text-xs text-[#718176]">Showing {total?((page*PAGE_SIZE)+1).toLocaleString("en-IN"):"0"}–{Math.min((page+1)*PAGE_SIZE,total).toLocaleString("en-IN")} of {total.toLocaleString("en-IN")}</span><div className="flex gap-2"><button type="button" disabled={page===0||loading} onClick={()=>setPage(v=>Math.max(0,v-1))} className="inline-flex items-center gap-1 rounded-full border border-[#d8ddd3] px-3 py-2 text-xs disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5"/>Previous</button><button type="button" disabled={(page+1)*PAGE_SIZE>=total||loading} onClick={()=>setPage(v=>v+1)} className="inline-flex items-center gap-1 rounded-full border border-[#d8ddd3] px-3 py-2 text-xs disabled:opacity-40">Next<ChevronRight className="h-3.5 w-3.5"/></button></div></div>
  </section>
  <SupabaseMonthlyReportPacks storeId={storeId} canManageSchedule={canManageSchedule} />
  <section className="mt-5 rounded-2xl border border-[#e5d7b8] bg-[#fffaf0] p-4"><div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-[#9a722e]"/><h3 className="text-sm font-semibold">Accounting & GST notes</h3></div><ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-[#76613b]">{(summary?.limitations||[]).map(x=><li key={x}>{x}</li>)}</ul><p className="mt-2 text-xs text-[#76613b]">GST reports are management summaries, not statutory GSTR filing or CA-certified books. Gross profit is a FIFO, ex-GST management estimate and is shown only for fully costed sale lines; batches without recorded purchase cost are excluded. Cashier shift report includes recorded shifts and manager review state.</p></section>
 </main>;
}
