import React,{useCallback,useEffect,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {Activity,Clock3,Download,PackageCheck,ReceiptText,ShieldAlert} from "lucide-react";

type Org={id:string;name:string};
type PO={id:string;po_number:string;buyer_organization_id:string;supplier_organization_id:string;buyer_name_snapshot:string;supplier_name_snapshot:string;expected_delivery_date:string|null;created_at:string};
type POLine={id:string;purchase_order_id:string;ordered_quantity:number};
type Receipt={id:string;purchase_order_id:string;received_at:string};
type ReceiptLine={goods_receipt_id:string;purchase_order_item_id:string;quantity_accepted:number};
type Invoice={id:string;purchase_order_id:string;invoice_total_paise:number;due_date:string|null;reconciliation_status:string};
type Dispute={invoice_id:string;status:string};
type Payment={invoice_id:string;amount_paise:number;payment_date:string};

const pct=(n:number,d:number)=>d?Math.round(n/d*100):null;
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
const metric=(v:number|null)=>v===null?"Not enough data":v+"%";

export function SupplierPerformanceScorecard({mode,orgs}:{mode:"supplier"|"retailer";orgs:Org[]}) {
  const {user}=useOptionalSupabaseAuth();
  const [pos,setPos]=useState<PO[]>([]);
  const [lines,setLines]=useState<POLine[]>([]);
  const [receipts,setReceipts]=useState<Receipt[]>([]);
  const [receiptLines,setReceiptLines]=useState<ReceiptLine[]>([]);
  const [invoices,setInvoices]=useState<Invoice[]>([]);
  const [disputes,setDisputes]=useState<Dispute[]>([]);
  const [payments,setPayments]=useState<Payment[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");

  const load=useCallback(async()=>{
    if(!user||!orgs.length){setPos([]);setLines([]);setReceipts([]);setReceiptLines([]);setInvoices([]);setDisputes([]);setPayments([]);return;}
    setLoading(true);setError("");
    const db=getSupabaseClient();
    const field=mode==="supplier"?"supplier_organization_id":"buyer_organization_id";
    const pr=await db.from("purchase_orders").select("id,po_number,buyer_organization_id,supplier_organization_id,buyer_name_snapshot,supplier_name_snapshot,expected_delivery_date,created_at").in(field,orgs.map(x=>x.id)).order("created_at",{ascending:false}).limit(200);
    if(pr.error){setError(pr.error.message);setLoading(false);return;}
    const poRows=(pr.data??[]) as PO[];setPos(poRows);
    const poIds=poRows.map(x=>x.id);
    if(!poIds.length){setLines([]);setReceipts([]);setReceiptLines([]);setInvoices([]);setDisputes([]);setPayments([]);setLoading(false);return;}
    const [lr,rr,ir]=await Promise.all([
      db.from("purchase_order_items").select("id,purchase_order_id,ordered_quantity").in("purchase_order_id",poIds),
      db.from("purchase_goods_receipts").select("id,purchase_order_id,received_at").in("purchase_order_id",poIds),
      db.from("purchase_supplier_invoices").select("id,purchase_order_id,invoice_total_paise,due_date,reconciliation_status").in("purchase_order_id",poIds)
    ]);
    if(lr.error||rr.error||ir.error){setError(lr.error?.message||rr.error?.message||ir.error?.message||"Could not load supplier performance data.");setLoading(false);return;}
    const lineRows=(lr.data??[]) as POLine[],receiptRows=(rr.data??[]) as Receipt[],invoiceRows=(ir.data??[]) as Invoice[];
    setLines(lineRows);setReceipts(receiptRows);setInvoices(invoiceRows);
    const receiptIds=receiptRows.map(x=>x.id),invoiceIds=invoiceRows.map(x=>x.id);
    const [rl,dr,prm]=await Promise.all([
      receiptIds.length?db.from("purchase_goods_receipt_items").select("goods_receipt_id,purchase_order_item_id,quantity_accepted").in("goods_receipt_id",receiptIds):Promise.resolve({data:[],error:null}),
      invoiceIds.length?db.from("supplier_invoice_disputes").select("invoice_id,status").in("invoice_id",invoiceIds):Promise.resolve({data:[],error:null}),
      invoiceIds.length?db.from("purchase_supplier_invoice_payments").select("invoice_id,amount_paise,payment_date").in("invoice_id",invoiceIds):Promise.resolve({data:[],error:null})
    ]);
    if(rl.error||dr.error||prm.error){setError(rl.error?.message||dr.error?.message||prm.error?.message||"Could not load scorecard detail.");setLoading(false);return;}
    setReceiptLines((rl.data??[]) as ReceiptLine[]);setDisputes((dr.data??[]) as Dispute[]);setPayments((prm.data??[]) as Payment[]);
    setLoading(false);
  },[user,mode,orgs]);
  useEffect(()=>{void load();},[load]);

  const partnerMap=new Map<string,{id:string;name:string;orders:PO[];ordered:number;accepted:number;complete:number;onTimeEligible:number;onTime:number;reviewed:number;matched:number;disputed:number;dueInvoices:number;paidOnTime:number}>();
  const receiptById=new Map(receipts.map(r=>[r.id,r]));
  const acceptedByLine=new Map<string,number>();
  const completionDateByLine=new Map<string,string>();
  for(const line of lines){
    const lineReceipts=receiptLines.filter(x=>x.purchase_order_item_id===line.id);
    const accepted=lineReceipts.reduce((sum,x)=>sum+Number(x.quantity_accepted||0),0);
    acceptedByLine.set(line.id,accepted);
    const completionReceipts=lineReceipts.map(x=>receiptById.get(x.goods_receipt_id)).filter((x):x is Receipt=>Boolean(x)).sort((a,b)=>Date.parse(a.received_at)-Date.parse(b.received_at));
    let running=0;
    for(const receipt of completionReceipts){
      running+=lineReceipts.filter(x=>x.goods_receipt_id===receipt.id).reduce((sum,x)=>sum+Number(x.quantity_accepted||0),0);
      if(running>=Number(line.ordered_quantity)){completionDateByLine.set(line.id,receipt.received_at);break;}
    }
  }
  for(const po of pos){
    const partner=mode==="retailer"?(po.supplier_name_snapshot||"Supplier"):(po.buyer_name_snapshot||"Retailer");
    const partnerId=mode==="retailer"?po.supplier_organization_id:po.buyer_organization_id;
    const item=partnerMap.get(partnerId)||{id:partnerId,name:partner,orders:[],ordered:0,accepted:0,complete:0,onTimeEligible:0,onTime:0,reviewed:0,matched:0,disputed:0,dueInvoices:0,paidOnTime:0};
    const poLines=lines.filter(x=>x.purchase_order_id===po.id);
    let poComplete=poLines.length>0;
    let poCompleteAt=0;
    for(const line of poLines){
      const ordered=Number(line.ordered_quantity||0),accepted=acceptedByLine.get(line.id)||0;
      item.ordered+=ordered;item.accepted+=Math.min(accepted,ordered);
      const completedAt=completionDateByLine.get(line.id);
      if(!completedAt)poComplete=false;else poCompleteAt=Math.max(poCompleteAt,Date.parse(completedAt));
    }
    if(poComplete){item.complete+=1;if(po.expected_delivery_date&&poCompleteAt){item.onTimeEligible+=1;const actualDate=new Date(poCompleteAt).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});if(actualDate<=po.expected_delivery_date)item.onTime+=1;}}
    item.orders.push(po);partnerMap.set(partnerId,item);
  }
  const reviewedStatuses=["matched","accepted_with_variance","disputed"];
  for(const invoice of invoices){
    const po=pos.find(x=>x.id===invoice.purchase_order_id);
    if(!po)continue;
    const partner=mode==="retailer"?(po.supplier_name_snapshot||"Supplier"):(po.buyer_name_snapshot||"Retailer");
    const partnerId=mode==="retailer"?po.supplier_organization_id:po.buyer_organization_id;
    const item=partnerMap.get(partnerId);if(!item)continue;
    if(reviewedStatuses.includes(invoice.reconciliation_status)){item.reviewed+=1;if(invoice.reconciliation_status==="matched")item.matched+=1;}
    if(disputes.some(d=>d.invoice_id===invoice.id&&["open","supplier_responded","resolved_payable","resolved_credit_note","credit_note_pending"].includes(d.status)))item.disputed+=1;
    const dueDate=invoice.due_date;
    if(dueDate&&dueDate<=today()){
      item.dueInvoices+=1;
      const paidByDue=payments.filter(p=>p.invoice_id===invoice.id&&p.payment_date<=dueDate).reduce((sum,p)=>sum+Number(p.amount_paise||0),0);
      if(paidByDue>=Number(invoice.invoice_total_paise||0))item.paidOnTime+=1;
    }
  }
  const rows=Array.from(partnerMap.values()).sort((a,b)=>b.orders.length-a.orders.length);
  const exportCsv=()=>{
    const header=["Partner","Purchase orders","Ordered units","Accepted units","Accepted fill rate","On-time completion","Reviewed invoices","Matched invoices","Invoice match rate","Disputed invoices","Dispute rate","Due invoices","Paid on time","Payment on-time rate"];
    const data=rows.map(row=>[
      row.name,row.orders.length,row.ordered,row.accepted,pct(row.accepted,row.ordered)===null?"":pct(row.accepted,row.ordered)+"%",
      pct(row.onTime,row.onTimeEligible)===null?"":pct(row.onTime,row.onTimeEligible)+"%",row.reviewed,row.matched,
      pct(row.matched,row.reviewed)===null?"":pct(row.matched,row.reviewed)+"%",row.disputed,
      pct(row.disputed,row.reviewed)===null?"":pct(row.disputed,row.reviewed)+"%",row.dueInvoices,row.paidOnTime,
      pct(row.paidOnTime,row.dueInvoices)===null?"":pct(row.paidOnTime,row.dueInvoices)+"%"
    ]);
    const csv=[header,...data].map(line=>line.map(value=>"\""+String(value??"").replace(/"/g,'""')+"\"").join(",")).join("\r\n");
    const blob=new Blob(["\\uFEFF",csv],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);const anchor=document.createElement("a");
    anchor.href=url;anchor.download="lokli-supplier-performance-"+today()+".csv";anchor.click();URL.revokeObjectURL(url);
  };
  const enoughData=pos.length>0;
  return <section className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2"><Activity className="h-5 w-5 text-[#55725b]"/><h2 className="font-semibold">Supplier performance scorecard</h2></div><p className="mt-1 text-xs text-[#68756b]">{mode==="retailer"?"Supplier-wise delivery, fill, invoice and dispute performance.":"Retailer-wise fulfilment and payment behaviour across your trade partners."} · Latest 200 purchase orders</p></div>
      <div className="flex gap-2"><button type="button" onClick={exportCsv} disabled={!rows.length} className="inline-flex items-center gap-1 rounded-full border border-[#d9ddd3] px-3 py-2 text-xs font-semibold disabled:opacity-50"><Download className="h-3.5 w-3.5"/>Export CSV</button><button type="button" onClick={()=>void load()} disabled={loading} className="rounded-full border border-[#d9ddd3] px-3 py-2 text-xs font-semibold disabled:opacity-50">{loading?"Refreshing…":"Refresh metrics"}</button></div>
    </div>
    {error?<p role="alert" className="mb-3 rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p>:null}
    {loading&&!enoughData?<p className="py-6 text-sm text-[#68756b]">Loading performance records…</p>:null}
    {!loading&&!error&&!enoughData?<div className="rounded-xl bg-[#f7f8f4] p-5 text-sm text-[#68756b]">No purchase-order history yet. Performance metrics will appear after real orders, receipts and invoices are recorded. No demo scores are generated.</div>:null}
    {rows.length>0?<div className="space-y-3">{rows.map(row=>{
      const delivery=pct(row.onTime,row.onTimeEligible),fill=pct(row.accepted,row.ordered),accuracy=pct(row.matched,row.reviewed),disputeRate=pct(row.disputed,row.reviewed),payment=pct(row.paidOnTime,row.dueInvoices);
      return <article key={row.id} className="rounded-xl border border-[#edf0e9] p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">{row.name}</h3><p className="text-[10px] text-[#68756b]">{row.orders.length} purchase orders · {row.reviewed} reviewed invoices</p></div><span className="rounded-full bg-[#f2f5ef] px-3 py-1 text-[10px] font-semibold text-[#55725b]">{mode==="retailer"?"Supplier partner":"Retailer partner"}</span></div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="flex items-center gap-1 text-[10px] text-[#68756b]"><Clock3 className="h-3 w-3"/>On-time completion</p><p className="mt-1 text-lg font-semibold">{metric(delivery)}</p><p className="text-[10px] text-[#68756b]">{row.onTime}/{row.onTimeEligible} completed POs with due date</p></div>
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="flex items-center gap-1 text-[10px] text-[#68756b]"><PackageCheck className="h-3 w-3"/>Accepted fill rate</p><p className="mt-1 text-lg font-semibold">{metric(fill)}</p><p className="text-[10px] text-[#68756b]">{row.accepted.toLocaleString("en-IN",{maximumFractionDigits:2})}/{row.ordered.toLocaleString("en-IN",{maximumFractionDigits:2})} units</p></div>
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="flex items-center gap-1 text-[10px] text-[#68756b]"><ReceiptText className="h-3 w-3"/>Invoice match rate</p><p className="mt-1 text-lg font-semibold">{metric(accuracy)}</p><p className="text-[10px] text-[#68756b]">{row.matched}/{row.reviewed} reviewed invoices matched</p></div>
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="flex items-center gap-1 text-[10px] text-[#68756b]"><ShieldAlert className="h-3 w-3"/>Dispute rate</p><p className="mt-1 text-lg font-semibold">{metric(disputeRate)}</p><p className="text-[10px] text-[#68756b]">{row.disputed}/{row.reviewed} reviewed invoices disputed</p></div>
          <div className="rounded-lg bg-[#f7f8f4] p-2 col-span-2 lg:col-span-1"><p className="flex items-center gap-1 text-[10px] text-[#68756b]"><Clock3 className="h-3 w-3"/>Payment on-time</p><p className="mt-1 text-lg font-semibold">{metric(payment)}</p><p className="text-[10px] text-[#68756b]">{row.paidOnTime}/{row.dueInvoices} invoices paid by due date</p></div>
        </div>
        <p className="mt-2 text-[10px] text-[#7a8278]">Metrics show sample counts; missing due dates or incomplete deliveries are excluded from the relevant denominator. No composite rating is assigned.</p>
      </article>;
    })}</div>:null}
  </section>;
}
