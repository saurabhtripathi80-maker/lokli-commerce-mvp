import React,{useCallback,useEffect,useMemo,useRef,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {FileCheck2,ReceiptText,ShieldCheck,TriangleAlert} from "lucide-react";

type Org={id:string;name:string};
type PO={id:string;po_number:string;supplier_organization_id:string;buyer_organization_id:string;supplier_name_snapshot:string;buyer_name_snapshot:string;supplier_gstin_snapshot:string|null;buyer_gstin_snapshot:string|null};
type Dispatch={id:string;purchase_order_id:string;dispatch_number:string;supplier_invoice_number:string;supplier_invoice_date:string;dispatched_at:string};
type POItem={id:string;purchase_order_id:string;sku_id:string;product_name_snapshot:string;sku_code_snapshot:string;hsn_code_snapshot:string|null;gst_rate_snapshot:number;unit_price_paise:number};
type DispatchItem={id:string;dispatch_id:string;purchase_order_item_id:string;quantity_dispatched:number};
type Invoice={id:string;dispatch_id:string;purchase_order_id:string;invoice_number:string;invoice_date:string;supplier_gstin:string|null;buyer_gstin:string|null;place_of_supply_state_code:string|null;taxable_amount_paise:number;cgst_paise:number;sgst_paise:number;igst_paise:number;cess_paise:number;round_off_paise:number;invoice_total_paise:number;reconciliation_flags:string[];reconciliation_status:string;review_note:string|null;submitted_at:string};
type InvoiceItem={id:string;invoice_id:string;purchase_order_item_id:string;dispatch_item_id:string;invoiced_quantity:number;unit_rate_paise:number;taxable_amount_paise:number;gst_rate:number;cgst_paise:number;sgst_paise:number;igst_paise:number;cess_paise:number;line_total_paise:number};
type ReceiptLine={dispatch_item_id:string;quantity_received:number;quantity_accepted:number;quantity_damaged:number};
type Draft={qty:string;rate:string;taxable:string;gst:string;cgst:string;sgst:string;igst:string;cess:string};
const money=(paise:number)=>"₹"+(Number(paise||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const signedMoney=(paise:number)=>`${paise>0?"+":paise<0?"−":""}${money(Math.abs(paise))}`;
const paise=(rupees:string)=>Math.round(Math.max(0,Number(rupees||0))*100);
const stateLabel=(s:string)=>s.replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase());
const flagLabel=(s:string)=>({
 supplier_gstin_differs_from_po:"Supplier GSTIN differs from PO",
 buyer_gstin_differs_from_po:"Buyer GSTIN differs from PO",
 price_or_taxable_value_differs_from_po:"Price or taxable value differs from PO",
 gst_rate_differs_from_po:"GST rate differs from PO",
 invoice_quantity_exceeds_accepted_grn:"Invoice quantity is higher than accepted GRN quantity",
 received_quantity_below_invoice_quantity:"Received quantity is lower than invoice quantity",
 accepted_quantity_below_invoice_quantity:"Accepted quantity is lower than invoice quantity"
}[s.split(":")[0]]||s.replace(/_/g," "));

export function SupplierInvoiceReconciliation({mode,orgs}:{mode:"supplier"|"retailer";orgs:Org[]}) {
  const {user}=useOptionalSupabaseAuth();
  const [pos,setPos]=useState<PO[]>([]);
  const [dispatches,setDispatches]=useState<Dispatch[]>([]);
  const [poItems,setPoItems]=useState<POItem[]>([]);
  const [dispatchItems,setDispatchItems]=useState<DispatchItem[]>([]);
  const [invoices,setInvoices]=useState<Invoice[]>([]);
  const [invoiceItems,setInvoiceItems]=useState<InvoiceItem[]>([]);
  const [receiptLines,setReceiptLines]=useState<ReceiptLine[]>([]);
  const [headers,setHeaders]=useState<Record<string,{supplierGstin:string;buyerGstin:string;stateCode:string;roundOff:string}>>({});
  const [drafts,setDrafts]=useState<Record<string,Draft>>({});
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const loadSequence=useRef(0);
  const loadedScope=useRef("");

  const load=useCallback(async()=>{
    const sequence=++loadSequence.current;
    const scope=user?mode+":"+orgs.map(x=>x.id).sort().join(","):"";
    if(scope!==loadedScope.current){
      loadedScope.current=scope;
      setPos([]);setDispatches([]);setPoItems([]);setDispatchItems([]);setInvoices([]);setInvoiceItems([]);setReceiptLines([]);
    }
    if(!user||!orgs.length){
      setPos([]);setDispatches([]);setPoItems([]);setDispatchItems([]);setInvoices([]);setInvoiceItems([]);setReceiptLines([]);
      setError("");return;
    }
    try{
      const db=getSupabaseClient();
      const orgIds=orgs.map(x=>x.id);
      const field=mode==="supplier"?"supplier_organization_id":"buyer_organization_id";
      const pr=await db.from("purchase_orders").select("id,po_number,supplier_organization_id,buyer_organization_id,supplier_name_snapshot,buyer_name_snapshot,supplier_gstin_snapshot,buyer_gstin_snapshot").in(field,orgIds);
      if(sequence!==loadSequence.current)return;
      if(pr.error)throw pr.error;
      const p=(pr.data??[]) as PO[];setPos(p);
      const ids=p.map(x=>x.id);
      if(!ids.length){setDispatches([]);setPoItems([]);setDispatchItems([]);setInvoices([]);setInvoiceItems([]);setReceiptLines([]);return;}
      const [dr,ir,pl]=await Promise.all([
        db.from("purchase_order_dispatches").select("id,purchase_order_id,dispatch_number,supplier_invoice_number,supplier_invoice_date,dispatched_at").in("purchase_order_id",ids).order("dispatched_at",{ascending:false}),
        db.from("purchase_supplier_invoices").select("*").in("purchase_order_id",ids).order("submitted_at",{ascending:false}),
        db.from("purchase_order_items").select("id,purchase_order_id,sku_id,product_name_snapshot,sku_code_snapshot,hsn_code_snapshot,gst_rate_snapshot,unit_price_paise").in("purchase_order_id",ids)
      ]);
      if(sequence!==loadSequence.current)return;
      if(dr.error||ir.error||pl.error)throw dr.error||ir.error||pl.error;
      const d=(dr.data??[]) as Dispatch[], inv=(ir.data??[]) as Invoice[];
      setDispatches(d);setInvoices(inv);setPoItems((pl.data??[]) as POItem[]);
      const dids=d.map(x=>x.id), iids=inv.map(x=>x.id);
      const [dil,iil]=await Promise.all([
        dids.length?db.from("purchase_order_dispatch_items").select("id,dispatch_id,purchase_order_item_id,quantity_dispatched").in("dispatch_id",dids):Promise.resolve({data:[],error:null}),
        iids.length?db.from("purchase_supplier_invoice_items").select("*").in("invoice_id",iids):Promise.resolve({data:[],error:null})
      ]);
      if(sequence!==loadSequence.current)return;
      if(dil.error||iil.error)throw dil.error||iil.error;
      const dispatchItemRows=(dil.data??[]) as DispatchItem[];
      setDispatchItems(dispatchItemRows);setInvoiceItems((iil.data??[]) as InvoiceItem[]);
      const dispatchItemIds=dispatchItemRows.map(x=>x.id);
      if(!dispatchItemIds.length){setReceiptLines([]);return;}
      const rl=await db.from("purchase_goods_receipt_items").select("dispatch_item_id,quantity_received,quantity_accepted,quantity_damaged").in("dispatch_item_id",dispatchItemIds);
      if(sequence!==loadSequence.current)return;
      if(rl.error)throw rl.error;
      setReceiptLines((rl.data??[]) as ReceiptLine[]);
      setError("");
    }catch(e){
      if(sequence===loadSequence.current)setError(e instanceof Error?e.message:"Could not load supplier invoice and GRN reconciliation records.");
    }
  },[user,mode,orgs]);
  useEffect(()=>{void load();},[load]);

  const submit=async(d:Dispatch)=>{
    const po=pos.find(x=>x.id===d.purchase_order_id);
    const header=headers[d.id]||{supplierGstin:po?.supplier_gstin_snapshot||"",buyerGstin:po?.buyer_gstin_snapshot||"",stateCode:"",roundOff:"0"};
    const items=dispatchItems.filter(x=>x.dispatch_id===d.id);
    const payload=items.map(di=>{
      const item=poItems.find(x=>x.id===di.purchase_order_item_id);
      const v=drafts[di.id]||{qty:String(di.quantity_dispatched),rate:String(Number(item?.unit_price_paise||0)/100),taxable:String((Number(di.quantity_dispatched)*Number(item?.unit_price_paise||0)/100).toFixed(2)),gst:String(item?.gst_rate_snapshot||0),cgst:"0",sgst:"0",igst:"0",cess:"0"};
      const taxable=paise(v.taxable),cgst=paise(v.cgst),sgst=paise(v.sgst),igst=paise(v.igst),cess=paise(v.cess);
      return {dispatch_item_id:di.id,invoiced_quantity:Number(v.qty),unit_rate_paise:paise(v.rate),taxable_amount_paise:taxable,gst_rate:Number(v.gst||0),cgst_paise:cgst,sgst_paise:sgst,igst_paise:igst,cess_paise:cess,line_total_paise:taxable+cgst+sgst+igst+cess};
    });
    if(!/^\d{2}$/.test(header.stateCode.trim())){setError("Enter a valid two-digit GST state code for place of supply.");return;}
    const gstinPattern=/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;
    if(!gstinPattern.test(header.supplierGstin.trim().toUpperCase())){setError("Enter a valid 15-character supplier GSTIN.");return;}
    if(header.buyerGstin.trim()&&!gstinPattern.test(header.buyerGstin.trim().toUpperCase())){setError("Buyer GSTIN must be a valid 15-character GSTIN, or left blank if unregistered.");return;}
    if(!Number.isFinite(Number(header.roundOff))){setError("Enter a valid invoice round-off amount.");return;}
    if(payload.some((x,index)=>{const dispatched=Number(items[index]?.quantity_dispatched||0);return !Number.isFinite(x.invoiced_quantity)||x.invoiced_quantity<=0||x.invoiced_quantity>dispatched||!Number.isFinite(x.unit_rate_paise)||x.unit_rate_paise<0||!Number.isFinite(x.taxable_amount_paise)||x.taxable_amount_paise<0||!Number.isFinite(x.gst_rate)||x.gst_rate<0||x.gst_rate>100||x.cgst_paise<0||x.sgst_paise<0||x.igst_paise<0||x.cess_paise<0||(x.igst_paise>0&&(x.cgst_paise>0||x.sgst_paise>0));})){setError("Check each invoice line: quantity must be positive and no more than dispatched, rates and tax amounts must be valid, and IGST cannot be combined with CGST/SGST.");return;}
    setBusy(d.id);setError("");setNotice("");
    try{
      const {error:e}=await getSupabaseClient().rpc("submit_lokli_supplier_tax_invoice",{
        p_dispatch_id:d.id,p_supplier_gstin:header.supplierGstin.trim().toUpperCase(),p_buyer_gstin:header.buyerGstin.trim().toUpperCase(),
        p_place_of_supply_state_code:header.stateCode.trim(),p_round_off_paise:Math.round(Number(header.roundOff||0)*100),p_items:payload
      });
      if(e)throw e;
      setNotice("Tax invoice saved. Retailer can now reconcile it against the PO and GRN.");
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Tax invoice could not be submitted. Please retry.");}
    finally{setBusy(null);}
  };
  const review=async(inv:Invoice,action:"accept"|"dispute")=>{
    const note=notes[inv.id]?.trim()||"";
    if(action==="dispute"&&note.length<5){setError("Add a clear dispute reason of at least 5 characters.");return;}
    setBusy(inv.id);setError("");setNotice("");
    try{
      const result=action==="dispute"
        ?await getSupabaseClient().rpc("open_lokli_supplier_invoice_dispute",{p_invoice_id:inv.id,p_reason:note})
        :await getSupabaseClient().rpc("review_lokli_supplier_tax_invoice",{p_invoice_id:inv.id,p_action:"accept",p_note:note||null});
      if(result.error)throw result.error;
      setNotice(action==="dispute"?"Dispute opened. Supplier response and resolution are available in Supplier Payments.":"Invoice reviewed. Any PO/GRN differences remain visible as variance.");
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Invoice review could not be saved. Please retry.");}
    finally{setBusy(null);}
  };

  const pendingDispatches=useMemo(()=>dispatches.filter(d=>!invoices.some(i=>i.dispatch_id===d.id)),[dispatches,invoices]);
  const receiptSummaryByDispatchItem=useMemo(()=>{
    const summary=new Map<string,{received:number;accepted:number;damaged:number}>();
    for(const line of receiptLines){
      const current=summary.get(line.dispatch_item_id)||{received:0,accepted:0,damaged:0};
      current.received+=Number(line.quantity_received||0);
      current.accepted+=Number(line.quantity_accepted||0);
      current.damaged+=Number(line.quantity_damaged||0);
      summary.set(line.dispatch_item_id,current);
    }
    return summary;
  },[receiptLines]);
  if(!user||!orgs.length)return null;
  return <section className="mt-8">
    <div className="mb-4 flex items-center gap-2"><ReceiptText className="h-5 w-5 text-[#55725b]"/><div><h2 className="font-semibold">{mode==="supplier"?"GST Tax Invoice":"Invoice Reconciliation"}</h2><p className="text-xs text-[#68756b]">{mode==="supplier"?"Capture the values printed on your tax invoice; Lokli does not calculate or guess GST.":"Match supplier invoice values against the purchase order and goods received."}</p></div></div>
    {error?<p role="alert" className="mb-3 rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p>:null}
    {notice?<p role="status" className="mb-3 rounded-xl bg-[#edf7ec] p-3 text-xs text-[#315e45]">{notice}</p>:null}
    {mode==="supplier"?(pendingDispatches.length===0?<p className="rounded-xl bg-white p-4 text-sm text-[#68756b]">No dispatch is awaiting a tax invoice.</p>:<div className="space-y-4">{pendingDispatches.map(d=>{
      const po=pos.find(x=>x.id===d.purchase_order_id)!;
      const lines=dispatchItems.filter(x=>x.dispatch_id===d.id);
      const h=headers[d.id]||{supplierGstin:po.supplier_gstin_snapshot||"",buyerGstin:po.buyer_gstin_snapshot||"",stateCode:"",roundOff:"0"};
      const total=lines.reduce((sum,di)=>{
        const item=poItems.find(x=>x.id===di.purchase_order_item_id);
        const v=drafts[di.id]||{qty:String(di.quantity_dispatched),rate:String(Number(item?.unit_price_paise||0)/100),taxable:String((Number(di.quantity_dispatched)*Number(item?.unit_price_paise||0)/100).toFixed(2)),gst:String(item?.gst_rate_snapshot||0),cgst:"0",sgst:"0",igst:"0",cess:"0"};
        return sum+paise(v.taxable)+paise(v.cgst)+paise(v.sgst)+paise(v.igst)+paise(v.cess);
      },0)+Math.round(Number(h.roundOff||0)*100);
      return <article key={d.id} className="rounded-2xl border border-[#dbe0d7] bg-white p-4">
        <div className="flex flex-wrap justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d836f]">{d.dispatch_number} · {po.po_number}</p><h3 className="font-semibold">{po.buyer_name_snapshot}</h3><p className="text-xs text-[#68756b]">Invoice {d.supplier_invoice_number} · {new Date(d.supplier_invoice_date).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})}</p></div><span className="rounded-full bg-[#fff4df] px-3 py-1 text-[10px] font-semibold">Invoice required</span></div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="text-[10px] font-semibold">Supplier GSTIN<input value={h.supplierGstin} onChange={e=>setHeaders(v=>({...v,[d.id]:{...h,supplierGstin:e.target.value.toUpperCase()}}))} maxLength={15} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-3 py-2 text-sm font-normal"/></label>
          <label className="text-[10px] font-semibold">Buyer GSTIN (optional if unregistered)<input value={h.buyerGstin} onChange={e=>setHeaders(v=>({...v,[d.id]:{...h,buyerGstin:e.target.value.toUpperCase()}}))} maxLength={15} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-3 py-2 text-sm font-normal"/></label>
          <label className="text-[10px] font-semibold">Place of supply · GST state code<input value={h.stateCode} onChange={e=>setHeaders(v=>({...v,[d.id]:{...h,stateCode:e.target.value.replace(/\D/g,"").slice(0,2)}}))} maxLength={2} placeholder="e.g. 09" className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-3 py-2 text-sm font-normal"/></label>
          <label className="text-[10px] font-semibold">Round-off (+ / − ₹)<input type="number" step="0.01" value={h.roundOff} onChange={e=>setHeaders(v=>({...v,[d.id]:{...h,roundOff:e.target.value}}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-3 py-2 text-sm font-normal"/></label>
        </div>
        <div className="mt-3 space-y-3">{lines.map(di=>{
          const item=poItems.find(x=>x.id===di.purchase_order_item_id);
          const v=drafts[di.id]||{qty:String(di.quantity_dispatched),rate:String(Number(item?.unit_price_paise||0)/100),taxable:String((Number(di.quantity_dispatched)*Number(item?.unit_price_paise||0)/100).toFixed(2)),gst:String(item?.gst_rate_snapshot||0),cgst:"0",sgst:"0",igst:"0",cess:"0"};
          const set=(key:keyof Draft,value:string)=>setDrafts(old=>({...old,[di.id]:{...v,[key]:value}}));
          return <div key={di.id} className="rounded-xl bg-[#f7f8f4] p-3">
            <div className="mb-2 flex flex-wrap justify-between gap-2"><div><p className="text-xs font-semibold">{item?.product_name_snapshot||"Product"}</p><p className="text-[10px] text-[#68756b]">HSN {item?.hsn_code_snapshot||"Not set"} · Dispatched {Number(di.quantity_dispatched).toLocaleString("en-IN")}</p></div></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([["qty","Invoice qty"],["rate","Unit rate ₹"],["taxable","Taxable value ₹"],["gst","GST rate %"],["cgst","CGST ₹"],["sgst","SGST ₹"],["igst","IGST ₹"],["cess","Cess ₹"]] as [keyof Draft,string][]).map(([key,label])=><label key={key} className="text-[10px] font-semibold">{label}<input type="number" min="0" step={key==="qty"?"0.001":"0.01"} value={v[key]} onChange={e=>set(key,e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-2 py-2 text-sm font-normal"/></label>)}
            </div>
          </div>;
        })}</div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0e9] pt-3"><div><p className="text-xs text-[#68756b]">Invoice total from entered line values</p><p className="text-lg font-semibold">{money(total)}</p><p className="text-[10px] text-[#68756b]">Enter actual tax amounts from the supplier invoice. No GST rate split is inferred.</p></div><button disabled={busy===d.id} onClick={()=>void submit(d)} className="rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{busy===d.id?"Saving…":"Submit tax invoice"}</button></div>
      </article>;
    })}</div>):(invoices.length===0?<p className="rounded-xl bg-white p-4 text-sm text-[#68756b]">No supplier tax invoices submitted yet.</p>:<div className="space-y-3">{invoices.map(inv=>{
      const po=pos.find(x=>x.id===inv.purchase_order_id);
      const d=dispatches.find(x=>x.id===inv.dispatch_id);
      const items=invoiceItems.filter(x=>x.invoice_id===inv.id);
      return <article key={inv.id} className="rounded-2xl border border-[#dbe0d7] bg-white p-4">
        <div className="flex flex-wrap justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d836f]">{po?.po_number} · {d?.dispatch_number}</p><h3 className="font-semibold">Invoice {inv.invoice_number}</h3><p className="text-xs text-[#68756b]">{new Date(inv.invoice_date).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})} · Supplier GSTIN {inv.supplier_gstin||"—"} · Buyer GSTIN {inv.buyer_gstin||"—"} · Place of supply {inv.place_of_supply_state_code||"—"}</p></div><span className="rounded-full bg-[#f1f5ed] px-3 py-1.5 text-[10px] font-semibold">{stateLabel(inv.reconciliation_status)}</span></div>
        <div className="mt-3 space-y-3">{items.map(line=>{
          const item=poItems.find(x=>x.id===line.purchase_order_item_id);
          const poRate=Number(item?.unit_price_paise||0);
          const invoiceRate=Number(line.unit_rate_paise||0);
          const taxableVariance=Number(line.taxable_amount_paise||0)-Math.round(Number(line.invoiced_quantity||0)*poRate);
          const dispatchItem=dispatchItems.find(x=>x.id===line.dispatch_item_id);
          const dispatched=Number(dispatchItem?.quantity_dispatched||0);
          const receipt=receiptSummaryByDispatchItem.get(line.dispatch_item_id)||{received:0,accepted:0,damaged:0};
          const received=receipt.received;
          const accepted=receipt.accepted;
          const damaged=receipt.damaged;
          const pendingReceipt=Math.max(0,dispatched-received);
          const invoiceOverAccepted=Math.max(0,Number(line.invoiced_quantity||0)-accepted);
          return <div key={line.id} className="rounded-xl border border-[#edf0e9] p-3">
            <div className="flex flex-wrap justify-between gap-2 text-xs"><span className="font-semibold">{item?.product_name_snapshot||"Product"} · Invoice qty {Number(line.invoiced_quantity).toLocaleString("en-IN")} · GST {line.gst_rate}%</span><strong>{money(Number(line.line_total_paise))}</strong></div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-6">
              <div className="rounded-lg bg-[#f7f8f4] p-2">PO rate<strong className="mt-1 block text-xs">{money(poRate)}</strong></div>
              <div className="rounded-lg bg-[#f7f8f4] p-2">Invoice unit rate<strong className="mt-1 block text-xs">{money(invoiceRate)}</strong></div>
              <div className="rounded-lg bg-[#f7f8f4] p-2">Rate variance<strong className="mt-1 block text-xs">{signedMoney(invoiceRate-poRate)}</strong></div>
              <div className="rounded-lg bg-[#f7f8f4] p-2">Dispatched<strong className="mt-1 block text-xs">{dispatched.toLocaleString("en-IN")}</strong></div>
              <div className="rounded-lg bg-[#f7f8f4] p-2">GRN received / accepted<strong className="mt-1 block text-xs">{Number(received).toLocaleString("en-IN")} / {Number(accepted).toLocaleString("en-IN")}</strong></div>
              <div className="rounded-lg bg-[#f7f8f4] p-2">Damaged / pending receipt<strong className="mt-1 block text-xs">{damaged.toLocaleString("en-IN")} / {pendingReceipt.toLocaleString("en-IN")}</strong></div>
            </div>
            {invoiceOverAccepted>0?<p className="mt-2 rounded-lg bg-[#fff1e8] p-2 text-[10px] text-[#9a4934]">Invoice quantity exceeds accepted GRN quantity by {invoiceOverAccepted.toLocaleString("en-IN")} units. Verify outstanding receipt, shortage or rejected quantity before accepting this invoice.</p>:null}
            {taxableVariance!==0?<p className="mt-2 text-[10px] text-[#8a6b38]">Taxable value variance against PO rate × invoice quantity: {signedMoney(taxableVariance)}. Check discounts or invoice line adjustments.</p>:null}
          </div>;
        })}</div>
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#f7f8f4] p-3 text-xs sm:grid-cols-3"><div>Taxable <strong className="block">{money(Number(inv.taxable_amount_paise))}</strong></div><div>CGST + SGST <strong className="block">{money(Number(inv.cgst_paise)+Number(inv.sgst_paise))}</strong></div><div>IGST <strong className="block">{money(Number(inv.igst_paise))}</strong></div><div>Cess <strong className="block">{money(Number(inv.cess_paise))}</strong></div><div>Round-off <strong className="block">{money(Number(inv.round_off_paise))}</strong></div><div>Invoice total <strong className="block">{money(Number(inv.invoice_total_paise))}</strong></div></div>
        {inv.reconciliation_flags.length>0?<div className="mt-3 rounded-xl bg-[#fff4df] p-3"><p className="mb-1 flex items-center gap-1 text-xs font-semibold"><TriangleAlert className="h-4 w-4"/>Differences detected</p><ul className="list-disc pl-5 text-[10px]">{inv.reconciliation_flags.map(f=><li key={f}>{flagLabel(f)}</li>)}</ul></div>:<p className="mt-3 flex items-center gap-1 text-xs text-[#315e45]"><ShieldCheck className="h-4 w-4"/>No PO or GSTIN difference detected.</p>}
        {inv.reconciliation_status==="pending_review"?<div className="mt-3"><label className="block text-[10px] font-semibold">Review note (required when disputing)<textarea value={notes[inv.id]||""} onChange={e=>setNotes(v=>({...v,[inv.id]:e.target.value}))} rows={2} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-3 py-2 text-sm font-normal"/></label><div className="mt-2 flex flex-wrap gap-2"><button disabled={busy===inv.id} onClick={()=>void review(inv,"dispute")} className="rounded-full border border-[#d9ddd3] px-4 py-2 text-xs font-semibold">Dispute invoice</button><button disabled={busy===inv.id} onClick={()=>void review(inv,"accept")} className="rounded-full px-4 py-2 text-xs font-bold ink-button"><FileCheck2 className="mr-1 inline h-4 w-4"/>Review & accept</button></div></div>:inv.review_note?<p className="mt-2 text-[10px] text-[#68756b]">Review note: {inv.review_note}</p>:null}
      </article>;
    })}</div>)}
  </section>;
}
