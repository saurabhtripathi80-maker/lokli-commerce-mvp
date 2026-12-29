import React,{useCallback,useEffect,useMemo,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {Activity,AlertTriangle,ArrowUpRight,Bell,Boxes,Building2,CalendarClock,CheckCircle2,ClipboardList,FileText,PackageCheck,RefreshCw,RotateCcw,ShieldCheck,Tag,Truck,Users,Wallet} from "lucide-react";

type Org={id:string;name:string};
type PO={id:string;po_number:string;status:string;grand_total_paise:number|null;expected_delivery_date:string|null;buyer_organization_id:string;buyer_name_snapshot:string;created_at:string};
type Invoice={id:string;invoice_number:string;invoice_total_paise:number;paid_amount_paise:number;due_date:string|null;payment_status:string;purchase_order_id:string};
type Claim={id:string;status:string;claim_number:string;created_at:string};
type Stock={sku_id:string;available_quantity:number;reorder_level:number};
type Notice={id:string;title:string;body:string;event_type:string;created_at:string;read_at:string|null};
type Stats={pos:PO[];invoices:Invoice[];claims:Claim[];stock:Stock[];partners:{buyer_organization_id:string;is_preferred:boolean}[];notices:Notice[];offers:number;bookings:number};

const money=(p:number)=>"₹"+(Number(p||0)/100).toLocaleString("en-IN",{maximumFractionDigits:0});
const date=(s:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"}).format(new Date(s));
const statusText=(s:string)=>s.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
const empty:Stats={pos:[],invoices:[],claims:[],stock:[],partners:[],notices:[],offers:0,bookings:0};

function Metric({label,value,detail,icon:Icon,tone,href}:{label:string;value:string|number;detail:string;icon:any;tone:string;href:string}){
 return <a href={href} className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
  <div className="flex items-start justify-between gap-2"><span className="text-xs font-semibold text-slate-500">{label}</span><span className={`rounded-xl p-2 ${tone}`}><Icon className="h-4 w-4"/></span></div>
  <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">{value}</p><p className="mt-1 text-[11px] text-slate-500">{detail}</p>
 </a>;
}

export function SupplierDashboard({orgs}:{orgs:Org[]}){
 const {user}=useOptionalSupabaseAuth();
 const [stats,setStats]=useState<Stats>(empty);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState("");
 const [refreshedAt,setRefreshedAt]=useState<string|null>(null);
 const orgIds=useMemo(()=>orgs.map(o=>o.id),[orgs]);
 const load=useCallback(async()=>{
  if(!user||!orgIds.length){setStats(empty);return;}
  setLoading(true);setError("");
  try{
   const db=getSupabaseClient();
   const [po,claims,stock,partners,notices,offers,bookings]=await Promise.all([
    db.from("purchase_orders").select("id,po_number,status,grand_total_paise,expected_delivery_date,buyer_organization_id,buyer_name_snapshot,created_at").in("supplier_organization_id",orgIds).order("created_at",{ascending:false}).limit(300),
    db.from("supplier_return_claims").select("id,status,claim_number,created_at").in("supplier_organization_id",orgIds).order("created_at",{ascending:false}).limit(100),
    db.from("supplier_warehouse_stock").select("sku_id,available_quantity,reorder_level").in("supplier_organization_id",orgIds).limit(1000),
    db.from("retailer_supplier_relationships").select("buyer_organization_id,is_preferred").in("supplier_organization_id",orgIds).eq("is_active",true).limit(500),
    db.from("supplier_operational_notifications").select("id,title,body,event_type,created_at,read_at").in("organization_id",orgIds).order("created_at",{ascending:false}).limit(8),
    db.from("supplier_group_buy_campaigns").select("id,status").in("supplier_organization_id",orgIds).eq("status","active").gt("ends_at",new Date().toISOString()),
    db.from("supplier_group_buy_bookings").select("id,campaign_id,supplier_group_buy_campaigns!inner(supplier_organization_id)").in("supplier_group_buy_campaigns.supplier_organization_id",orgIds).limit(1000)
   ]);
   if(po.error)throw po.error;
   const poRows=(po.data??[]) as PO[];
   let invoiceRows:Invoice[]=[];
   if(poRows.length){
    const ir=await db.from("purchase_supplier_invoices").select("id,invoice_number,invoice_total_paise,paid_amount_paise,due_date,payment_status,purchase_order_id").in("purchase_order_id",poRows.map(x=>x.id)).order("due_date",{ascending:true}).limit(300);
    if(ir.error)throw ir.error;
    invoiceRows=(ir.data??[]) as Invoice[];
   }
   const failed=[claims,stock,partners,notices,offers,bookings].find(x=>x.error);
   if(failed?.error)throw failed.error;
   setStats({pos:poRows,invoices:invoiceRows,claims:(claims.data??[]) as Claim[],stock:(stock.data??[]) as Stock[],partners:(partners.data??[]) as any[],notices:(notices.data??[]) as Notice[],offers:(offers.data??[]).length,bookings:(bookings.data??[]).length});
   setRefreshedAt(new Date().toISOString());
  }catch(e){setError(e instanceof Error?e.message:"Supplier dashboard could not load live data.");}
  finally{setLoading(false);}
 },[user,orgIds]);
 useEffect(()=>{void load();},[load]);
 const activePOs=stats.pos.filter(x=>!["received","cancelled","rejected","closed"].includes(x.status));
 const pendingPOs=stats.pos.filter(x=>["pending_supplier_confirmation","confirmed","partially_dispatched","partially_received"].includes(x.status));
 const outstanding=stats.invoices.reduce((n,x)=>n+Math.max(0,Number(x.invoice_total_paise||0)-Number(x.paid_amount_paise||0)),0);
 const overdue=stats.invoices.filter(x=>x.due_date&&x.due_date<new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"})&&Number(x.invoice_total_paise)>Number(x.paid_amount_paise)).length;
 const openClaims=stats.claims.filter(x=>!["closed","resolved","rejected"].includes(x.status)).length;
 const lowStock=stats.stock.filter(x=>Number(x.available_quantity)<=Number(x.reorder_level)).length;
 const uniquePartners=new Set(stats.partners.map(x=>x.buyer_organization_id)).size;
 const recentPOs=stats.pos.slice(0,5);
 const openNotices=stats.notices.filter(x=>!x.read_at);
 const maxValue=Math.max(1,...stats.pos.slice(0,7).map(x=>Number(x.grand_total_paise||0)));
 const poValue=stats.pos.reduce((n,x)=>n+Number(x.grand_total_paise||0),0);
 const quick=[["RFQ & Quotations","supplier-rfq","Request and compare retailer quotes","from-blue-50 text-blue-700 border-blue-100",ClipboardList],["Price Management","supplier-price-management","Wholesale rates and trade terms","from-violet-50 text-violet-700 border-violet-100",Wallet],["Product Catalogue","supplier-product-catalogue","Supplier products and SKU submissions","from-indigo-50 text-indigo-700 border-indigo-100",Tag],["Retailer Network","supplier-retailer-network","Partner marts and relationships","from-fuchsia-50 text-fuchsia-700 border-fuchsia-100",Users],["Purchase Orders","supplier-purchase-orders","Confirm, dispatch and receive","from-emerald-50 text-emerald-700 border-emerald-100",PackageCheck],["Dispatch & Logistics","supplier-purchase-orders","Shipment and delivery updates","from-amber-50 text-amber-700 border-amber-100",Truck],["Warehouse & Inventory","supplier-warehouse","Stock, batches and reorder levels","from-cyan-50 text-cyan-700 border-cyan-100",Boxes],["Quality & Compliance","supplier-quality","Inspections, recalls and documents","from-rose-50 text-rose-700 border-rose-100",ShieldCheck],["Invoices & Payments","supplier-invoices","GST reconciliation and settlements","from-sky-50 text-sky-700 border-sky-100",FileText],["Returns & Claims","supplier-returns","Resolve returns and credit notes","from-orange-50 text-orange-700 border-orange-100",RotateCcw],["Analytics & Reports","supplier-analytics","Supplier performance and exports","from-purple-50 text-purple-700 border-purple-100",Activity],["Notifications","supplier-notifications-panel","Actionable supplier alerts","from-pink-50 text-pink-700 border-pink-100",Bell]] as const;
 return <section id="supplier-dashboard" className="mt-6 space-y-5">
  <div className="overflow-hidden rounded-3xl bg-gradient-to-r from-[#123f35] via-[#176b58] to-[#2563a6] p-5 text-white shadow-sm sm:p-7">
   <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-emerald-100">LOKLI · Supplier Command Centre</p><h2 className="mt-2 text-2xl font-bold sm:text-3xl">Supplier Dashboard</h2><p className="mt-2 max-w-2xl text-sm text-emerald-50/90">A live view of procurement, retailer relationships, stock health and collections across your supplier organisation.</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60"><RefreshCw className={`h-3.5 w-3.5 ${loading?"animate-spin":""}`}/>Refresh data</button></div>
   <div className="mt-5 flex flex-wrap gap-2 text-[10px] text-white/90"><span className="rounded-full bg-white/15 px-3 py-1.5">{orgs.length} supplier organisation(s)</span><span className="rounded-full bg-white/15 px-3 py-1.5">{uniquePartners} active retailer partners</span><span className="rounded-full bg-white/15 px-3 py-1.5">{refreshedAt?"Updated "+date(refreshedAt):"Waiting for live data"}</span></div>
  </div>
  {error?<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>:null}
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
   <Metric label="Active purchase orders" value={activePOs.length} detail={pendingPOs.length+" awaiting action / confirmation"} icon={ClipboardList} tone="bg-blue-50 text-blue-700" href="#supplier-purchase-orders"/>
   <Metric label="Outstanding receivables" value={money(outstanding)} detail={overdue+" overdue invoice(s)"} icon={Wallet} tone="bg-amber-50 text-amber-700" href="#supplier-invoices"/>
   <Metric label="Open return claims" value={openClaims} detail="Claims needing supplier response or closure" icon={AlertTriangle} tone="bg-rose-50 text-rose-700" href="#supplier-returns"/>
   <Metric label="Low-stock alerts" value={lowStock} detail={stats.stock.length+" tracked SKU stock records"} icon={Boxes} tone="bg-cyan-50 text-cyan-700" href="#supplier-warehouse"/>
   <Metric label="Retailer network" value={uniquePartners} detail={stats.partners.filter(x=>x.is_preferred).length+" preferred relationships"} icon={Building2} tone="bg-violet-50 text-violet-700" href="#supplier-retailer-network"/>
   <Metric label="Active wholesale offers" value={stats.offers} detail={stats.bookings+" retailer bookings"} icon={ArrowUpRight} tone="bg-emerald-50 text-emerald-700" href="#supplier-group-buying"/>
   <Metric label="Purchase order value" value={money(poValue)} detail={stats.pos.length+" purchase orders in view"} icon={Activity} tone="bg-indigo-50 text-indigo-700" href="#supplier-purchase-orders"/>
   <Metric label="Unread operational alerts" value={openNotices.length} detail={stats.notices.length+" latest notifications loaded"} icon={CalendarClock} tone="bg-fuchsia-50 text-fuchsia-700" href="#supplier-notifications"/>
  </div>
  <div className="grid gap-4 xl:grid-cols-[1.2fr_.8fr]">
   <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between gap-3"><div><h3 className="font-bold text-slate-900">Recent purchase orders</h3><p className="mt-1 text-xs text-slate-500">Latest activity from retailer partners</p></div><a href="#supplier-purchase-orders" className="text-xs font-semibold text-blue-700">View all →</a></div>
    {recentPOs.length===0?<p className="mt-5 rounded-xl bg-slate-50 p-4 text-xs text-slate-500">No purchase orders available yet. New retailer orders will appear here.</p>:<div className="mt-4 space-y-3">{recentPOs.map(po=><div key={po.id} className="flex items-center gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0"><span className="rounded-xl bg-blue-50 p-2 text-blue-700"><ClipboardList className="h-4 w-4"/></span><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-800">{po.po_number} · {po.buyer_name_snapshot}</p><p className="mt-1 text-[10px] text-slate-500">{date(po.created_at)} · {statusText(po.status)}</p></div><span className="text-xs font-bold text-slate-800">{money(Number(po.grand_total_paise||0))}</span></div>)}</div>}
   </div>
   <div className="rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-bold text-slate-900">PO value trend · latest records</h3><p className="mt-1 text-xs text-slate-500">Relative order value, not a fabricated time-series</p><div className="mt-5 space-y-3">{stats.pos.slice(0,7).map(po=><div key={po.id}><div className="mb-1 flex justify-between gap-3 text-[10px]"><span className="truncate text-slate-600">{po.po_number}</span><strong className="text-slate-800">{money(Number(po.grand_total_paise||0))}</strong></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-600" style={{width:`${Math.max(3,Number(po.grand_total_paise||0)/maxValue*100)}%`}}/></div></div>)}{stats.pos.length===0?<p className="text-xs text-slate-500">Order values will appear after the first PO.</p>:null}</div></div>
  </div>
  <div><div className="mb-3 flex items-end justify-between gap-3"><div><h3 className="font-bold text-slate-900">Supplier workspaces</h3><p className="mt-1 text-xs text-slate-500">Choose a workflow. Each module opens its operational tools.</p></div><span className="text-[10px] font-semibold text-slate-400">12 work areas</span></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{quick.map(([name,id,desc,tone,Icon])=><a key={id+name} href={`#${id}`} className={`rounded-2xl border bg-gradient-to-br p-4 transition hover:-translate-y-0.5 hover:shadow-sm ${tone}`}><Icon className="h-5 w-5"/><p className="mt-3 text-sm font-bold">{name}</p><p className="mt-1 text-[10px] opacity-80">{desc}</p><p className="mt-3 text-[10px] font-bold">Open workspace →</p></a>)}</div></div>
  <div className="grid gap-4 md:grid-cols-2"><div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600"/><h3 className="font-bold text-slate-900">Needs attention</h3></div><div className="mt-3 space-y-2 text-xs">{overdue>0?<p className="rounded-lg bg-amber-50 p-3 text-amber-800">{overdue} invoice(s) are overdue. Review payment follow-up.</p>:null}{openClaims>0?<p className="rounded-lg bg-rose-50 p-3 text-rose-800">{openClaims} return claim(s) need an update.</p>:null}{lowStock>0?<p className="rounded-lg bg-cyan-50 p-3 text-cyan-800">{lowStock} warehouse SKU(s) are at or below reorder level.</p>:null}{pendingPOs.length>0?<p className="rounded-lg bg-blue-50 p-3 text-blue-800">{pendingPOs.length} purchase order(s) may need confirmation or dispatch.</p>:null}{!overdue&&!openClaims&&!lowStock&&!pendingPOs.length?<p className="rounded-lg bg-emerald-50 p-3 text-emerald-800"><CheckCircle2 className="mr-1 inline h-4 w-4"/>No urgent supplier actions from the loaded records.</p>:null}</div></div>
   <div id="supplier-notifications" className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between"><h3 className="font-bold text-slate-900">Latest notifications</h3><a href="#supplier-notifications-panel" className="text-xs font-semibold text-blue-700">Open inbox →</a></div>{stats.notices.length===0?<p className="mt-3 text-xs text-slate-500">No operational notifications.</p>:<div className="mt-3 space-y-3">{stats.notices.slice(0,4).map(n=><div key={n.id} className="border-b border-slate-100 pb-2 last:border-0"><p className="text-xs font-semibold text-slate-800">{n.title}</p><p className="mt-1 line-clamp-2 text-[10px] text-slate-500">{n.body}</p></div>)}</div>}</div>
  </div>
 </section>;
}
