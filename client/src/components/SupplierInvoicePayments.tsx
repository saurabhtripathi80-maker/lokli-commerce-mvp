import React,{useCallback,useEffect,useRef,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {Banknote,CalendarClock,CheckCircle2,History,Bell} from "lucide-react";
import {SupplierAdjustmentNotes} from "@/components/SupplierAdjustmentNotes";
import {SupplierStatementReconciliation} from "@/components/SupplierStatementReconciliation";

type Org={id:string;name:string};
type PO={id:string;po_number:string;supplier_organization_id:string;buyer_organization_id:string;supplier_name_snapshot:string;buyer_name_snapshot:string;payment_mode_snapshot?:string|null;credit_days_snapshot?:number|null;cash_discount_percent_snapshot?:number|null;cash_discount_within_days_snapshot?:number|null;trade_discount_percent_snapshot?:number|null};
type Invoice={id:string;purchase_order_id:string;invoice_number:string;invoice_date:string;invoice_total_paise:number;paid_amount_paise:number;payment_status:string;reconciliation_status:string;due_date:string|null};
type Payment={id:string;invoice_id:string;amount_paise:number;payment_method:string;payment_date:string;reference_number:string|null;note:string|null;created_at:string};
type PaymentReversal={id:string;payment_id:string;invoice_id:string;amount_paise:number;reason:string;reversal_reference_number:string|null;created_at:string};
type Reminder={id:string;invoice_id:string;sender_user_id:string;recipient_user_id:string;title:string;body:string;created_at:string;read_at:string|null};
type Dispute={id:string;invoice_id:string;status:string;reason:string;supplier_response:string|null;resolution_note:string|null;created_at:string;responded_at:string|null;resolved_at:string|null};
type AdjustmentNote={id:string;invoice_id:string;total_amount_paise:number;status:"issued"|"applied";note_type:"credit_note"|"debit_note";note_number:string;note_date:string;applied_at:string|null};
const inr=(p:number)=>"₹"+(Number(p||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
const addDays=(date:string,days:number)=>{const d=new Date(date+"T00:00:00");d.setDate(d.getDate()+days);return d.toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});};
const methods=[["upi","UPI"],["neft","NEFT"],["rtgs","RTGS"],["imps","IMPS"],["cheque","Cheque"],["cash","Cash"],["other","Other"]];

export function SupplierInvoicePayments({mode,orgs}:{mode:"supplier"|"retailer";orgs:Org[]}) {
  const {user}=useOptionalSupabaseAuth();
  const [pos,setPos]=useState<PO[]>([]);
  const [invoices,setInvoices]=useState<Invoice[]>([]);
  const [payments,setPayments]=useState<Payment[]>([]);
  const [paymentReversals,setPaymentReversals]=useState<PaymentReversal[]>([]);
  const [reversalAmounts,setReversalAmounts]=useState<Record<string,string>>({});
  const [reversalReasons,setReversalReasons]=useState<Record<string,string>>({});
  const [reversalReferences,setReversalReferences]=useState<Record<string,string>>({});
  const [reminders,setReminders]=useState<Reminder[]>([]);
  const [disputes,setDisputes]=useState<Dispute[]>([]);
  const [canManageFinancials,setCanManageFinancials]=useState(false);
  const [adjustmentNotes,setAdjustmentNotes]=useState<AdjustmentNote[]>([]);
  const [disputeReasons,setDisputeReasons]=useState<Record<string,string>>({});
  const [disputeResponses,setDisputeResponses]=useState<Record<string,string>>({});
  const [disputeResolutions,setDisputeResolutions]=useState<Record<string,string>>({});
  const [disputeOutcomes,setDisputeOutcomes]=useState<Record<string,"payable"|"credit_note_pending">>({});
  const [reminderNotes,setReminderNotes]=useState<Record<string,string>>({});
  const [dueDates,setDueDates]=useState<Record<string,string>>({});
  const [amounts,setAmounts]=useState<Record<string,string>>({});
  const [paymentMethods,setPaymentMethods]=useState<Record<string,string>>({});
  const [paymentDates,setPaymentDates]=useState<Record<string,string>>({});
  const [references,setReferences]=useState<Record<string,string>>({});
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const paymentIdempotencyKeys=useRef<Record<string,{key:string;amount:string;method:string;date:string;reference:string;note:string}>>({});
  const [statementFrom,setStatementFrom]=useState("");
  const [statementTo,setStatementTo]=useState("");

  const load=useCallback(async()=>{
    if(!user||!orgs.length){setPos([]);setInvoices([]);setPayments([]);setPaymentReversals([]);setReminders([]);setDisputes([]);setAdjustmentNotes([]);setCanManageFinancials(false);return;}
    const db=getSupabaseClient();
    const membership=await db.from("organization_memberships").select("role").in("organization_id",orgs.map(x=>x.id)).eq("user_id",user.id).eq("status","active");
    setCanManageFinancials(!membership.error&&(membership.data??[]).some(m=>["owner","admin"].includes(String(m.role??""))));
    const field=mode==="supplier"?"supplier_organization_id":"buyer_organization_id";
    const pr=await db.from("purchase_orders").select("id,po_number,supplier_organization_id,buyer_organization_id,supplier_name_snapshot,buyer_name_snapshot,payment_mode_snapshot,credit_days_snapshot,cash_discount_percent_snapshot,cash_discount_within_days_snapshot,trade_discount_percent_snapshot").in(field,orgs.map(x=>x.id));
    if(pr.error){setError(pr.error.message);return;}
    const p=(pr.data??[]) as PO[];setPos(p);
    const ids=p.map(x=>x.id);
    if(!ids.length){setInvoices([]);setPayments([]);setPaymentReversals([]);setReminders([]);setDisputes([]);setAdjustmentNotes([]);return;}
    const ir=await db.from("purchase_supplier_invoices").select("id,purchase_order_id,invoice_number,invoice_date,invoice_total_paise,paid_amount_paise,payment_status,reconciliation_status,due_date").in("purchase_order_id",ids).order("invoice_date",{ascending:false});
    if(ir.error){setError(ir.error.message);return;}
    const inv=(ir.data??[]) as Invoice[];setInvoices(inv);
    const iids=inv.map(x=>x.id);
    if(!iids.length){setPayments([]);setPaymentReversals([]);setReminders([]);setDisputes([]);setAdjustmentNotes([]);return;}
    const pay=await db.from("purchase_supplier_invoice_payments").select("*").in("invoice_id",iids).order("payment_date",{ascending:false}).order("created_at",{ascending:false});
    if(pay.error){setError(pay.error.message);return;}
    setPayments((pay.data??[]) as Payment[]);
    const reversalResult=await db.from("purchase_supplier_invoice_payment_reversals").select("id,payment_id,invoice_id,amount_paise,reason,reversal_reference_number,created_at").in("invoice_id",iids).order("created_at",{ascending:false});
    if(reversalResult.error){setError(reversalResult.error.message);return;}
    setPaymentReversals((reversalResult.data??[]) as PaymentReversal[]);
    const [rr,ds,ns]=await Promise.all([
      db.from("supplier_invoice_reminders").select("id,invoice_id,sender_user_id,recipient_user_id,title,body,created_at,read_at").in("invoice_id",iids).order("created_at",{ascending:false}),
      db.from("supplier_invoice_disputes").select("id,invoice_id,status,reason,supplier_response,resolution_note,created_at,responded_at,resolved_at").in("invoice_id",iids).order("created_at",{ascending:false}),
      db.from("supplier_invoice_adjustment_notes").select("id,invoice_id,total_amount_paise,status,note_type,note_number,note_date,applied_at").in("invoice_id",iids).in("status",["issued","applied"])
    ]);
    if(rr.error)setError(rr.error.message);else setReminders((rr.data??[]) as Reminder[]);
    if(ds.error)setError(ds.error.message);else setDisputes((ds.data??[]) as Dispute[]);
    if(ns.error)setError(ns.error.message);else setAdjustmentNotes((ns.data??[]) as AdjustmentNote[]);
  },[user,mode,orgs]);
  useEffect(()=>{void load();},[load]);

  const ageBuckets=[{key:"not_due",label:"Not due",amount:0,count:0},{key:"1_7",label:"1–7 days",amount:0,count:0},{key:"8_15",label:"8–15 days",amount:0,count:0},{key:"16_30",label:"16–30 days",amount:0,count:0},{key:"31_60",label:"31–60 days",amount:0,count:0},{key:"over_60",label:"60+ days",amount:0,count:0},{key:"no_due",label:"Due date missing",amount:0,count:0}];
  const partnerBalances=new Map<string,{name:string;amount:number;invoices:number;overdue:number}>();
  for(const inv of invoices){
    const appliedAdjustments=adjustmentNotes.filter(n=>n.invoice_id===inv.id&&n.status==="applied").reduce((sum,n)=>sum+Number(n.total_amount_paise||0),0);
    const balance=Math.max(0,Number(inv.invoice_total_paise||0)-Number(inv.paid_amount_paise||0)-appliedAdjustments);
    if(balance<=0||!["matched","accepted_with_variance"].includes(inv.reconciliation_status))continue;
    const due=inv.due_date;
    let bucket=ageBuckets[6];
    if(due){
      const [y,m,d]=due.split("-").map(Number);
      const [ty,tm,td]=today().split("-").map(Number);
      const days=Math.floor((Date.UTC(ty,tm-1,td)-Date.UTC(y,m-1,d))/86400000);
      bucket=days<=0?ageBuckets[0]:days<=7?ageBuckets[1]:days<=15?ageBuckets[2]:days<=30?ageBuckets[3]:days<=60?ageBuckets[4]:ageBuckets[5];
    }
    bucket.amount+=balance;bucket.count+=1;
    const po=pos.find(x=>x.id===inv.purchase_order_id);
    const partner=mode==="supplier"?(po?.buyer_name_snapshot||"Retailer"):(po?.supplier_name_snapshot||"Supplier");
    const current=partnerBalances.get(partner)||{name:partner,amount:0,invoices:0,overdue:0};
    current.amount+=balance;current.invoices+=1;if(bucket.key!=="not_due"&&bucket.key!=="no_due")current.overdue+=balance;
    partnerBalances.set(partner,current);
  }
  const totalOutstanding=ageBuckets.reduce((sum,b)=>sum+b.amount,0);
  const totalOverdue=ageBuckets.slice(1,6).reduce((sum,b)=>sum+b.amount,0);
  const partnerRows=Array.from(partnerBalances.values()).sort((a,b)=>b.amount-a.amount);
  const disputeAge=(createdAt:string,endAt?:string|null)=>{const start=Date.parse(createdAt),end=endAt?Date.parse(endAt):Date.now();return Number.isFinite(start)&&Number.isFinite(end)?Math.max(0,Math.floor((end-start)/86400000)):0;};
  const activeDisputes=disputes.filter(d=>["open","supplier_responded","credit_note_pending"].includes(d.status));
  const disputeAgeBuckets=[{key:"0_2",label:"0–2 days",count:0},{key:"3_7",label:"3–7 days",count:0},{key:"8_15",label:"8–15 days",count:0},{key:"16_plus",label:"16+ days",count:0}];
  for(const d of activeDisputes){const days=disputeAge(d.created_at);const bucket=days<=2?disputeAgeBuckets[0]:days<=7?disputeAgeBuckets[1]:days<=15?disputeAgeBuckets[2]:disputeAgeBuckets[3];bucket.count+=1;}
  const resolvedDisputes=disputes.filter(d=>["resolved_payable","resolved_credit_note"].includes(d.status)&&d.resolved_at);
  const averageResolutionDays=resolvedDisputes.length?resolvedDisputes.reduce((sum,d)=>sum+disputeAge(d.created_at,d.resolved_at),0)/resolvedDisputes.length:null;
  const disputeMetrics={active:activeDisputes.length,awaitingSupplier:activeDisputes.filter(d=>d.status==="open").length,awaitingRetailer:activeDisputes.filter(d=>d.status==="supplier_responded").length,creditNotePending:activeDisputes.filter(d=>d.status==="credit_note_pending").length,averageResolutionDays};
  const reconciliation=invoices.reduce((acc,inv)=>{
    const invoiceTotal=Number(inv.invoice_total_paise||0);
    const paidSnapshot=Number(inv.paid_amount_paise||0);
    const grossPayments=payments.filter(p=>p.invoice_id===inv.id).reduce((sum,p)=>sum+Number(p.amount_paise||0),0);
    const reversedPayments=paymentReversals.filter(r=>r.invoice_id===inv.id).reduce((sum,r)=>sum+Number(r.amount_paise||0),0);
    const recordedPayments=grossPayments-reversedPayments;
    const applied=adjustmentNotes.filter(n=>n.invoice_id===inv.id&&n.status==="applied").reduce((sum,n)=>sum+Number(n.total_amount_paise||0),0);
    const pending=adjustmentNotes.filter(n=>n.invoice_id===inv.id&&n.status==="issued").reduce((sum,n)=>sum+Number(n.total_amount_paise||0),0);
    acc.invoiceTotal+=invoiceTotal;acc.paidSnapshot+=paidSnapshot;acc.recordedPayments+=recordedPayments;
    acc.appliedAdjustments+=applied;acc.pendingAdjustments+=pending;
    acc.snapshotVariance+=paidSnapshot-recordedPayments;
    acc.closingOutstanding+=Math.max(0,invoiceTotal-paidSnapshot-applied);
    if(disputes.some(d=>d.invoice_id===inv.id&&["open","supplier_responded","credit_note_pending"].includes(d.status)))acc.disputedInvoices+=1;
    return acc;
  },{invoiceTotal:0,paidSnapshot:0,recordedPayments:0,appliedAdjustments:0,pendingAdjustments:0,snapshotVariance:0,closingOutstanding:0,disputedInvoices:0});


  const downloadStatement=()=>{
    const safe=(value:unknown)=>{const raw=String(value??"");const protectedValue=/^[=+@-]/.test(raw)?"'"+raw:raw;return '"'+protectedValue.replace(/"/g,'""')+'"';};
    const headers=["Counterparty","PO Number","Invoice Number","Invoice Date","Due Date","Reconciliation Status","Payment Status","Invoice Total INR","Paid Total INR","Accepted Adjustments INR","Pending Adjustments Reserved INR","Outstanding INR","Available for Payment INR","Latest Dispute Status","Latest Dispute Age Days","Latest Dispute Resolution Days","Payment History"];
    const rows:unknown[][]=[];
    for(const inv of invoices){
      const po=pos.find(x=>x.id===inv.purchase_order_id);
      const counterparty=mode==="supplier"?(po?.buyer_name_snapshot||"Retailer"):(po?.supplier_name_snapshot||"Supplier");
      const history=payments.filter(p=>p.invoice_id===inv.id);
      const adjustments=adjustmentNotes.filter(n=>n.invoice_id===inv.id&&n.status==="applied").reduce((sum,n)=>sum+Number(n.total_amount_paise||0),0);const pendingAdjustments=adjustmentNotes.filter(n=>n.invoice_id===inv.id&&n.status==="issued").reduce((sum,n)=>sum+Number(n.total_amount_paise||0),0);
      const paymentText=[
        ...history.map(p=>[p.payment_date,p.payment_method.toUpperCase(),(Number(p.amount_paise)/100).toFixed(2),p.reference_number||"",p.note||""].join(" / ")),
        ...paymentReversals.filter(r=>r.invoice_id===inv.id).map(r=>["REVERSAL",new Date(r.created_at).toLocaleDateString("en-IN"),(Number(r.amount_paise)/100).toFixed(2),r.reason,r.reversal_reference_number||""].join(" / "))
      ].join(" | ");
      const invoiceDisputes=disputes.filter(d=>d.invoice_id===inv.id).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
      const latestDispute=invoiceDisputes[0];
      const paymentLocked=invoiceDisputes.some(d=>["open","supplier_responded","credit_note_pending"].includes(d.status));
      const disputeAgeDays=latestDispute?disputeAge(latestDispute.created_at):"";
      const resolutionDays=latestDispute?.resolved_at?disputeAge(latestDispute.created_at,latestDispute.resolved_at):"";
      rows.push([counterparty,po?.po_number||"",inv.invoice_number,inv.invoice_date,inv.due_date||"",inv.reconciliation_status,inv.payment_status,(Number(inv.invoice_total_paise)/100).toFixed(2),(Number(inv.paid_amount_paise)/100).toFixed(2),(adjustments/100).toFixed(2),(pendingAdjustments/100).toFixed(2),(Math.max(0,Number(inv.invoice_total_paise)-Number(inv.paid_amount_paise)-adjustments)/100).toFixed(2),((paymentLocked?0:Math.max(0,Number(inv.invoice_total_paise)-Number(inv.paid_amount_paise)-adjustments-pendingAdjustments))/100).toFixed(2),latestDispute?.status||"",disputeAgeDays,resolutionDays,paymentText]);
    }
    const csv=[headers,...rows].map(row=>row.map(safe).join(",")).join("\r\n");
    const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);const link=document.createElement("a");
    link.href=url;link.download="lokli-supplier-account-statement-"+today()+".csv";link.click();URL.revokeObjectURL(url);
  };

  const downloadDetailedLedger=()=>{
    const safe=(value:unknown)=>{
      const raw=String(value??"");
      const protectedValue=/^[=+@-]/.test(raw)?"'"+raw:raw;
      return '"'+protectedValue.replace(/"/g,'""')+'"';
    };
    if(statementFrom&&statementTo&&statementTo<statementFrom){setError("Statement end date cannot be before start date.");return;}
    type Event={date:string;kind:string;reference:string;po:string;invoice:string;description:string;impact:number;recordId:string;partner:string};
    const events:Event[]=[];
    for(const inv of invoices){
      const po=pos.find(x=>x.id===inv.purchase_order_id);
      const partner=mode==="supplier"?(po?.buyer_name_snapshot||"Retailer"):(po?.supplier_name_snapshot||"Supplier");
      const poNumber=po?.po_number||"";
      events.push({date:inv.invoice_date,kind:"INVOICE",reference:inv.invoice_number,po:poNumber,invoice:inv.invoice_number,description:"Supplier invoice posted",impact:Number(inv.invoice_total_paise||0),recordId:inv.id,partner});
      for(const p of payments.filter(x=>x.invoice_id===inv.id)){
        events.push({date:p.payment_date,kind:"PAYMENT",reference:p.reference_number||p.id,po:poNumber,invoice:inv.invoice_number,description:[p.payment_method.toUpperCase(),p.note||""].filter(Boolean).join(" · "),impact:-Number(p.amount_paise||0),recordId:p.id,partner});
      }
      for(const r of paymentReversals.filter(x=>x.invoice_id===inv.id)){
        events.push({date:r.created_at.slice(0,10),kind:"PAYMENT REVERSAL",reference:r.reversal_reference_number||r.id,po:poNumber,invoice:inv.invoice_number,description:r.reason,impact:Number(r.amount_paise||0),recordId:r.id,partner});
      }
      for(const n of adjustmentNotes.filter(x=>x.invoice_id===inv.id&&x.status==="applied")){
        events.push({date:(n.applied_at||n.note_date||inv.invoice_date).slice(0,10),kind:n.note_type==="credit_note"?"CREDIT NOTE APPLIED":"DEBIT NOTE APPLIED",reference:n.note_number,po:poNumber,invoice:inv.invoice_number,description:"Accepted adjustment note",impact:-Number(n.total_amount_paise||0),recordId:n.id,partner});
      }
    }
    events.sort((a,b)=>a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind)||a.recordId.localeCompare(b.recordId));
    const opening=new Map<string,number>();
    const running=new Map<string,number>();
    for(const event of events){
      const balance=running.get(event.partner)||0;
      if(statementFrom&&event.date<statementFrom)opening.set(event.partner,balance+event.impact);
      running.set(event.partner,balance+event.impact);
    }
    const balances=new Map(opening);
    const filtered=events.filter(e=>(!statementFrom||e.date>=statementFrom)&&(!statementTo||e.date<=statementTo));
    const headers=["Date","Counterparty","Entry Type","Reference","PO Number","Invoice Number","Description","Outstanding Impact INR (+ increases / - reduces)","Running Outstanding INR","Source Record ID"];
    const rows=filtered.map(e=>{
      const balance=(balances.get(e.partner)||0)+e.impact;
      balances.set(e.partner,balance);
      return [e.date,e.partner,e.kind,e.reference,e.po,e.invoice,e.description,(e.impact/100).toFixed(2),(balance/100).toFixed(2),e.recordId];
    });
    const openingRows=Array.from(opening.entries()).filter(([partner])=>filtered.some(e=>e.partner===partner)).map(([partner,amount])=>["","","OPENING BALANCE","","","","Balance brought forward","",(amount/100).toFixed(2),partner]);
    const csv=[headers,...openingRows,...rows].map(row=>row.map(safe).join(",")).join("\r\n");
    const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);const link=document.createElement("a");
    link.href=url;link.download="lokli-detailed-ledger-"+(statementFrom||"all")+"-to-"+(statementTo||"latest")+".csv";link.click();URL.revokeObjectURL(url);
  };

  const sendReminder=async(inv:Invoice)=>{
    setBusy("reminder:"+inv.id);setError("");setNotice("");
    const {error:e}=await getSupabaseClient().rpc("send_lokli_supplier_invoice_reminder",{p_invoice_id:inv.id,p_note:reminderNotes[inv.id]?.trim()||null});
    if(e)setError(e.message);else{setNotice("In-app payment reminder sent to active retailer owners/managers. No WhatsApp or SMS was sent.");setReminderNotes(v=>({...v,[inv.id]:""}));await load();}
    setBusy(null);
  };
  const markReminderRead=async(reminder:Reminder)=>{
    if(reminder.read_at)return;
    const {error:e}=await getSupabaseClient().from("supplier_invoice_reminders").update({read_at:new Date().toISOString()}).eq("id",reminder.id);
    if(e)setError(e.message);else setReminders(v=>v.map(x=>x.id===reminder.id?{...x,read_at:new Date().toISOString()}:x));
  };

  const saveDue=async(inv:Invoice)=>{
    const due=dueDates[inv.id]||inv.due_date||"";
    if(!due){setError("Select a payment due date.");return;}
    setBusy("due:"+inv.id);setError("");setNotice("");
    const {error:e}=await getSupabaseClient().rpc("set_lokli_supplier_invoice_due_date",{p_invoice_id:inv.id,p_due_date:due});
    if(e)setError(e.message);else{setNotice("Supplier invoice due date saved.");await load();}
    setBusy(null);
  };
  const openDispute=async(inv:Invoice)=>{
    const reason=disputeReasons[inv.id]?.trim()||"";
    if(reason.length<5){setError("Explain the invoice issue in at least 5 characters.");return;}
    setBusy("dispute:"+inv.id);setError("");setNotice("");
    const {error:e}=await getSupabaseClient().rpc("open_lokli_supplier_invoice_dispute",{p_invoice_id:inv.id,p_reason:reason});
    if(e)setError(e.message);else{setNotice("Invoice dispute opened. Supplier can now respond; payment is locked until resolution.");setDisputeReasons(v=>({...v,[inv.id]:""}));await load();}
    setBusy(null);
  };
  const respondDispute=async(d:Dispute)=>{
    const response=disputeResponses[d.id]?.trim()||"";
    if(response.length<5){setError("Enter a supplier response of at least 5 characters.");return;}
    setBusy("respond:"+d.id);setError("");setNotice("");
    const {error:e}=await getSupabaseClient().rpc("respond_lokli_supplier_invoice_dispute",{p_dispute_id:d.id,p_response:response});
    if(e)setError(e.message);else{setNotice("Supplier response submitted to the retailer.");setDisputeResponses(v=>({...v,[d.id]:""}));await load();}
    setBusy(null);
  };
  const resolveDispute=async(d:Dispute)=>{
    const note=disputeResolutions[d.id]?.trim()||"";
    if(note.length<5){setError("Add a resolution note of at least 5 characters.");return;}
    const outcome=disputeOutcomes[d.id]||"payable";
    setBusy("resolve:"+d.id);setError("");setNotice("");
    const {error:e}=await getSupabaseClient().rpc("resolve_lokli_supplier_invoice_dispute",{p_dispute_id:d.id,p_outcome:outcome,p_note:note});
    if(e)setError(e.message);else{setNotice(outcome==="payable"?"Dispute resolved. Invoice is now eligible for payment.":"Credit note is pending. Payment remains locked.");setDisputeResolutions(v=>({...v,[d.id]:""}));await load();}
    setBusy(null);
  };

  const reversePayment=async(payment:Payment)=>{
    const amount=Math.round(Number(reversalAmounts[payment.id]||0)*100);
    const reason=reversalReasons[payment.id]?.trim()||"";
    if(!Number.isFinite(amount)||amount<=0){setError("Enter a reversal amount greater than ₹0.");return;}
    if(reason.length<5){setError("Enter a reversal reason in at least 5 characters.");return;}
    setBusy("reverse:"+payment.id);setError("");setNotice("");
    const {error:e}=await getSupabaseClient().rpc("record_lokli_supplier_invoice_payment_reversal",{
      p_payment_id:payment.id,p_amount_paise:amount,p_reason:reason,
      p_reversal_reference_number:reversalReferences[payment.id]?.trim()||null,
      p_idempotency_key:crypto.randomUUID()
    });
    if(e)setError(e.message);else{
      setNotice("Payment reversal recorded in the append-only audit ledger. No bank refund was initiated.");
      setReversalAmounts(v=>({...v,[payment.id]:""}));setReversalReasons(v=>({...v,[payment.id]:""}));setReversalReferences(v=>({...v,[payment.id]:""}));
      await load();
    }
    setBusy(null);
  };

  const record=async(inv:Invoice)=>{
    const storageKey="lokli:supplier-payment-idempotency:"+user?.id+":"+inv.id;
    let intent=paymentIdempotencyKeys.current[inv.id];
    if(!intent){
      try{
        const saved=sessionStorage.getItem(storageKey);
        if(saved)intent=JSON.parse(saved) as {key:string;amount:string;method:string;date:string;reference:string;note:string};
      }catch{sessionStorage.removeItem(storageKey);}
    }
    if(!intent){
      intent={
        key:crypto.randomUUID(),
        amount:amounts[inv.id]||"",
        method:paymentMethods[inv.id]||"upi",
        date:paymentDates[inv.id]||today(),
        reference:references[inv.id]?.trim()||"",
        note:notes[inv.id]?.trim()||""
      };
      const amount=Math.round(Number(intent.amount||0)*100);
      if(!Number.isFinite(amount)||amount<=0){setError("Enter a payment amount greater than ₹0.");return;}
      paymentIdempotencyKeys.current[inv.id]=intent;
      sessionStorage.setItem(storageKey,JSON.stringify(intent));
    }else{
      setAmounts(v=>({...v,[inv.id]:intent!.amount}));
      setPaymentMethods(v=>({...v,[inv.id]:intent!.method}));
      setPaymentDates(v=>({...v,[inv.id]:intent!.date}));
      setReferences(v=>({...v,[inv.id]:intent!.reference}));
      setNotes(v=>({...v,[inv.id]:intent!.note}));
    }
    const amount=Math.round(Number(intent.amount||0)*100);
    if(!Number.isFinite(amount)||amount<=0){setError("The saved payment attempt has an invalid amount. Review the attempt before retrying.");return;}
    setBusy(inv.id);setError("");setNotice("");
    const {data,error:e}=await getSupabaseClient().rpc("record_lokli_supplier_invoice_payment",{
      p_invoice_id:inv.id,p_amount_paise:amount,p_payment_method:intent.method,
      p_payment_date:intent.date,p_reference_number:intent.reference||null,
      p_note:intent.note||null,p_idempotency_key:intent.key
    });
    if(e)setError(e.message);else{
      delete paymentIdempotencyKeys.current[inv.id];
      sessionStorage.removeItem(storageKey);
      const replayed=(data as {duplicate_request?:boolean}|null)?.duplicate_request===true;
      setNotice(replayed?"This payment was already recorded earlier. The existing ledger entry was recovered; no second entry was created.":"Payment entry recorded in the supplier ledger. No bank transfer was initiated.");
      setAmounts(v=>({...v,[inv.id]:""}));setReferences(v=>({...v,[inv.id]:""}));setNotes(v=>({...v,[inv.id]:""}));await load();
    }
    setBusy(null);
  };

  if(!user||!orgs.length)return null;
  return <section className="mt-8">
    <div className="mb-4 flex items-center gap-2"><Banknote className="h-5 w-5 text-[#55725b]"/><div><h2 className="font-semibold">{mode==="supplier"?"Supplier Payment Ledger":"Supplier Payments & Outstanding"}</h2><p className="text-xs text-[#68756b]">{mode==="supplier"?"Track retailer payments against your accepted tax invoices.":"Record actual payments made to suppliers, including part-payments and UTR references."}</p></div></div>
    {error?<p role="alert" className="mb-3 rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p>:null}
    {notice?<p role="status" className="mb-3 rounded-xl bg-[#edf7ec] p-3 text-xs text-[#315e45]">{notice}</p>:null}
    <SupplierStatementReconciliation mode={mode} orgs={orgs} pos={pos} />
    {invoices.length>0?<div className="mb-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-[#68756b]">Account statement · invoices in current organisation access</p><div className="flex flex-wrap gap-2"><button type="button" onClick={downloadStatement} className="rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold">Invoice summary CSV</button><button type="button" onClick={downloadDetailedLedger} className="rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold">Detailed ledger CSV</button></div></div>
      <div className="mt-2 flex flex-wrap items-end gap-2"><label className="text-[10px] font-semibold">From date<input type="date" value={statementFrom} onChange={e=>setStatementFrom(e.target.value)} className="mt-1 block rounded-lg border border-[#d9ddd3] bg-white p-2 text-xs"/></label><label className="text-[10px] font-semibold">To date<input type="date" value={statementTo} onChange={e=>setStatementTo(e.target.value)} className="mt-1 block rounded-lg border border-[#d9ddd3] bg-white p-2 text-xs"/></label><span className="pb-2 text-[10px] text-[#68756b]">Detailed ledger includes opening balance and running balance per counterparty.</span></div>
      
      <div className="rounded-2xl border border-[#dbe0d7] bg-white p-3">
        <h3 className="mb-3 text-xs font-semibold">Account reconciliation · Current accessible invoices</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">Invoice value</p><strong className="text-sm">{inr(reconciliation.invoiceTotal)}</strong></div>
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">Payments ledger</p><strong className="text-sm">{inr(reconciliation.recordedPayments)}</strong></div>
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">Applied adjustments</p><strong className="text-sm">{inr(reconciliation.appliedAdjustments)}</strong></div>
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">Closing outstanding</p><strong className="text-sm">{inr(reconciliation.closingOutstanding)}</strong></div>
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">Pending adjustment reserve</p><strong className="text-sm">{inr(reconciliation.pendingAdjustments)}</strong></div>
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">Paid snapshot</p><strong className="text-sm">{inr(reconciliation.paidSnapshot)}</strong></div>
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">Payment variance</p><strong className={reconciliation.snapshotVariance===0?"text-sm text-[#315e45]":"text-sm text-[#a34f37]"}>{inr(reconciliation.snapshotVariance)}</strong></div>
          <div className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">Invoices in dispute</p><strong className="text-sm">{reconciliation.disputedInvoices}</strong></div>
        </div>
        <p className="mt-2 text-[10px] text-[#68756b]">Payment variance compares invoice paid_amount with the sum of payment ledger entries. Non-zero variance needs review. Opening balance is not shown because legacy brought-forward balances are not stored in this invoice ledger.</p>
      </div>
<div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="rounded-xl border border-[#dbe0d7] bg-white p-3"><p className="text-[10px] text-[#68756b]">Total outstanding</p><p className="mt-1 text-lg font-bold">{inr(totalOutstanding)}</p></div><div className="rounded-xl border border-[#dbe0d7] bg-white p-3"><p className="text-[10px] text-[#68756b]">Overdue</p><p className="mt-1 text-lg font-bold text-[#a34f37]">{inr(totalOverdue)}</p></div><div className="rounded-xl border border-[#dbe0d7] bg-white p-3"><p className="text-[10px] text-[#68756b]">Open invoices</p><p className="mt-1 text-lg font-bold">{ageBuckets.reduce((n,b)=>n+b.count,0)}</p></div><div className="rounded-xl border border-[#dbe0d7] bg-white p-3"><p className="text-[10px] text-[#68756b]">{mode==="supplier"?"Retailers with balance":"Suppliers with balance"}</p><p className="mt-1 text-lg font-bold">{partnerRows.length}</p></div></div>
      <div className="rounded-2xl border border-[#dbe0d7] bg-white p-3"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-semibold">Dispute ageing & resolution</h3><span className="text-[10px] text-[#68756b]">{resolvedDisputes.length} resolved record{resolvedDisputes.length===1?"":"s"}</span></div><div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="rounded-lg bg-[#fff7eb] p-2"><p className="text-[10px] text-[#8a6335]">Active disputes</p><strong className="text-sm">{disputeMetrics.active}</strong></div><div className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">Awaiting supplier</p><strong className="text-sm">{disputeMetrics.awaitingSupplier}</strong></div><div className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">Awaiting retailer</p><strong className="text-sm">{disputeMetrics.awaitingRetailer}</strong></div><div className="rounded-lg bg-[#fff7eb] p-2"><p className="text-[10px] text-[#8a6335]">Credit note pending</p><strong className="text-sm">{disputeMetrics.creditNotePending}</strong></div></div><div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{disputeAgeBuckets.map(b=><div key={b.key} className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">{b.label}</p><strong className="text-sm">{b.count}</strong><p className="text-[10px] text-[#68756b]">active disputes</p></div>)}</div><p className="mb-3 text-[10px] text-[#68756b]">Average resolution time: {disputeMetrics.averageResolutionDays===null?"Not available yet":disputeMetrics.averageResolutionDays.toFixed(1)+" days"} · Resolved disputes only; active disputes are aged from creation date.</p><h3 className="text-xs font-semibold">Credit ageing · Outstanding by due date</h3><div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">{ageBuckets.map(b=><div key={b.key} className="rounded-lg bg-[#f7f8f4] p-2"><p className="text-[10px] text-[#68756b]">{b.label}</p><p className="mt-1 text-sm font-bold">{inr(b.amount)}</p><p className="text-[10px] text-[#68756b]">{b.count} invoice{b.count===1?"":"s"}</p></div>)}</div></div>
      {partnerRows.length>0?<div className="rounded-2xl border border-[#dbe0d7] bg-white p-3"><h3 className="mb-2 text-xs font-semibold">{mode==="supplier"?"Retailer-wise receivables":"Supplier-wise payables"}</h3><div className="space-y-2">{partnerRows.map(p=><div key={p.name} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf0e9] pt-2 text-xs"><div><p className="font-semibold">{p.name}</p><p className="text-[10px] text-[#68756b]">{p.invoices} open invoice{p.invoices===1?"":"s"} · Overdue {inr(p.overdue)}</p></div><strong>{inr(p.amount)}</strong></div>)}</div></div>:null}
    </div>:null}
    {invoices.length===0?<p className="rounded-xl bg-white p-4 text-sm text-[#68756b]">No supplier invoices available for payment tracking yet.</p>:<div className="space-y-3">{invoices.map(inv=>{
      const po=pos.find(x=>x.id===inv.purchase_order_id);
      const paid=Number(inv.paid_amount_paise||0),total=Number(inv.invoice_total_paise||0),appliedAdjustments=adjustmentNotes.filter(n=>n.invoice_id===inv.id&&n.status==="applied").reduce((sum,n)=>sum+Number(n.total_amount_paise||0),0),pendingAdjustments=adjustmentNotes.filter(n=>n.invoice_id===inv.id&&n.status==="issued").reduce((sum,n)=>sum+Number(n.total_amount_paise||0),0),balance=Math.max(0,total-paid-appliedAdjustments),reservedAvailableForPayment=Math.max(0,balance-pendingAdjustments);
      const eligible=["matched","accepted_with_variance"].includes(inv.reconciliation_status);
      const history=payments.filter(x=>x.invoice_id===inv.id);
      const grossPaymentLedgerTotal=history.reduce((sum,p)=>sum+Number(p.amount_paise||0),0);
      const reversalLedgerTotal=paymentReversals.filter(r=>r.invoice_id===inv.id).reduce((sum,r)=>sum+Number(r.amount_paise||0),0);
      const paymentLedgerTotal=grossPaymentLedgerTotal-reversalLedgerTotal;
      const paymentVariance=paid-paymentLedgerTotal;
      const invoiceDisputes=disputes.filter(x=>x.invoice_id===inv.id);
      const activeDispute=invoiceDisputes.find(x=>["open","supplier_responded","credit_note_pending"].includes(x.status));
      const availableForPayment=activeDispute?0:reservedAvailableForPayment;
      return <article key={inv.id} className="rounded-2xl border border-[#dbe0d7] bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d836f]">{po?.po_number}</p><h3 className="font-semibold">Invoice {inv.invoice_number}</h3><p className="text-xs text-[#68756b]">{mode==="supplier"?"Buyer: "+(po?.buyer_name_snapshot||"Retailer"):"Supplier: "+(po?.supplier_name_snapshot||"Supplier")} · {new Date(inv.invoice_date).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})}</p></div><span className="rounded-full bg-[#f1f5ed] px-3 py-1.5 text-[10px] font-semibold">{inv.payment_status.replace(/_/g," ")}</span></div>
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#f7f8f4] p-3 text-xs sm:grid-cols-4"><div>Total<strong className="block">{inr(total)}</strong></div><div>Paid<strong className="block">{inr(paid)}</strong></div><div>Outstanding<strong className="block">{inr(balance)}</strong></div><div>Available to pay<strong className="block">{inr(availableForPayment)}</strong></div></div>{paymentVariance!==0?<p role="status" className="mt-2 rounded-lg border border-[#e7c8a8] bg-[#fff8ef] p-2 text-[10px] text-[#8a4b2c]">Reconciliation alert: payment snapshot differs from payment ledger by {inr(paymentVariance)}. Snapshot {inr(paid)} · Ledger {inr(paymentLedgerTotal)}. Review the payment history before making manual corrections.</p>:null}{pendingAdjustments>0?<p className="mt-2 text-[10px] text-[#8a6335]">Reserved for {inr(pendingAdjustments)} in adjustment notes awaiting counterparty response. This amount is not available for payment until the note is accepted or rejected.</p>:null}
        <p className="mt-2 flex items-center gap-1 text-[10px] text-[#68756b]"><CalendarClock className="h-3.5 w-3.5"/>Due date: {inv.due_date?new Date(inv.due_date+"T00:00:00").toLocaleDateString("en-IN"):"Not set"}</p>{po?.cash_discount_percent_snapshot&&po.cash_discount_percent_snapshot>0&&po.cash_discount_within_days_snapshot?(()=>{const deadline=new Date(inv.invoice_date+"T00:00:00");deadline.setDate(deadline.getDate()+po.cash_discount_within_days_snapshot!);const eligibleUntil=deadline.toLocaleDateString("en-IN");const amount=Math.round(balance*po.cash_discount_percent_snapshot!/100);return <p className="mt-2 rounded-lg bg-[#f2f8ec] p-2 text-[10px] text-[#315e45]">Early-payment incentive in agreed terms: {po.cash_discount_percent_snapshot}% if paid within {po.cash_discount_within_days_snapshot} days (by {eligibleUntil}). Indicative discount on current outstanding: {inr(amount)}. Confirm against supplier invoice/agreement; not automatically deducted.</p>;})():null}
        <SupplierAdjustmentNotes mode={mode} invoice={inv} orgs={orgs} onUpdated={()=>void load()}/>
        <div className="mt-3 rounded-xl border border-[#e5e8df] bg-[#fbfcf8] p-3">
          <p className="text-xs font-semibold">Invoice dispute & resolution</p>
          {invoiceDisputes.map(d=><div key={d.id} className="mt-2 rounded-lg bg-white p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2"><strong>Dispute · {d.status.replace(/_/g," ")}</strong><span className="text-[10px] text-[#68756b]">{new Date(d.created_at).toLocaleDateString("en-IN")} · {d.resolved_at?"Resolved in "+disputeAge(d.created_at,d.resolved_at)+" days":disputeAge(d.created_at)+" days open"}</span></div>
            <p className="mt-2"><strong>Retailer issue:</strong> {d.reason}</p>
            {d.supplier_response?<p className="mt-2"><strong>Supplier response:</strong> {d.supplier_response}</p>:null}
            {d.resolution_note?<p className="mt-2"><strong>Resolution:</strong> {d.resolution_note}</p>:null}
            {mode==="supplier"&&canManageFinancials&&d.status==="open"?<div className="mt-2"><textarea value={disputeResponses[d.id]||""} onChange={e=>setDisputeResponses(v=>({...v,[d.id]:e.target.value}))} rows={2} maxLength={2000} placeholder="Explain your response or correction" className="w-full rounded-lg border border-[#d9ddd3] p-2"/><button type="button" disabled={busy==="respond:"+d.id} onClick={()=>void respondDispute(d)} className="mt-2 rounded-full border px-4 py-2 font-semibold disabled:opacity-50">{busy==="respond:"+d.id?"Submitting…":"Submit supplier response"}</button></div>:null}
            {mode==="retailer"&&canManageFinancials&&["open","supplier_responded"].includes(d.status)?<div className="mt-2 space-y-2">
              <label className="block text-[10px] font-semibold">Resolution outcome<select value={disputeOutcomes[d.id]||"payable"} onChange={e=>setDisputeOutcomes(v=>({...v,[d.id]:e.target.value as "payable"|"credit_note_pending"}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white p-2 text-xs"><option value="payable">Agreed amount payable</option><option value="credit_note_pending">Credit note pending — keep payment locked</option></select></label>
              <textarea value={disputeResolutions[d.id]||""} onChange={e=>setDisputeResolutions(v=>({...v,[d.id]:e.target.value}))} rows={2} maxLength={2000} placeholder="Record agreed resolution and supporting details" className="w-full rounded-lg border border-[#d9ddd3] p-2"/>
              <button type="button" disabled={busy==="resolve:"+d.id} onClick={()=>void resolveDispute(d)} className="rounded-full px-4 py-2 font-semibold ink-button disabled:opacity-50">{busy==="resolve:"+d.id?"Saving…":"Record resolution"}</button>
            </div>:null}
          </div>)}
          {mode==="retailer"&&canManageFinancials&&!activeDispute&&inv.payment_status!=="paid"?<div className="mt-2"><textarea value={disputeReasons[inv.id]||""} onChange={e=>setDisputeReasons(v=>({...v,[inv.id]:e.target.value}))} rows={2} maxLength={2000} placeholder="Raise a dispute: quantity, rate, GST, damaged goods, short supply…" className="w-full rounded-lg border border-[#d9ddd3] bg-white p-2 text-xs"/><button type="button" disabled={busy==="dispute:"+inv.id} onClick={()=>void openDispute(inv)} className="mt-2 rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold disabled:opacity-50">{busy==="dispute:"+inv.id?"Opening…":"Raise invoice dispute"}</button></div>:null}
          {activeDispute?<p className="mt-2 text-[10px] font-semibold text-[#9a6a25]">Payment locked: this invoice has an open dispute or pending credit note.</p>:null}
          {invoiceDisputes.length===0?<p className="mt-1 text-[10px] text-[#68756b]">No dispute history recorded.</p>:null}
        </div>
        {mode==="retailer"&&canManageFinancials&&eligible&&availableForPayment>0&&!activeDispute?<div className="mt-3 rounded-xl bg-[#f7f8f4] p-3">
          <label className="block text-[10px] font-semibold">Payment due date<input type="date" value={dueDates[inv.id]??inv.due_date??""} onChange={e=>setDueDates(v=>({...v,[inv.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal"/></label>
          <button disabled={busy==="due:"+inv.id} onClick={()=>void saveDue(inv)} className="mt-2 rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold disabled:opacity-50">{busy==="due:"+inv.id?"Saving…":"Save due date"}</button>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="text-[10px] font-semibold">Payment amount ₹<input type="number" min="0.01" max={availableForPayment/100} step="0.01" value={amounts[inv.id]??""} onChange={e=>setAmounts(v=>({...v,[inv.id]:e.target.value}))} placeholder={"Max "+(availableForPayment/100).toFixed(2)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal"/></label>
            <label className="text-[10px] font-semibold">Payment mode<select value={paymentMethods[inv.id]||"upi"} onChange={e=>setPaymentMethods(v=>({...v,[inv.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal">{methods.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
            <label className="text-[10px] font-semibold">Payment date<input type="date" value={paymentDates[inv.id]||today()} onChange={e=>setPaymentDates(v=>({...v,[inv.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal"/></label>
            <label className="text-[10px] font-semibold">UTR / UPI / cheque reference<input value={references[inv.id]||""} onChange={e=>setReferences(v=>({...v,[inv.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal"/></label>
          </div>
          <label className="mt-2 block text-[10px] font-semibold">Note (optional)<input value={notes[inv.id]||""} onChange={e=>setNotes(v=>({...v,[inv.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm font-normal"/></label>
          <button disabled={busy===inv.id||availableForPayment<=0} onClick={()=>void record(inv)} className="mt-3 rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{busy===inv.id?"Recording…":"Record payment"}</button>
          <p className="mt-2 text-[10px] text-[#68756b]">This records a payment already made. Lokli does not initiate UPI or bank transfers.</p>
        </div>:null}
        {history.length>0?<div className="mt-3 border-t border-[#edf0e9] pt-3"><p className="mb-2 flex items-center gap-1 text-xs font-semibold"><History className="h-4 w-4"/>Payment & reversal history</p><div className="space-y-3">{history.map(p=>{
          const reversed=paymentReversals.filter(r=>r.payment_id===p.id).reduce((sum,r)=>sum+Number(r.amount_paise||0),0);
          const remaining=Math.max(0,Number(p.amount_paise)-reversed);
          return <div key={p.id} className="rounded-lg bg-[#f7f8f4] p-2 text-xs">
            <div className="flex flex-wrap justify-between gap-2"><span>{new Date(p.payment_date+"T00:00:00").toLocaleDateString("en-IN")} · {p.payment_method.toUpperCase()}{p.reference_number?" · "+p.reference_number:""}{p.note?" · "+p.note:""}</span><strong>{inr(Number(p.amount_paise))}</strong></div>
            {reversed>0?<p className="mt-1 text-[10px] text-[#9a5a35]">Reversed: {inr(reversed)} · Net payment: {inr(remaining)}</p>:null}
            {paymentReversals.filter(r=>r.payment_id===p.id).map(r=><p key={r.id} className="mt-1 text-[10px] text-[#9a5a35]">Reversal · {inr(Number(r.amount_paise))} · {r.reason}{r.reversal_reference_number?" · Ref: "+r.reversal_reference_number:""}</p>)}
            {mode==="retailer"&&canManageFinancials&&remaining>0?<div className="mt-2 grid gap-2 sm:grid-cols-2">
              <p className="text-[10px] text-[#8d4f31] sm:col-span-2">Ledger correction only — this does not initiate a bank refund or reverse a UPI/NEFT transfer. Record the actual refund separately with its reference.</p>
              <label className="text-[10px] font-semibold">Reverse amount ₹<input type="number" min="0.01" max={(remaining/100).toFixed(2)} step="0.01" value={reversalAmounts[p.id]??""} onChange={e=>setReversalAmounts(v=>({...v,[p.id]:e.target.value}))} placeholder={"Max "+(remaining/100).toFixed(2)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-xs font-normal"/></label>
              <label className="text-[10px] font-semibold">Reversal reference (optional)<input value={reversalReferences[p.id]??""} onChange={e=>setReversalReferences(v=>({...v,[p.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-xs font-normal"/></label>
              <label className="text-[10px] font-semibold sm:col-span-2">Reason<textarea value={reversalReasons[p.id]??""} onChange={e=>setReversalReasons(v=>({...v,[p.id]:e.target.value}))} rows={2} maxLength={500} placeholder="Explain why this payment entry must be reversed" className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white p-2 text-xs font-normal"/></label>
              <button type="button" disabled={busy==="reverse:"+p.id} onClick={()=>void reversePayment(p)} className="rounded-full border border-[#d7b9a7] bg-white px-3 py-2 text-[10px] font-semibold text-[#8d4f31] disabled:opacity-50 sm:col-span-2">{busy==="reverse:"+p.id?"Recording reversal…":"Record payment reversal"}</button>
            </div>:null}
          </div>;
        })}</div></div>:null}
        {paymentReversals.some(r=>r.invoice_id===inv.id)&&history.length===0?<div className="mt-3 text-[10px] text-[#9a5a35]">Reversal entries exist for this invoice; review the reversal ledger.</div>:null}
        {mode==="supplier"&&canManageFinancials&&eligible&&availableForPayment>0&&inv.due_date&&inv.due_date<=addDays(today(),7)?<div className="mt-3 rounded-xl border border-[#e5e8df] bg-[#fbfcf8] p-3"><p className="flex items-center gap-1 text-xs font-semibold"><Bell className="h-4 w-4"/>Send in-app payment reminder</p><input value={reminderNotes[inv.id]??""} onChange={e=>setReminderNotes(v=>({...v,[inv.id]:e.target.value}))} maxLength={250} placeholder="Optional note for retailer" className="mt-2 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-xs"/><button disabled={busy==="reminder:"+inv.id} onClick={()=>void sendReminder(inv)} className="mt-2 rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold disabled:opacity-50">{busy==="reminder:"+inv.id?"Sending…":"Send payment reminder"}</button><p className="mt-1 text-[10px] text-[#68756b]">Only active retailer owners, admins and managers receive this reminder. One reminder per invoice per 24 hours.</p></div>:null}
        {reminders.filter(r=>r.invoice_id===inv.id).length>0?<div className="mt-3 border-t border-[#edf0e9] pt-3"><p className="mb-2 flex items-center gap-1 text-xs font-semibold"><Bell className="h-4 w-4"/>In-app reminder history</p><div className="space-y-2">{reminders.filter(r=>r.invoice_id===inv.id).map(r=><button type="button" key={r.id} onClick={()=>void markReminderRead(r)} className="block w-full rounded-lg bg-[#f7f8f4] p-2 text-left"><div className="flex justify-between gap-2"><strong className="text-[10px]">{r.title}</strong><span className="text-[10px] text-[#68756b]">{new Date(r.created_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</span></div><p className="mt-1 text-xs">{r.body}</p>{mode==="retailer"&&!r.read_at?<span className="mt-1 inline-block text-[10px] font-semibold text-[#315e45]">Tap to mark as read</span>:null}</button>)}</div></div>:null}
        {inv.payment_status==="paid"?<p className="mt-3 flex items-center gap-1 text-xs text-[#315e45]"><CheckCircle2 className="h-4 w-4"/>Invoice fully settled</p>:null}
        {mode==="retailer"&&!eligible&&!activeDispute?<p className="mt-3 text-[10px] text-[#9a6a25]">Invoice payment is locked until the retailer completes invoice review or dispute resolution.</p>:null}
      </article>;
    })}</div>}
  </section>;
}
