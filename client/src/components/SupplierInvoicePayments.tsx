import React,{useCallback,useEffect,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {Banknote,CalendarClock,CheckCircle2,History} from "lucide-react";

type Org={id:string;name:string};
type PO={id:string;po_number:string;supplier_organization_id:string;buyer_organization_id:string;supplier_name_snapshot:string;buyer_name_snapshot:string;payment_mode_snapshot?:string|null;credit_days_snapshot?:number|null;cash_discount_percent_snapshot?:number|null;cash_discount_within_days_snapshot?:number|null;trade_discount_percent_snapshot?:number|null};
type Invoice={id:string;purchase_order_id:string;invoice_number:string;invoice_date:string;invoice_total_paise:number;paid_amount_paise:number;payment_status:string;reconciliation_status:string;due_date:string|null};
type Payment={id:string;invoice_id:string;amount_paise:number;payment_method:string;payment_date:string;reference_number:string|null;note:string|null;created_at:string};
const inr=(p:number)=>"₹"+(Number(p||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
const methods=[["upi","UPI"],["neft","NEFT"],["rtgs","RTGS"],["imps","IMPS"],["cheque","Cheque"],["cash","Cash"],["other","Other"]];

export function SupplierInvoicePayments({mode,orgs}:{mode:"supplier"|"retailer";orgs:Org[]}) {
  const {user}=useOptionalSupabaseAuth();
  const [pos,setPos]=useState<PO[]>([]);
  const [invoices,setInvoices]=useState<Invoice[]>([]);
  const [payments,setPayments]=useState<Payment[]>([]);
  const [dueDates,setDueDates]=useState<Record<string,string>>({});
  const [amounts,setAmounts]=useState<Record<string,string>>({});
  const [paymentMethods,setPaymentMethods]=useState<Record<string,string>>({});
  const [paymentDates,setPaymentDates]=useState<Record<string,string>>({});
  const [references,setReferences]=useState<Record<string,string>>({});
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const load=useCallback(async()=>{
    if(!user||!orgs.length){setPos([]);setInvoices([]);setPayments([]);return;}
    const db=getSupabaseClient();
    const field=mode==="supplier"?"supplier_organization_id":"buyer_organization_id";
    const pr=await db.from("purchase_orders").select("id,po_number,supplier_organization_id,buyer_organization_id,supplier_name_snapshot,buyer_name_snapshot,payment_mode_snapshot,credit_days_snapshot,cash_discount_percent_snapshot,cash_discount_within_days_snapshot,trade_discount_percent_snapshot").in(field,orgs.map(x=>x.id));
    if(pr.error){setError(pr.error.message);return;}
    const p=(pr.data??[]) as PO[];setPos(p);
    const ids=p.map(x=>x.id);
    if(!ids.length){setInvoices([]);setPayments([]);return;}
    const ir=await db.from("purchase_supplier_invoices").select("id,purchase_order_id,invoice_number,invoice_date,invoice_total_paise,paid_amount_paise,payment_status,reconciliation_status,due_date").in("purchase_order_id",ids).order("invoice_date",{ascending:false});
    if(ir.error){setError(ir.error.message);return;}
    const inv=(ir.data??[]) as Invoice[];setInvoices(inv);
    const iids=inv.map(x=>x.id);
    if(!iids.length){setPayments([]);return;}
    const pay=await db.from("purchase_supplier_invoice_payments").select("*").in("invoice_id",iids).order("payment_date",{ascending:false}).order("created_at",{ascending:false});
    if(pay.error){setError(pay.error.message);return;}
    setPayments((pay.data??[]) as Payment[]);
  },[user,mode,orgs]);
  useEffect(()=>{void load();},[load]);

  const saveDue=async(inv:Invoice)=>{
    const due=dueDates[inv.id]||inv.due_date||"";
    if(!due){setError("Select a payment due date.");return;}
    setBusy("due:"+inv.id);setError("");setNotice("");
    const {error:e}=await getSupabaseClient().rpc("set_lokli_supplier_invoice_due_date",{p_invoice_id:inv.id,p_due_date:due});
    if(e)setError(e.message);else{setNotice("Supplier invoice due date saved.");await load();}
    setBusy(null);
  };
  const record=async(inv:Invoice)=>{
    const amount=Math.round(Number(amounts[inv.id]||0)*100);
    if(!Number.isFinite(amount)||amount<=0){setError("Enter a payment amount greater than ₹0.");return;}
    setBusy(inv.id);setError("");setNotice("");
    const {error:e}=await getSupabaseClient().rpc("record_lokli_supplier_invoice_payment",{
      p_invoice_id:inv.id,p_amount_paise:amount,p_payment_method:paymentMethods[inv.id]||"upi",
      p_payment_date:paymentDates[inv.id]||today(),p_reference_number:references[inv.id]?.trim()||null,
      p_note:notes[inv.id]?.trim()||null,p_idempotency_key:crypto.randomUUID()
    });
    if(e)setError(e.message);else{setNotice("Payment entry recorded in the supplier ledger. No bank transfer was initiated.");setAmounts(v=>({...v,[inv.id]:""}));setReferences(v=>({...v,[inv.id]:""}));setNotes(v=>({...v,[inv.id]:""}));await load();}
    setBusy(null);
  };

  if(!user||!orgs.length)return null;
  return <section className="mt-8">
    <div className="mb-4 flex items-center gap-2"><Banknote className="h-5 w-5 text-[#55725b]"/><div><h2 className="font-semibold">{mode==="supplier"?"Supplier Payment Ledger":"Supplier Payments & Outstanding"}</h2><p className="text-xs text-[#68756b]">{mode==="supplier"?"Track retailer payments against your accepted tax invoices.":"Record actual payments made to suppliers, including part-payments and UTR references."}</p></div></div>
    {error?<p role="alert" className="mb-3 rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p>:null}
    {notice?<p role="status" className="mb-3 rounded-xl bg-[#edf7ec] p-3 text-xs text-[#315e45]">{notice}</p>:null}
    {invoices.length===0?<p className="rounded-xl bg-white p-4 text-sm text-[#68756b]">No supplier invoices available for payment tracking yet.</p>:<div className="space-y-3">{invoices.map(inv=>{
      const po=pos.find(x=>x.id===inv.purchase_order_id);
      const paid=Number(inv.paid_amount_paise||0),total=Number(inv.invoice_total_paise||0),balance=Math.max(0,total-paid);
      const eligible=["matched","accepted_with_variance"].includes(inv.reconciliation_status);
      const history=payments.filter(x=>x.invoice_id===inv.id);
      return <article key={inv.id} className="rounded-2xl border border-[#dbe0d7] bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d836f]">{po?.po_number}</p><h3 className="font-semibold">Invoice {inv.invoice_number}</h3><p className="text-xs text-[#68756b]">{mode==="supplier"?"Buyer: "+(po?.buyer_name_snapshot||"Retailer"):"Supplier: "+(po?.supplier_name_snapshot||"Supplier")} · {new Date(inv.invoice_date).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})}</p></div><span className="rounded-full bg-[#f1f5ed] px-3 py-1.5 text-[10px] font-semibold">{inv.payment_status.replace(/_/g," ")}</span></div>
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[#f7f8f4] p-3 text-xs"><div>Total<strong className="block">{inr(total)}</strong></div><div>Paid<strong className="block">{inr(paid)}</strong></div><div>Outstanding<strong className="block">{inr(balance)}</strong></div></div>
        <p className="mt-2 flex items-center gap-1 text-[10px] text-[#68756b]"><CalendarClock className="h-3.5 w-3.5"/>Due date: {inv.due_date?new Date(inv.due_date+"T00:00:00").toLocaleDateString("en-IN"):"Not set"}</p>{po?.cash_discount_percent_snapshot&&po.cash_discount_percent_snapshot>0&&po.cash_discount_within_days_snapshot?(()=>{const deadline=new Date(inv.invoice_date+"T00:00:00");deadline.setDate(deadline.getDate()+po.cash_discount_within_days_snapshot!);const eligibleUntil=deadline.toLocaleDateString("en-IN");const amount=Math.round(balance*po.cash_discount_percent_snapshot!/100);return <p className="mt-2 rounded-lg bg-[#f2f8ec] p-2 text-[10px] text-[#315e45]">Early-payment incentive in agreed terms: {po.cash_discount_percent_snapshot}% if paid within {po.cash_discount_within_days_snapshot} days (by {eligibleUntil}). Indicative discount on current outstanding: {inr(amount)}. Confirm against supplier invoice/agreement; not automatically deducted.</p>;})():null}
        {mode==="retailer"&&eligible&&balance>0?<div className="mt-3 rounded-xl bg-[#f7f8f4] p-3">
          <label className="block text-[10px] font-semibold">Payment due date<input type="date" value={dueDates[inv.id]??inv.due_date??""} onChange={e=>setDueDates(v=>({...v,[inv.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal"/></label>
          <button disabled={busy==="due:"+inv.id} onClick={()=>void saveDue(inv)} className="mt-2 rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold disabled:opacity-50">{busy==="due:"+inv.id?"Saving…":"Save due date"}</button>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="text-[10px] font-semibold">Payment amount ₹<input type="number" min="0.01" max={balance/100} step="0.01" value={amounts[inv.id]??""} onChange={e=>setAmounts(v=>({...v,[inv.id]:e.target.value}))} placeholder={"Max "+(balance/100).toFixed(2)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal"/></label>
            <label className="text-[10px] font-semibold">Payment mode<select value={paymentMethods[inv.id]||"upi"} onChange={e=>setPaymentMethods(v=>({...v,[inv.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal">{methods.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
            <label className="text-[10px] font-semibold">Payment date<input type="date" value={paymentDates[inv.id]||today()} onChange={e=>setPaymentDates(v=>({...v,[inv.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal"/></label>
            <label className="text-[10px] font-semibold">UTR / UPI / cheque reference<input value={references[inv.id]||""} onChange={e=>setReferences(v=>({...v,[inv.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal"/></label>
          </div>
          <label className="mt-2 block text-[10px] font-semibold">Note (optional)<input value={notes[inv.id]||""} onChange={e=>setNotes(v=>({...v,[inv.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal"/></label>
          <button disabled={busy===inv.id} onClick={()=>void record(inv)} className="mt-3 rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{busy===inv.id?"Recording…":"Record payment"}</button>
          <p className="mt-2 text-[10px] text-[#68756b]">This records a payment already made. Lokli does not initiate UPI or bank transfers.</p>
        </div>:null}
        {history.length>0?<div className="mt-3 border-t border-[#edf0e9] pt-3"><p className="mb-2 flex items-center gap-1 text-xs font-semibold"><History className="h-4 w-4"/>Payment history</p><div className="space-y-2">{history.map(p=><div key={p.id} className="flex flex-wrap justify-between gap-2 text-xs"><span>{new Date(p.payment_date+"T00:00:00").toLocaleDateString("en-IN")} · {p.payment_method.toUpperCase()}{p.reference_number?" · "+p.reference_number:""}{p.note?" · "+p.note:""}</span><strong>{inr(Number(p.amount_paise))}</strong></div>)}</div></div>:null}
        {inv.payment_status==="paid"?<p className="mt-3 flex items-center gap-1 text-xs text-[#315e45]"><CheckCircle2 className="h-4 w-4"/>Invoice fully settled</p>:null}
        {mode==="retailer"&&!eligible?<p className="mt-3 text-[10px] text-[#9a6a25]">Invoice payment is locked until the retailer completes invoice review.</p>:null}
      </article>;
    })}</div>}
  </section>;
}
