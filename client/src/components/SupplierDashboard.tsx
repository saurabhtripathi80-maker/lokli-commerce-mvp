import React,{useCallback,useEffect,useMemo,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {Activity,AlertTriangle,ArrowUpRight,Boxes,Building2,CalendarClock,CheckCircle2,ClipboardList,RefreshCw,Wallet,TrendingUp,Package,Clock3,TriangleAlert} from "lucide-react";

type Org={id:string;name:string};
type PO={id:string;po_number:string;status:string;grand_total_paise:number|null;expected_delivery_date:string|null;buyer_organization_id:string;buyer_name_snapshot:string;created_at:string};
type Invoice={id:string;invoice_number:string;invoice_total_paise:number;paid_amount_paise:number;due_date:string|null;payment_status:string;purchase_order_id:string;created_at?:string};
type Claim={id:string;status:string;claim_number:string;created_at:string;reason?:string};
type Stock={id:string;sku_id:string;available_quantity:number;reorder_level:number;expires_on:string|null;batch_number?:string|null};
type Movement={id:string;movement_type:string;quantity:number;created_at:string;sku_id:string};
type Stats={pos:PO[];invoices:Invoice[];claims:Claim[];stock:Stock[];partners:{buyer_organization_id:string;is_preferred:boolean}[];movements:Movement[];skuIds:string[]};
const localISO=(d:Date)=>{const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,10)};
const daysAgo=(n:number)=>{const d=new Date();d.setDate(d.getDate()-n);return localISO(d)};
const money=(p:number)=>"₹"+(Number(p||0)/100).toLocaleString("en-IN",{maximumFractionDigits:0});
const date=(s:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"}).format(new Date(s));
const statusText=(s:string)=>s.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
const empty:Stats={pos:[],invoices:[],claims:[],stock:[],partners:[],movements:[],skuIds:[]};
const errorMessage=(value:unknown,fallback:string)=>value&&typeof value==="object"&&"message" in value&&typeof (value as {message?:unknown}).message==="string"?(value as {message:string}).message:value instanceof Error?value.message:fallback;
function Metric({label,value,detail,icon:Icon,tone,href}:{label:string;value:string|number;detail:string;icon:any;tone:string;href:string}){
 return <a href={href} className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"><div className="flex items-start justify-between gap-2"><span className="text-xs font-semibold text-slate-500">{label}</span><span className={`rounded-xl p-2 ${tone}`}><Icon className="h-4 w-4"/></span></div><p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">{value}</p><p className="mt-1 text-[11px] text-slate-500">{detail}</p></a>;
}
function SalesChart({pos,from,to}:{pos:PO[];from:string;to:string}){
 const start=new Date(from+"T00:00:00"),end=new Date(to+"T00:00:00");
 const span=Math.max(1,Math.ceil((end.getTime()-start.getTime())/86400000)+1);
 const buckets=Array.from({length:Math.min(span,31)},(_,i)=>({label:"",sales:0,fulfilled:0}));
 pos.forEach(p=>{const d=new Date(p.created_at);const idx=Math.min(buckets.length-1,Math.max(0,Math.floor(((d.getTime()-start.getTime())/86400000)*buckets.length/span)));const amount=Number(p.grand_total_paise||0);buckets[idx].sales+=amount;if(["dispatched","received","partially_received"].includes(p.status))buckets[idx].fulfilled+=amount;});
 const max=Math.max(1,...buckets.flatMap(x=>[x.sales,x.fulfilled]));
 const points=(key:"sales"|"fulfilled")=>buckets.map((b,i)=>`${(i/(Math.max(1,buckets.length-1)))*720},${150-(b[key]/max)*130}`).join(" ");
 return <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold text-slate-900">Sales performance</h3><p className="mt-1 text-xs text-slate-500">Purchase order value trend for the selected period</p></div><div className="flex flex-wrap gap-3 text-[11px]"><span className="flex items-center gap-1.5 text-emerald-700"><i className="h-2 w-2 rounded-full bg-emerald-500"/>Total PO value</span><span className="flex items-center gap-1.5 text-blue-700"><i className="h-2 w-2 rounded-full bg-blue-500"/>Dispatched / received</span></div></div><div className="mt-4 overflow-hidden"><svg viewBox="0 0 720 175" role="img" aria-label="Line chart of purchase order value and dispatched or received order value" className="h-48 w-full overflow-visible"><g stroke="#e2e8f0" strokeDasharray="4 5"><path d="M0 20H720 M0 85H720 M0 150H720"/></g><polyline points={points("sales")} fill="none" stroke="#10b981" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/><polyline points={points("fulfilled")} fill="none" stroke="#3b82f6" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>{buckets.map((b,i)=><circle key={i} cx={(i/Math.max(1,buckets.length-1))*720} cy={150-(b.sales/max)*130} r="2.5" fill="#10b981"/>)}</svg><div className="flex justify-between text-[10px] text-slate-400"><span>{from}</span><span>{to}</span></div></div><p className="mt-2 text-[10px] text-slate-400">Daily values are grouped across the selected date range. This is supplier PO value, not retailer POS sell-through.</p></div>;
}
export function SupplierDashboard({orgs}:{orgs:Org[]}){
 const {user}=useOptionalSupabaseAuth();
 const [stats,setStats]=useState<Stats>(empty),[loading,setLoading]=useState(false),[error,setError]=useState(""),[refreshedAt,setRefreshedAt]=useState<string|null>(null);
 const [range,setRange]=useState("30"),[dateFrom,setDateFrom]=useState(daysAgo(29)),[dateTo,setDateTo]=useState(localISO(new Date()));
 const orgIds=useMemo(()=>orgs.map(o=>o.id),[orgs]);
 const load=useCallback(async()=>{
  if(!user||!orgIds.length){setStats(empty);return;}
  setLoading(true);setError("");
  try{
   const db=getSupabaseClient();
   const [po,allPOs,claims,stock,partners,movements,priceLists]=await Promise.all([
    db.from("purchase_orders").select("id,po_number,status,grand_total_paise,expected_delivery_date,buyer_organization_id,buyer_name_snapshot,created_at").in("supplier_organization_id",orgIds).gte("created_at",dateFrom+"T00:00:00").lte("created_at",dateTo+"T23:59:59").order("created_at",{ascending:false}).limit(1000),
    db.from("purchase_orders").select("id").in("supplier_organization_id",orgIds).order("created_at",{ascending:false}).limit(5000),
    db.from("supplier_return_claims").select("id,status,claim_number,created_at,reason").in("supplier_organization_id",orgIds).order("created_at",{ascending:false}).limit(200),
    db.from("supplier_warehouse_stock").select("id,sku_id,available_quantity,reorder_level,expires_on,batch_number").in("supplier_organization_id",orgIds).limit(3000),
    db.from("retailer_supplier_relationships").select("buyer_organization_id,is_preferred").in("supplier_organization_id",orgIds).eq("is_active",true).limit(1000),
    db.from("supplier_warehouse_stock_movements").select("id,movement_type,quantity,created_at,sku_id").in("supplier_organization_id",orgIds).order("created_at",{ascending:false}).limit(1000),
    db.from("supplier_price_lists").select("id").in("supplier_organization_id",orgIds).limit(500)
   ]);
   if(po.error)throw po.error;if(allPOs.error)throw allPOs.error;
   const poRows=(po.data??[]) as PO[];
   let invoiceRows:Invoice[]=[];
   const allPoIds=(allPOs.data??[]).map((x:any)=>x.id);
   if(allPoIds.length){const ir=await db.from("purchase_supplier_invoices").select("id,invoice_number,invoice_total_paise,paid_amount_paise,due_date,payment_status,purchase_order_id,created_at").in("purchase_order_id",allPoIds).order("due_date",{ascending:true}).limit(3000);if(ir.error)throw ir.error;invoiceRows=(ir.data??[]) as Invoice[];}
   const failed=[claims,stock,partners,movements,priceLists].find(x=>x.error);if(failed?.error)throw failed.error;
   const listIds=(priceLists.data??[]).map((x:any)=>x.id);let skuIds:string[]=[];
   if(listIds.length){const si=await db.from("supplier_price_list_items").select("sku_id").in("price_list_id",listIds).limit(5000);if(si.error)throw si.error;skuIds=(si.data??[]).map((x:any)=>x.sku_id).filter(Boolean);}
   skuIds=Array.from(new Set([...skuIds,...((stock.data??[]) as Stock[]).map(x=>x.sku_id),...(poRows.length?[]:[])]));
   setStats({pos:poRows,invoices:invoiceRows,claims:(claims.data??[]) as Claim[],stock:(stock.data??[]) as Stock[],partners:(partners.data??[]) as any[],movements:(movements.data??[]) as Movement[],skuIds});
   setRefreshedAt(new Date().toISOString());
  }catch(e){setError(errorMessage(e,"Supplier dashboard could not load live data."));}
  finally{setLoading(false);}
 },[user,orgIds,dateFrom,dateTo]);
 useEffect(()=>{void load();},[load]);
 const activePOs=stats.pos.filter(x=>!["received","cancelled","rejected","closed"].includes(x.status));
 const fulfilledOrders=stats.pos.filter(x=>["dispatched","received","partially_received"].includes(x.status));
 const outstanding=stats.invoices.reduce((n,x)=>n+Math.max(0,Number(x.invoice_total_paise||0)-Number(x.paid_amount_paise||0)),0);
 const overdue=stats.invoices.filter(x=>x.due_date&&x.due_date<localISO(new Date())&&Number(x.invoice_total_paise)>Number(x.paid_amount_paise)).length;
 const openClaims=stats.claims.filter(x=>!["closed","resolved","rejected"].includes(x.status)).length;
 const lowStock=stats.stock.filter(x=>Number(x.available_quantity)<=Number(x.reorder_level)).length;
 const expiring=stats.stock.filter(x=>x.expires_on&&x.expires_on>=localISO(new Date())&&x.expires_on<=daysAgo(-30)).length;
 const expired=stats.stock.filter(x=>x.expires_on&&x.expires_on<localISO(new Date())).length;
 const damaged=stats.movements.filter(x=>/damage|damaged|write.?off/i.test(x.movement_type)).length;
 const uniquePartners=new Set(stats.partners.map(x=>x.buyer_organization_id)).size;
 const recentPOs=stats.pos.slice(0,5);
 const totalSales=stats.pos.reduce((n,x)=>n+Number(x.grand_total_paise||0),0);
 const totalPOs=stats.pos.length;
 const today=localISO(new Date());
 const attentionCount=lowStock+expiring+expired+damaged+overdue+openClaims;
 const setPreset=(v:string)=>{setRange(v);const n=v==="7"?7:v==="90"?90:30;setDateFrom(daysAgo(n-1));setDateTo(today);};
 return <section id="supplier-dashboard" className="mt-6 space-y-5">
  <div className="overflow-hidden rounded-3xl bg-gradient-to-r from-[#123f35] via-[#176b58] to-[#2563a6] p-5 text-white shadow-sm sm:p-7"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-emerald-100">LOKLI · Supplier Command Centre</p><h2 className="mt-2 text-2xl font-bold sm:text-3xl">Supplier Dashboard</h2><p className="mt-2 max-w-2xl text-sm text-emerald-50/90">Sales, orders, retailer relationships, stock health and collections in one view.</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60"><RefreshCw className={`h-3.5 w-3.5 ${loading?"animate-spin":""}`}/>Refresh data</button></div><div className="mt-5 flex flex-wrap gap-2 text-[10px] text-white/90"><span className="rounded-full bg-white/15 px-3 py-1.5">{orgs.length} supplier organisation(s)</span><span className="rounded-full bg-white/15 px-3 py-1.5">{uniquePartners} active retailer partners</span><span className="rounded-full bg-white/15 px-3 py-1.5">{refreshedAt?"Updated "+date(refreshedAt):"Waiting for live data"}</span></div></div>
  {error?<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>:null}
  <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4"><div><h3 className="text-sm font-bold text-slate-900">Dashboard date range</h3><p className="mt-1 text-[11px] text-slate-500">Default: last 30 days. Choose a preset or custom dates.</p></div><div className="flex flex-wrap items-center gap-2"><select value={range} onChange={e=>setPreset(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="custom">Custom range</option></select><label className="text-[10px] text-slate-500">From<input aria-label="From date" type="date" value={dateFrom} max={dateTo} onChange={e=>{setRange("custom");setDateFrom(e.target.value)}} className="ml-2 rounded-lg border border-slate-200 px-2 py-2 text-xs text-slate-700"/></label><label className="text-[10px] text-slate-500">To<input aria-label="To date" type="date" value={dateTo} min={dateFrom} max={today} onChange={e=>{setRange("custom");setDateTo(e.target.value)}} className="ml-2 rounded-lg border border-slate-200 px-2 py-2 text-xs text-slate-700"/></label></div></div>
  <SalesChart pos={stats.pos} from={dateFrom} to={dateTo}/>
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
   <Metric label="Total sale / PO value" value={money(totalSales)} detail={dateFrom+" to "+dateTo} icon={TrendingUp} tone="bg-emerald-50 text-emerald-700" href="/supplier/purchase-orders"/>
   <Metric label="Active retailers" value={uniquePartners} detail={stats.partners.filter(x=>x.is_preferred).length+" preferred partners"} icon={Building2} tone="bg-violet-50 text-violet-700" href="/supplier/retailers"/>
   <Metric label="Total SKU" value={stats.skuIds.length} detail="Distinct listed / stocked SKUs" icon={Boxes} tone="bg-cyan-50 text-cyan-700" href="/supplier/catalogue"/>
   <Metric label="Profit" value="Not tracked" detail="Cost price / landed cost is not recorded consistently yet" icon={Activity} tone="bg-slate-100 text-slate-600" href="/supplier/analytics"/>
   <Metric label="Total orders" value={fulfilledOrders.length} detail="Dispatched or received orders in range" icon={Package} tone="bg-blue-50 text-blue-700" href="/supplier/purchase-orders"/>
   <Metric label="Outstanding invoice" value={money(outstanding)} detail={overdue+" overdue invoice(s)"} icon={Wallet} tone="bg-amber-50 text-amber-700" href="/supplier/invoices"/>
   <Metric label="Return claims" value={openClaims} detail="Open claims requiring action" icon={AlertTriangle} tone="bg-rose-50 text-rose-700" href="/supplier/returns"/>
   <Metric label="Total PO" value={totalPOs} detail="All purchase orders in selected period" icon={ClipboardList} tone="bg-indigo-50 text-indigo-700" href="/supplier/purchase-orders"/>
  </div>
  <div className="grid gap-4 xl:grid-cols-[1.2fr_.8fr]">
   <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between gap-3"><div><h3 className="font-bold text-slate-900">Recent purchase orders</h3><p className="mt-1 text-xs text-slate-500">Latest retailer activity in selected period</p></div><a href="/supplier/purchase-orders" className="text-xs font-semibold text-blue-700">View purchase orders →</a></div>{recentPOs.length===0?<p className="mt-5 rounded-xl bg-slate-50 p-4 text-xs text-slate-500">No purchase orders in this date range.</p>:<div className="mt-4 space-y-3">{recentPOs.map(po=><div key={po.id} className="flex items-center gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0"><span className="rounded-xl bg-blue-50 p-2 text-blue-700"><ClipboardList className="h-4 w-4"/></span><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-800">{po.po_number} · {po.buyer_name_snapshot}</p><p className="mt-1 text-[10px] text-slate-500">{date(po.created_at)} · {statusText(po.status)}</p></div><span className="text-xs font-bold text-slate-800">{money(Number(po.grand_total_paise||0))}</span></div>)}</div>}</div>
   <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600"/><h3 className="font-bold text-slate-900">Supplier attention</h3></div><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700">{attentionCount} items</span></div><div className="mt-3 space-y-2 text-xs">{lowStock>0?<a href="/supplier/warehouse" className="flex justify-between rounded-lg bg-cyan-50 p-3 text-cyan-800"><span>Low stock / SKU at reorder level</span><b>{lowStock}</b></a>:null}{expiring>0?<a href="/supplier/warehouse" className="flex justify-between rounded-lg bg-amber-50 p-3 text-amber-800"><span>Expiry within 30 days</span><b>{expiring}</b></a>:null}{expired>0?<a href="/supplier/warehouse" className="flex justify-between rounded-lg bg-rose-50 p-3 text-rose-800"><span>Expired stock batches</span><b>{expired}</b></a>:null}{damaged>0?<a href="/supplier/warehouse" className="flex justify-between rounded-lg bg-orange-50 p-3 text-orange-800"><span>Damage / write-off movements</span><b>{damaged}</b></a>:null}{overdue>0?<a href="/supplier/invoices" className="flex justify-between rounded-lg bg-amber-50 p-3 text-amber-800"><span>Overdue invoices</span><b>{overdue}</b></a>:null}{openClaims>0?<a href="/supplier/returns" className="flex justify-between rounded-lg bg-rose-50 p-3 text-rose-800"><span>Open return claims</span><b>{openClaims}</b></a>:null}{!attentionCount?<p className="rounded-lg bg-emerald-50 p-3 text-emerald-800"><CheckCircle2 className="mr-1 inline h-4 w-4"/>No urgent supplier actions.</p>:null}</div><p className="mt-4 text-[10px] text-slate-500">Only recorded stock batches and movements are counted. Keep expiry and damage entries updated in Warehouse.</p></div>
  </div>
  <div className="rounded-2xl border border-slate-200 bg-white p-5"><div><h3 className="font-bold text-slate-900">Quick actions</h3><p className="mt-1 text-xs text-slate-500">Jump directly to the supplier task you need.</p></div><div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{[["Complete business profile","/supplier/profile"],["Respond to retailer RFQs","/supplier/rfq"],["Submit a product","/supplier/catalogue"],["Update price lists","/supplier/price-lists"],["Manage warehouse stock","/supplier/warehouse"],["Review invoices & payments","/supplier/invoices"]].map(([label,href])=><a key={href} href={href} className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-white">{label}<ArrowUpRight className="h-4 w-4 text-slate-400"/></a>)}</div></div>
 </section>;
}
