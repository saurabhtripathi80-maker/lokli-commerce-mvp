import React from "react";

export type DashboardAnalytics = {
  period: string;
  generated_at: string;
  summary: {
    customers: number; retailers: number; suppliers: number; manufacturers: number;
    products: number; stores: number; active_stores: number; orders: number;
    gmv_inr: number; paid_order_value_inr: number; pos_collected_inr: number;
  };
  trends: Array<{ bucket: string; orders: number; gmv_inr: number; new_customers: number }>;
  payment_status: Array<{ status: string; order_count: number; amount_inr: number }>;
  payment_reconciliation: {
    pos_sales_count: number; pos_sales_total_inr: number; pos_payments_total_inr: number;
    pos_outstanding_inr: number; pos_overpaid_inr: number; pos_sales_without_payment: number;
  };
  store_performance: Array<{ store_id: string; store_name: string; retailer_name: string | null; order_count: number; gmv_inr: number }>;
  operational: { open_disputes: number; pending_suppliers: number; open_orders: number };
};
type KpiActual = { metric_key:string; display_name:string; period:string; target_value:number; target_unit:string; actual_value:number|null; actual_unit:string|null; source_status:string };

const card = "rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6";
const money = (value:number) => "₹" + Number(value ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const number = (value:number) => Number(value ?? 0).toLocaleString("en-IN");
const periods = [{value:"7d",label:"Last 7 days"},{value:"30d",label:"Last 30 days"},{value:"90d",label:"Last 90 days"},{value:"12w",label:"Last 12 weeks"},{value:"12m",label:"Last 12 months"}];

export default function CompanyAdminAnalytics({analytics,period,onPeriodChange,actuals,onNavigate}:{analytics:DashboardAnalytics|null;period:string;onPeriodChange:(period:string)=>void;actuals:KpiActual[];onNavigate:(tab:string)=>void}) {
  if (!analytics) return <section className={card+" mt-7"}><h2 className="text-base font-semibold">Analytics are loading</h2><p className="mt-2 text-xs text-[#87948a]">Live analytics are not available yet. Refresh the Admin dashboard and review any permission or data-source error shown above.</p></section>;
  const trend = analytics.trends ?? [];
  const maxGmv = Math.max(1,...trend.map(point=>point.gmv_inr));
  const maxOrders = Math.max(1,...trend.map(point=>point.orders));
  const maxCustomers = Math.max(1,...trend.map(point=>point.new_customers));
  const generated = new Date(analytics.generated_at);
  const metricCards = [
    {label:"Orders",value:number(analytics.summary.orders),hint:"Selected reporting period",destination:"Retailers Management"},
    {label:"GMV",value:money(analytics.summary.gmv_inr),hint:"Gross sales value; not Lokli revenue",destination:"Retailers Management"},
    {label:"Registered customers",value:number(analytics.summary.customers),hint:"All customer accounts",destination:"Customer Management"},
    {label:"Retailers",value:number(analytics.summary.retailers),hint:"Retailer organisations",destination:"Retailers Management"},
    {label:"Active stores",value:number(analytics.summary.active_stores)+" / "+number(analytics.summary.stores),hint:"Active / total stores",destination:"Retailers Management"},
    {label:"Manufacturers",value:number(analytics.summary.manufacturers),hint:"Manufacturer organisations",destination:"Manufacturer Management"},
    {label:"Suppliers",value:number(analytics.summary.suppliers),hint:"Supplier organisations",destination:"Supplier Management"},
    {label:"Paid order value",value:money(analytics.summary.paid_order_value_inr),hint:"Orders marked paid / captured",destination:"KPI"},
    {label:"POS collections",value:money(analytics.summary.pos_collected_inr),hint:"Recorded POS payment entries",destination:"KPI"},
  ];
  return <div className="mt-7 space-y-5">
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7e9181]">Platform intelligence</p><h2 className="mt-1 text-lg font-semibold">Business performance & insights</h2><p className="mt-1 text-[10px] text-[#87948a]">Live Lokli records · Generated {Number.isNaN(generated.getTime())?"—":generated.toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})}</p></div>
        <label className="text-[10px] font-semibold text-[#647568]">Reporting period<select aria-label="Analytics reporting period" value={period} onChange={event=>onPeriodChange(event.target.value)} className="ml-2 rounded-xl border border-[#dce5dc] bg-white px-3 py-2 text-xs font-semibold text-[#405d48]">{periods.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{metricCards.map(item=><article key={item.label} className="rounded-xl border border-[#e8eee6] bg-[#fbfdfb] p-4"><p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#839187]">{item.label}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-[#1d4932]">{item.value}</p><p className="mt-1 text-[10px] text-[#94a095]">{item.hint}</p><button type="button" onClick={()=>onNavigate(item.destination)} className="mt-3 text-[10px] font-semibold text-[#315e45] underline underline-offset-2">Open {item.destination} →</button></article>)}</div>
    </section>

    <div className="grid gap-4 2xl:grid-cols-2">
      <section className={card}>
        <h3 className="text-sm font-semibold">GMV trend</h3><p className="mt-1 text-[10px] text-[#87948a]">Gross sales value per reporting bucket.</p>
        <div className="mt-4 flex h-44 items-end gap-1 overflow-x-auto border-b border-[#edf1ec] pb-1">{trend.map(point=><div key={point.bucket} title={new Date(point.bucket).toLocaleDateString("en-IN")+": "+money(point.gmv_inr)} className="flex h-full min-w-[12px] flex-1 items-end"><div className="w-full rounded-t bg-[#4d8b61]" style={{height:Math.max(2,point.gmv_inr/maxGmv*100)+"%"}}/></div>)}</div>
        <p className="mt-2 text-[10px] text-[#87948a]">{trend.length} time buckets · Values shown in INR.</p>
      </section>
      <section className={card}>
        <h3 className="text-sm font-semibold">Order volume trend</h3><p className="mt-1 text-[10px] text-[#87948a]">Non-cancelled store orders plus standalone POS sales.</p>
        <div className="mt-4 flex h-44 items-end gap-1 overflow-x-auto border-b border-[#edf1ec] pb-1">{trend.map(point=><div key={point.bucket} title={new Date(point.bucket).toLocaleDateString("en-IN")+": "+number(point.orders)+" orders"} className="flex h-full min-w-[12px] flex-1 items-end"><div className="w-full rounded-t bg-[#83a96f]" style={{height:Math.max(2,point.orders/maxOrders*100)+"%"}}/></div>)}</div>
        <p className="mt-2 text-[10px] text-[#87948a]">Total orders in selected period: <strong className="text-[#315e45]">{number(analytics.summary.orders)}</strong></p>
      </section>
    </div>

    <div className="grid gap-4 2xl:grid-cols-2">
      <section className={card}>
        <h3 className="text-sm font-semibold">New customer registrations</h3><p className="mt-1 text-[10px] text-[#87948a]">Accounts created in each reporting bucket.</p>
        <div className="mt-4 flex h-40 items-end gap-1 overflow-x-auto border-b border-[#edf1ec] pb-1">{trend.map(point=><div key={point.bucket} title={new Date(point.bucket).toLocaleDateString("en-IN")+": "+number(point.new_customers)+" new customers"} className="flex h-full min-w-[12px] flex-1 items-end"><div className="w-full rounded-t bg-[#a4bd91]" style={{height:Math.max(2,point.new_customers/maxCustomers*100)+"%"}}/></div>)}</div>
        <p className="mt-2 text-[10px] text-[#87948a]">New registrations in period: <strong className="text-[#315e45]">{number(trend.reduce((sum,point)=>sum+point.new_customers,0))}</strong></p>
      </section>
      <section className={card}>
        <h3 className="text-sm font-semibold">Order payment status</h3><p className="mt-1 text-[10px] text-[#87948a]">Store order payment states; POS payment entries are reconciled separately.</p>
        <div className="mt-4 space-y-3">{analytics.payment_status.map(item=><div key={item.status} className="flex items-center justify-between gap-3 border-b border-[#f0f3ef] pb-2"><span className="text-xs capitalize text-[#53665a]">{item.status.replaceAll("_"," ")}</span><span className="text-right text-xs font-semibold tabular-nums">{number(item.order_count)} · {money(item.amount_inr)}</span></div>)}{analytics.payment_status.length===0?<p className="text-xs text-[#87948a]">No order payment records in this period.</p>:null}</div>
      </section>
    </div>

    <div className="grid gap-4 2xl:grid-cols-2">
      <section className={card}>
        <h3 className="text-sm font-semibold">Top retailer / store performance</h3><p className="mt-1 text-[10px] text-[#87948a]">Ranked by gross sales value in the selected period.</p>
        <div className="mt-4 space-y-3">{analytics.store_performance.map((store,index)=><div key={store.store_id} className="flex items-center justify-between gap-3 border-b border-[#f0f3ef] pb-2"><div className="flex min-w-0 items-center gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#f0f4ef] text-[10px] font-bold text-[#607664]">{index+1}</span><div className="min-w-0"><p className="truncate text-xs font-semibold">{store.store_name}</p><p className="truncate text-[10px] text-[#87948a]">{store.retailer_name??"Retailer"} · {number(store.order_count)} orders</p></div></div><strong className="shrink-0 text-xs text-[#315e45]">{money(store.gmv_inr)}</strong></div>)}{analytics.store_performance.length===0?<p className="text-xs text-[#87948a]">No store sales in this period.</p>:null}</div>
      </section>
      <section className={card}>
        <h3 className="text-sm font-semibold">POS payment reconciliation</h3><p className="mt-1 text-[10px] text-[#87948a]">Standalone POS sales compared with recorded POS payment entries.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">{[["POS sales",analytics.payment_reconciliation.pos_sales_total_inr],["Payments recorded",analytics.payment_reconciliation.pos_payments_total_inr],["Outstanding",analytics.payment_reconciliation.pos_outstanding_inr],["Overpaid",analytics.payment_reconciliation.pos_overpaid_inr]].map(([label,value])=><div key={String(label)} className="rounded-lg bg-[#f7faf6] p-3"><p className="text-[9px] uppercase tracking-wide text-[#87948a]">{label}</p><p className="mt-1 text-sm font-semibold text-[#315e45]">{money(Number(value))}</p></div>)}</div>
        <p className="mt-3 text-[10px] text-[#87948a]">{number(analytics.payment_reconciliation.pos_sales_count)} standalone POS sales · {number(analytics.payment_reconciliation.pos_sales_without_payment)} sales without recorded payment</p>
      </section>
    </div>

    <div className="grid gap-4 sm:grid-cols-3">
      <article className={card}><p className="text-[10px] uppercase tracking-wide text-[#87948a]">Open disputes</p><p className="mt-1 text-2xl font-semibold">{number(analytics.operational.open_disputes)}</p></article>
      <article className={card}><p className="text-[10px] uppercase tracking-wide text-[#87948a]">Pending suppliers</p><p className="mt-1 text-2xl font-semibold">{number(analytics.operational.pending_suppliers)}</p></article>
      <article className={card}><p className="text-[10px] uppercase tracking-wide text-[#87948a]">Open orders</p><p className="mt-1 text-2xl font-semibold">{number(analytics.operational.open_orders)}</p></article>
    </div>

    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">KPI performance against targets</h3><p className="mt-1 text-[10px] text-[#87948a]">Only metrics returned by the connected KPI service are shown; unsupported actuals remain blank.</p></div><span className="text-[10px] text-[#87948a]">{actuals.length} configured KPI measurements</span></div>
      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{actuals.map(metric=>{const actual=metric.actual_value===null?null:Number(metric.actual_value);const target=Number(metric.target_value);const progress=actual===null||target<=0?null:actual/target*100;return <article key={metric.metric_key+metric.period} className="rounded-xl border border-[#edf1ec] p-4"><p className="text-xs font-semibold">{metric.display_name}</p><p className="mt-2 text-xl font-semibold text-[#315e45]">{actual===null?"—":number(actual)} <span className="text-xs font-medium text-[#849087]">{metric.actual_unit??metric.target_unit}</span></p><p className="mt-1 text-[10px] text-[#8b978d]">Target {number(target)} · {metric.period} · {metric.source_status}</p>{progress!==null?<div className="mt-3"><div className="mb-1 flex justify-between text-[9px] text-[#829087]"><span>Target progress</span><span>{Math.round(progress)}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[#edf2ec]"><div className="h-full rounded-full bg-[#4d8b61]" style={{width:Math.min(100,Math.max(0,progress))+"%"}}/></div></div>:null}</article>})}{actuals.length===0?<p className="text-xs text-[#87948a]">No actual KPI measurements are currently available.</p>:null}</div>
    </section>
    <p className="text-[10px] text-[#98a399]">Scope note: GMV is gross merchandise value, not Lokli platform revenue. Payment-state totals cover store orders; POS collections and POS reconciliation use their own payment ledger. Trend buckets include non-cancelled store orders and standalone POS sales.</p>
  </div>;
}
