import React,{useCallback,useEffect,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {AlertTriangle,ArrowUpRight,BarChart3,Boxes,ClipboardList,RefreshCw,ShoppingBag,Wallet,ReceiptText,ShoppingCart} from "lucide-react";

type ReportSummary={
 sales?:{bill_count?:number;gross_sales_paise?:number;net_after_refunds_paise?:number;refund_paise?:number};
 orders?:{order_count?:number;delivered_count?:number;cancelled_count?:number;unbilled_count?:number};
 inventory?:{sku_count?:number;low_stock_count?:number;zero_stock_count?:number;available_quantity?:number};
 purchases?:{po_count?:number;po_value_paise?:number;open_count?:number;received_count?:number};
 supplier_invoices?:{invoice_count?:number;invoice_total_paise?:number;paid_paise?:number;outstanding_paise?:number};
 khata_outstanding?:{customer_accounts?:number;outstanding_paise?:number};
 daily_sales?:Array<{date:string;bill_count:number;sales_paise:number}>;
 limitations?:string[];
};
const money=(paise:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format((Number(paise)||0)/100);
const day=(offset:number)=>{const d=new Date();d.setDate(d.getDate()-offset);return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(d);};
const panel="rounded-2xl border border-[#dce3d8] bg-white p-5 shadow-sm";
export function SupabaseRetailerDashboard({storeId,storeName,canViewReports}:{storeId:string;storeName:string;canViewReports:boolean}){
 const [summary,setSummary]=useState<ReportSummary|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [updatedAt,setUpdatedAt]=useState<Date|null>(null);
 const load=useCallback(async()=>{
  if(!canViewReports){setLoading(false);setSummary(null);return;}
  setLoading(true);setError("");
  try{
   const client=getSupabaseClient();
   const [reports,stock]=await Promise.all([
    client.rpc("get_lokli_store_reports",{p_store_id:storeId,p_from_date:day(6),p_to_date:day(0)}),
    client.rpc("get_lokli_store_inventory_report",{p_store_id:storeId})
   ]);
   if(reports.error)throw reports.error;if(stock.error)throw stock.error;
   if(!reports.data||typeof reports.data!=="object")throw new Error("Dashboard summary returned an unexpected response.");
   setSummary({...reports.data,inventory:stock.data} as ReportSummary);setUpdatedAt(new Date());
  }catch(e){setError(e instanceof Error?e.message:"Could not load this store's dashboard.");setSummary(null);}
  finally{setLoading(false);}
 },[storeId,canViewReports]);
 useEffect(()=>{void load();},[load]);
 const sales=summary?.sales,orders=summary?.orders,inventory=summary?.inventory,purchases=summary?.purchases,khata=summary?.khata_outstanding;
 const metrics=[
  {label:"Net sales · 7 days",value:sales?money(sales.net_after_refunds_paise??0):"—",detail:sales?String(sales.bill_count??0)+" completed bills":"No sales data",icon:BarChart3,href:"/retailer/reports"},
  {label:"Customer orders",value:orders?String(orders.order_count??0):"—",detail:orders?String(orders.unbilled_count??0)+" not yet billed":"No order data",icon:ClipboardList,href:"/retailer/orders"},
  {label:"Low-stock SKUs",value:inventory?String(inventory.low_stock_count??0):"—",detail:inventory?String(inventory.zero_stock_count??0)+" at zero available stock":"Inventory not available",icon:Boxes,href:"/retailer/inventory"},
  {label:"Khata outstanding",value:khata?money(khata.outstanding_paise??0):"—",detail:khata?String(khata.customer_accounts??0)+" customer accounts":"No Khata data",icon:Wallet,href:"/retailer/ledger"},
 ];
 return <main className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8">
  <div className="mx-auto max-w-7xl">
   <header className="flex flex-wrap items-end justify-between gap-4">
    <div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Store overview · Last 7 days</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">{storeName}</h1><p className="mt-2 text-sm text-[#68736a]">Your store's live activity, stock health and collections. Figures come from the connected store records.</p></div>
    <button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold disabled:opacity-60"><RefreshCw className={loading?"h-4 w-4 animate-spin":"h-4 w-4"}/> Refresh</button>
   </header>
   {!canViewReports?<section className={panel+" mt-6"}><p className="font-semibold">Dashboard access is limited for this role.</p><p className="mt-2 text-sm text-[#68736a]">You can still open the modules permitted to your store role. Sales and financial summaries are available to store owners, admins and managers.</p><div className="mt-4 flex flex-wrap gap-2"><a href="/retailer/pos" className="rounded-full bg-[#203e31] px-4 py-2.5 text-sm font-semibold text-white">Open POS</a><a href="/retailer/orders" className="rounded-full border border-[#d8ddd3] px-4 py-2.5 text-sm font-semibold">View orders</a></div></section>:null}
   {canViewReports&&error?<section role="alert" className="mt-6 rounded-2xl border border-[#edc9bd] bg-[#fff6f2] p-5"><div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 h-5 w-5 text-[#a14a33]"/><div><p className="font-semibold">We couldn't load the live dashboard.</p><p className="mt-1 text-sm text-[#8b5545]">{error}</p><button type="button" onClick={()=>void load()} className="mt-3 text-sm font-semibold underline">Try again</button></div></div></section>:null}
   {canViewReports?<>
    <section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
     {metrics.map(item=><a key={item.label} href={item.href} className={panel+" transition hover:border-[#a9c5a8] hover:shadow-md"}><div className="flex items-center justify-between"><p className="text-xs font-medium text-[#68736a]">{item.label}</p><item.icon className="h-5 w-5 text-[#66846a]"/></div><p className="mt-4 text-2xl font-semibold tabular-nums">{loading?"…":item.value}</p><p className="mt-1 text-xs text-[#778077]">{loading?"Refreshing live records…":item.detail}</p><span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#315e45]">Open module <ArrowUpRight className="h-3.5 w-3.5"/></span></a>)}
    </section>
    <section className="mt-5 rounded-2xl border border-[#dce3d8] bg-white p-5 shadow-sm">
     <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs uppercase tracking-[.12em] text-[#6d836f]">Quick actions</p><h2 className="mt-1 text-lg font-semibold">Run your store</h2></div><span className="text-xs text-[#778077]">Opens your live store modules</span></div>
     <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {[{label:"Create a bill",href:"/retailer/pos",icon:ReceiptText},{label:"Manage orders",href:"/retailer/orders",icon:ClipboardList},{label:"Update stock",href:"/retailer/inventory",icon:Boxes},{label:"Create purchase order",href:"/retailer/purchasing",icon:ShoppingCart}].map(action=><a key={action.label} href={action.href} className="flex items-center gap-3 rounded-xl border border-[#e2e8df] bg-[#f8faf6] px-4 py-3 text-sm font-semibold hover:border-[#a9c5a8]"><action.icon className="h-4 w-4 text-[#66846a]"/>{action.label}<ArrowUpRight className="ml-auto h-4 w-4 text-[#778077]"/></a>)}
     </div>
    </section>
    <section className="mt-5 rounded-2xl border border-[#dce3d8] bg-white p-5 shadow-sm">
     <div className="flex items-center justify-between gap-3"><div><p className="text-xs uppercase tracking-[.12em] text-[#6d836f]">Live operational alerts</p><h2 className="mt-1 text-lg font-semibold">Needs your attention</h2></div><AlertTriangle className="h-5 w-5 text-[#9a7441]"/></div>
     {loading?<p className="mt-4 text-sm text-[#778077]">Checking store activity…</p>:!summary?<p className="mt-4 text-sm text-[#778077]">Alerts will appear when live store data is available.</p>:<div className="mt-4 space-y-2">
      {Number(inventory?.low_stock_count??0)>0?<a href="/retailer/inventory" className="flex items-center justify-between gap-3 rounded-xl bg-[#fff8eb] px-4 py-3 text-sm"><span><strong>{inventory?.low_stock_count} low-stock SKUs</strong><span className="block text-xs text-[#806b4c]">Review reorder levels and replenish stock.</span></span><ArrowUpRight className="h-4 w-4 shrink-0"/></a>:null}
      {Number(orders?.unbilled_count??0)>0?<a href="/retailer/orders" className="flex items-center justify-between gap-3 rounded-xl bg-[#fff8eb] px-4 py-3 text-sm"><span><strong>{orders?.unbilled_count} orders awaiting billing</strong><span className="block text-xs text-[#806b4c]">Check availability and prepare bills.</span></span><ArrowUpRight className="h-4 w-4 shrink-0"/></a>:null}
      {Number(purchases?.open_count??0)>0?<a href="/retailer/purchasing" className="flex items-center justify-between gap-3 rounded-xl bg-[#f4f7f1] px-4 py-3 text-sm"><span><strong>{purchases?.open_count} open purchase orders</strong><span className="block text-xs text-[#68736a]">Track supplier dispatch and goods receipt.</span></span><ArrowUpRight className="h-4 w-4 shrink-0"/></a>:null}
      {Number(summary.supplier_invoices?.outstanding_paise??0)>0?<a href="/retailer/suppliers" className="flex items-center justify-between gap-3 rounded-xl bg-[#f4f7f1] px-4 py-3 text-sm"><span><strong>{money(summary.supplier_invoices?.outstanding_paise??0)} supplier invoice outstanding</strong><span className="block text-xs text-[#68736a]">Review invoice due dates and payment status.</span></span><ArrowUpRight className="h-4 w-4 shrink-0"/></a>:null}
      {Number(inventory?.low_stock_count??0)===0&&Number(orders?.unbilled_count??0)===0&&Number(purchases?.open_count??0)===0&&Number(summary.supplier_invoices?.outstanding_paise??0)===0?<div className="rounded-xl bg-[#f0f7ed] px-4 py-3 text-sm text-[#526b54]">No pending operational alerts from the available live records.</div>:null}
     </div>}
    </section>
    <section className="mt-5 grid gap-4 lg:grid-cols-2">
     <article className={panel}><div className="flex items-center justify-between gap-3"><div><p className="text-xs uppercase tracking-[.12em] text-[#6d836f]">Sales activity</p><h2 className="mt-1 text-lg font-semibold">Daily billing · 7 days</h2></div><BarChart3 className="h-5 w-5 text-[#66846a]"/></div>
      {loading?<p className="mt-6 text-sm text-[#778077]">Loading sales activity…</p>:!summary?.daily_sales?.length?<div className="mt-6 rounded-xl bg-[#f4f7f1] p-5 text-sm text-[#68736a]">No completed POS bills in this period yet. Your first bill will appear here.</div>:<div className="mt-5 space-y-3">{summary.daily_sales.map(row=><div key={row.date}><div className="mb-1 flex justify-between gap-3 text-xs"><span className="text-[#68736a]">{new Date(row.date+"T12:00:00").toLocaleDateString("en-IN",{day:"numeric",month:"short"})}</span><span className="font-semibold">{money(row.sales_paise)} · {row.bill_count} bills</span></div><div className="h-2 overflow-hidden rounded-full bg-[#edf1e9]"><div className="h-full rounded-full bg-[#5d9068]" style={{width:(Math.max(...summary.daily_sales!.map(x=>Number(x.sales_paise)||0),1)>0?Math.max(2,Number(row.sales_paise||0)/Math.max(...summary.daily_sales!.map(x=>Number(x.sales_paise)||0),1)*100):0)+"%"}}/></div></div>)}</div>}
     </article>
     <article className={panel}><div className="flex items-center justify-between gap-3"><div><p className="text-xs uppercase tracking-[.12em] text-[#6d836f]">Operations snapshot</p><h2 className="mt-1 text-lg font-semibold">Orders & replenishment</h2></div><ShoppingBag className="h-5 w-5 text-[#66846a]"/></div>
      {loading?<p className="mt-6 text-sm text-[#778077]">Loading operations…</p>:<div className="mt-5 grid grid-cols-2 gap-3"><div className="rounded-xl bg-[#f4f7f1] p-4"><p className="text-xs text-[#68736a]">Delivered orders</p><p className="mt-2 text-2xl font-semibold">{orders?.delivered_count??0}</p></div><div className="rounded-xl bg-[#f4f7f1] p-4"><p className="text-xs text-[#68736a]">Cancelled orders</p><p className="mt-2 text-2xl font-semibold">{orders?.cancelled_count??0}</p></div><div className="rounded-xl bg-[#f4f7f1] p-4"><p className="text-xs text-[#68736a]">Open purchase orders</p><p className="mt-2 text-2xl font-semibold">{purchases?.open_count??0}</p></div><div className="rounded-xl bg-[#f4f7f1] p-4"><p className="text-xs text-[#68736a]">Supplier invoice due</p><p className="mt-2 text-2xl font-semibold">{money(supplierDue())}</p></div></div>}
     </article>
    </section>
    <p className="mt-4 text-xs text-[#778077]">{updatedAt&&!loading?"Last refreshed "+updatedAt.toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"}):"Data refreshes when you open or refresh this dashboard."} · All figures are scoped to this store. No sample/demo figures are used.</p>
   </>:null}
   {canViewReports&&!loading&&!error&&summary&&Number(sales?.bill_count??0)===0&&Number(orders?.order_count??0)===0&&Number(inventory?.sku_count??0)===0?<section className="mt-5 rounded-2xl border border-dashed border-[#b9cbb6] bg-[#f0f7ed] p-6"><p className="text-sm font-semibold">Your live dashboard is ready.</p><p className="mt-2 max-w-2xl text-sm text-[#68736a]">There are no sales, customer orders or published inventory records for this store in the selected period yet. Add products and stock, then start billing to see your business activity here.</p><div className="mt-4 flex flex-wrap gap-2"><a href="/retailer/products" className="rounded-full bg-[#203e31] px-4 py-2.5 text-sm font-semibold text-white">Manage products</a><a href="/retailer/inventory" className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Open inventory</a></div></section>:null}
  </div>
 </main>;
 function supplierDue(){return Number(summary?.supplier_invoices?.outstanding_paise??0);}
}
