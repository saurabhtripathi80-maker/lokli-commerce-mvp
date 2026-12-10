import React,{useCallback,useEffect,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {FileText,CheckCircle2} from "lucide-react";

type Org={id:string;name:string};
type Invoice={id:string;invoice_number:string;invoice_total_paise:number;paid_amount_paise:number};
type InvoiceLine={id:string;purchase_order_item_id:string;invoiced_quantity:number;unit_rate_paise:number;taxable_amount_paise:number;gst_rate:number;cgst_paise:number;sgst_paise:number;igst_paise:number;cess_paise:number;product_name_snapshot:string;sku_code_snapshot:string;hsn_code_snapshot:string|null};
type NoteLine={id:string;adjustment_note_id:string;invoice_item_id:string;product_name_snapshot:string;sku_code_snapshot:string;adjustment_quantity:number;unit_rate_paise:number;taxable_amount_paise:number;gst_rate:number;cgst_paise:number;sgst_paise:number;igst_paise:number;cess_paise:number;line_total_paise:number;reason:string};
type LineDraft={selected:boolean;qty:string;rate:string;taxable:string;gst:string;cgst:string;sgst:string;igst:string;cess:string;reason:string};
type Note={id:string;document_path:string|null;note_type:"credit_note"|"debit_note";note_number:string;note_date:string;reason:string;document_reference:string|null;taxable_amount_paise:number;cgst_paise:number;sgst_paise:number;igst_paise:number;cess_paise:number;round_off_paise:number;total_amount_paise:number;status:string;response_note:string|null;created_at:string};
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
const money=(p:number)=>"₹"+(Number(p||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const paise=(v:string)=>Math.round(Number(v||0)*100);

export function SupplierAdjustmentNotes({mode,invoice,orgs,onUpdated}:{mode:"supplier"|"retailer";invoice:Invoice;orgs:Org[];onUpdated:()=>void}) {
 const {user}=useOptionalSupabaseAuth();
 const [notes,setNotes]=useState<Note[]>([]);
 const [documentUrls,setDocumentUrls]=useState<Record<string,string>>({});
 const [documentFile,setDocumentFile]=useState<File|null>(null);
 const [invoiceLines,setInvoiceLines]=useState<InvoiceLine[]>([]);
 const [lineDrafts,setLineDrafts]=useState<Record<string,LineDraft>>({});
 const [noteLines,setNoteLines]=useState<NoteLine[]>([]);
 const [number,setNumber]=useState("");
 const [date,setDate]=useState(today());
 const [reason,setReason]=useState("");
 const [reference,setReference]=useState("");
 const [roundOff,setRoundOff]=useState("0");
 const [response,setResponse]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState<string|null>(null);
 const [canManageFinancials,setCanManageFinancials]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const noteType=mode==="supplier"?"credit_note":"debit_note";
 const load=useCallback(async()=>{
  if(!user||!orgs.length){setNotes([]);setCanManageFinancials(false);return;}
  const db=getSupabaseClient();
  const [noteResult,membershipResult]=await Promise.all([
   db.from("supplier_invoice_adjustment_notes").select("id,document_path,note_type,note_number,note_date,reason,document_reference,taxable_amount_paise,cgst_paise,sgst_paise,igst_paise,cess_paise,round_off_paise,total_amount_paise,status,response_note,created_at").eq("invoice_id",invoice.id).order("created_at",{ascending:false}),
   db.from("organization_memberships").select("role").in("organization_id",orgs.map(x=>x.id)).eq("user_id",user.id).eq("status","active")
  ]);
  const {data,error:e}=noteResult;
  setCanManageFinancials(!membershipResult.error&&(membershipResult.data??[]).some(m=>["owner","admin"].includes(String(m.role??""))));
  if(e)setError(e.message);else {
   const loaded=(data??[]) as Note[];setNotes(loaded);
   const [il,nl]=await Promise.all([
    getSupabaseClient().from("purchase_supplier_invoice_items").select("id,purchase_order_item_id,invoiced_quantity,unit_rate_paise,taxable_amount_paise,gst_rate,cgst_paise,sgst_paise,igst_paise,cess_paise").eq("invoice_id",invoice.id),
    loaded.length?getSupabaseClient().from("supplier_invoice_adjustment_note_items").select("id,adjustment_note_id,invoice_item_id,product_name_snapshot,sku_code_snapshot,adjustment_quantity,unit_rate_paise,taxable_amount_paise,gst_rate,cgst_paise,sgst_paise,igst_paise,cess_paise,line_total_paise,reason").in("adjustment_note_id",loaded.map(n=>n.id)):Promise.resolve({data:[],error:null})
   ]);
   if(il.error)setError(il.error.message);if(nl.error)setError(nl.error.message);
   const invoiceData=(il.data??[]) as Omit<InvoiceLine,"product_name_snapshot"|"sku_code_snapshot"|"hsn_code_snapshot">[];
   const poIds=Array.from(new Set(invoiceData.map(x=>x.purchase_order_item_id)));
   const {data:poData,error:poError}=poIds.length?await getSupabaseClient().from("purchase_order_items").select("id,product_name_snapshot,sku_code_snapshot,hsn_code_snapshot").in("id",poIds):{data:[],error:null};
   if(poError)setError(poError.message);
   const poMap=new Map((poData??[]).map((x:any)=>[x.id,x]));
   const mapped=invoiceData.map(x=>({...x,...(poMap.get(x.purchase_order_item_id)||{product_name_snapshot:"Product",sku_code_snapshot:"",hsn_code_snapshot:null})})) as InvoiceLine[];
   setInvoiceLines(mapped);setNoteLines((nl.data??[]) as NoteLine[]);
   setLineDrafts(old=>{const next={...old};for(const line of mapped)if(!next[line.id])next[line.id]={selected:false,qty:"",rate:String(Number(line.unit_rate_paise)/100),taxable:"",gst:String(line.gst_rate),cgst:"0",sgst:"0",igst:"0",cess:"0",reason:""};return next;});
   const urls:Record<string,string>={};
   await Promise.all(loaded.filter(n=>n.document_path).map(async n=>{
    const {data:signed}=await getSupabaseClient().storage.from("supplier-adjustment-notes").createSignedUrl(n.document_path!,300);
    if(signed?.signedUrl)urls[n.id]=signed.signedUrl;
   }));
   setDocumentUrls(urls);
  }
 },[user,orgs,invoice.id]);
 useEffect(()=>{void load();},[load]);
 const noteStatusById=new Map(notes.map(n=>[n.id,n.status]));
 const reservedAdjustmentQtyByInvoiceItem=new Map<string,number>();
 for(const line of noteLines){if(noteStatusById.get(line.adjustment_note_id)==="issued"||noteStatusById.get(line.adjustment_note_id)==="applied")reservedAdjustmentQtyByInvoiceItem.set(line.invoice_item_id,(reservedAdjustmentQtyByInvoiceItem.get(line.invoice_item_id)||0)+Number(line.adjustment_quantity||0));}
 const availableAdjustmentQty=(line:InvoiceLine)=>Math.max(0,Number(line.invoiced_quantity)-Number(reservedAdjustmentQtyByInvoiceItem.get(line.id)||0));
 const selectedLines=invoiceLines.filter(line=>lineDrafts[line.id]?.selected);
 const linePayload=selectedLines.map(line=>{const d=lineDrafts[line.id];return {invoice_item_id:line.id,adjustment_quantity:Number(d.qty),unit_rate_paise:paise(d.rate),taxable_amount_paise:paise(d.taxable),gst_rate:Number(d.gst||0),cgst_paise:paise(d.cgst),sgst_paise:paise(d.sgst),igst_paise:paise(d.igst),cess_paise:paise(d.cess),reason:d.reason.trim()};});
 const linesTotal=linePayload.reduce((sum,x)=>sum+x.taxable_amount_paise+x.cgst_paise+x.sgst_paise+x.igst_paise+x.cess_paise,0);
 const total=linesTotal+paise(roundOff);
 const create=async()=>{
  if(!number.trim()||reason.trim().length<5||total<=0||linePayload.length===0){setError("Note number, note reason and at least one SKU adjustment line with a positive total are required.");return;}
  if(linePayload.some(x=>!Number.isFinite(x.adjustment_quantity)||x.adjustment_quantity<=0||x.adjustment_quantity>availableAdjustmentQty(invoiceLines.find(l=>l.id===x.invoice_item_id)!)||!x.reason||x.reason.length<3)){setError("Check each selected SKU line: quantity must be positive and within invoiced quantity, and line reason needs at least 3 characters.");return;}
  if(linePayload.some(x=>{
   const expectedTax=Math.round(x.taxable_amount_paise*x.gst_rate/100);
   const expectedCgst=Math.round(expectedTax/2);
   const taxableOk=Math.abs(x.taxable_amount_paise-Math.round(x.adjustment_quantity*x.unit_rate_paise))<=1;
   const splitOk=x.igst_paise>0
    ? x.cgst_paise===0&&x.sgst_paise===0&&Math.abs(x.igst_paise-expectedTax)<=1
    : x.cgst_paise===0&&x.sgst_paise===0
     ? expectedTax<=1
     : x.igst_paise===0&&Math.abs(x.cgst_paise+x.sgst_paise-expectedTax)<=1&&Math.abs(x.cgst_paise-expectedCgst)<=1&&Math.abs(x.sgst_paise-(expectedTax-expectedCgst))<=1;
   return !taxableOk||!splitOk||[x.unit_rate_paise,x.taxable_amount_paise,x.cgst_paise,x.sgst_paise,x.igst_paise,x.cess_paise].some(v=>!Number.isFinite(v)||v<0);
  })){setError("SKU value check failed: quantity × rate must match taxable value, and GST must match the rate with a valid CGST/SGST or IGST split (±1 paisa).");return;}
  if(Math.abs(paise(roundOff))>100){setError("Round-off cannot exceed ₹1.00.");return;}
  setBusy("create");setError("");setNotice("");
  const {data:created,error:e}=await getSupabaseClient().rpc("create_lokli_supplier_adjustment_note_v2",{
   p_invoice_id:invoice.id,p_note_type:noteType,p_note_number:number.trim(),p_note_date:date,p_reason:reason.trim(),p_document_reference:reference.trim()||null,
   p_round_off_paise:paise(roundOff),p_items:linePayload
  });
  if(e)setError(e.message);else{
   const noteId=typeof created==="string"?created:(created as {id?:string;note_id?:string}|null)?.id||(created as {note_id?:string}|null)?.note_id;
   let attachmentMessage="";
   if(documentFile){
    const orgId=orgs[0]?.id;
    if(!noteId||!orgId) attachmentMessage=" Note was issued, but the document could not be linked because the note or organisation ID was missing.";
    else {
     const extension=documentFile.type==="application/pdf"?"pdf":documentFile.type==="image/jpeg"?"jpg":documentFile.type==="image/png"?"png":"webp";
     const objectPath=orgId+"/"+invoice.id+"/"+crypto.randomUUID()+"."+extension;
     const {error:uploadError}=await getSupabaseClient().storage.from("supplier-adjustment-notes").upload(objectPath,documentFile,{contentType:documentFile.type,upsert:false});
     if(uploadError) attachmentMessage=" Note was issued, but document upload failed: "+uploadError.message;
     else {
      const {error:attachError}=await getSupabaseClient().rpc("attach_lokli_supplier_adjustment_note_document",{p_note_id:noteId,p_document_path:objectPath});
      if(attachError) attachmentMessage=" Note was issued, but document linking failed: "+attachError.message;
     }
    }
   }
   setNotice((mode==="supplier"?"Credit note issued to retailer for acknowledgement.":"Debit note issued to supplier for acknowledgement.")+attachmentMessage);
   setNumber("");setReason("");setReference("");setRoundOff("0");setDocumentFile(null);setLineDrafts(old=>Object.fromEntries(Object.entries(old).map(([id,d])=>[id,{...d,selected:false,qty:"",taxable:"",cgst:"0",sgst:"0",igst:"0",cess:"0",reason:""}])));await load();onUpdated();
  }
  setBusy(null);
 };
 const respond=async(n:Note,accept:boolean)=>{
  setBusy(n.id);setError("");setNotice("");
  const {error:e}=await getSupabaseClient().rpc("respond_lokli_supplier_adjustment_note",{p_note_id:n.id,p_accept:accept,p_response_note:response[n.id]?.trim()||null});
  if(e)setError(e.message);else{setNotice(accept?"Adjustment accepted and applied to the invoice outstanding.":"Adjustment note rejected; invoice balance is unchanged.");await load();onUpdated();}
  setBusy(null);
 };
 const canIssue=canManageFinancials;
 const appliedAdjustments=notes.filter(n=>n.status==="applied").reduce((sum,n)=>sum+Number(n.total_amount_paise||0),0);
 const pendingAdjustments=notes.filter(n=>n.status==="issued").reduce((sum,n)=>sum+Number(n.total_amount_paise||0),0);
 const payable=Math.max(0,Number(invoice.invoice_total_paise)-Number(invoice.paid_amount_paise)-appliedAdjustments);
 const availableToIssue=Math.max(0,payable-pendingAdjustments);
 return <div className="mt-3 rounded-xl border border-[#e5e8df] bg-[#fbfcf8] p-3">
  <div className="flex items-center gap-2"><FileText className="h-4 w-4 text-[#55725b]"/><div><p className="text-xs font-semibold">Credit note / debit note register</p><p className="text-[10px] text-[#68756b]">Original invoice remains unchanged. Accepted notes create a separate adjustment-ledger entry.</p></div></div>
  {error?<p role="alert" className="mt-2 rounded-lg bg-[#fff1e8] p-2 text-[10px] text-[#9a4934]">{error}</p>:null}
  {notice?<p role="status" className="mt-2 rounded-lg bg-[#edf7ec] p-2 text-[10px] text-[#315e45]">{notice}</p>:null}
  {notes.length>0?<div className="mt-3 space-y-2">{notes.map(n=>{
   const waitingForCurrent=canManageFinancials&&n.status==="issued" && ((n.note_type==="credit_note"&&mode==="retailer")||(n.note_type==="debit_note"&&mode==="supplier"));
   return <div key={n.id} className="rounded-lg border border-[#e5e8df] bg-white p-3 text-xs">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong>{n.note_type==="credit_note"?"Credit note":"Debit note"} · {n.note_number}</strong><span className="rounded-full bg-[#f1f5ed] px-2 py-1 text-[10px] font-semibold">{n.status}</span></div>
    <p className="mt-1 text-[10px] text-[#68756b]">Dated {new Date(n.note_date+"T00:00:00").toLocaleDateString("en-IN")} · {n.reason}</p>
    {n.document_reference?<p className="mt-1 text-[10px] text-[#68756b]">Document reference: {n.document_reference}</p>:null}
    {noteLines.filter(line=>line.adjustment_note_id===n.id).length>0?<div className="mt-2 space-y-1 border-t border-[#edf0e9] pt-2">{noteLines.filter(line=>line.adjustment_note_id===n.id).map(line=><div key={line.id} className="rounded-md bg-[#f7f8f4] p-2 text-[10px]"><div className="flex justify-between gap-2"><strong>{line.product_name_snapshot} · {line.sku_code_snapshot}</strong><strong>{money(line.line_total_paise)}</strong></div><p>Qty {Number(line.adjustment_quantity)} × {money(line.unit_rate_paise)} · GST {line.gst_rate}% · {line.reason}</p></div>)}</div>:null}
    {documentUrls[n.id]?<a href={documentUrls[n.id]} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-[10px] font-semibold text-[#315e45] underline">View attached document (5-minute secure link)</a>:null}
    <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-4"><span>Taxable: {money(n.taxable_amount_paise)}</span><span>CGST + SGST: {money(Number(n.cgst_paise)+Number(n.sgst_paise))}</span><span>IGST: {money(n.igst_paise)}</span><span>Cess / round-off: {money(Number(n.cess_paise)+Number(n.round_off_paise))}</span></div>
    <p className="mt-2 font-bold">Adjustment: {money(n.total_amount_paise)}</p>
    {n.response_note?<p className="mt-1 text-[10px] text-[#68756b]">Response: {n.response_note}</p>:null}
    {waitingForCurrent?<div className="mt-2 space-y-2"><input value={response[n.id]||""} onChange={e=>setResponse(v=>({...v,[n.id]:e.target.value}))} maxLength={1000} placeholder="Optional acknowledgement / rejection note" className="w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/><div className="flex flex-wrap gap-2"><button type="button" disabled={busy===n.id} onClick={()=>void respond(n,true)} className="rounded-full px-3 py-2 text-[10px] font-semibold ink-button disabled:opacity-50">{busy===n.id?"Saving…":"Accept & apply adjustment"}</button><button type="button" disabled={busy===n.id} onClick={()=>void respond(n,false)} className="rounded-full border border-[#cbd8c8] bg-white px-3 py-2 text-[10px] font-semibold disabled:opacity-50">Reject note</button></div></div>:null}
    {n.status==="applied"?<p className="mt-2 flex items-center gap-1 text-[10px] font-semibold text-[#315e45]"><CheckCircle2 className="h-3.5 w-3.5"/>Applied to supplier invoice outstanding</p>:null}
   </div>;
  })}</div>:<p className="mt-2 text-[10px] text-[#68756b]">No adjustment notes recorded for this invoice.</p>}
  {!canManageFinancials?<p className="mt-3 text-[10px] text-[#68756b]">Financial adjustment actions are restricted to organisation owners and admins. You can still view the note register.</p>:null}
  {canIssue&&pendingAdjustments>0&&availableToIssue===0?<p className="mt-3 rounded-lg bg-[#fff7eb] p-2 text-[10px] text-[#8a6335]">Pending notes reserve {money(pendingAdjustments)} of the remaining {money(payable)} outstanding. No additional adjustment can be issued until a pending note is accepted or rejected.</p>:null}
  {canIssue&&availableToIssue>0?<details className="mt-3 rounded-lg border border-[#e5e8df] bg-white p-3">
   <summary className="cursor-pointer text-xs font-semibold">Issue {noteType==="credit_note"?"supplier credit note":"retailer debit note"}</summary>
   <p className="mt-2 text-[10px] text-[#68756b]">Outstanding after payments and accepted adjustments: {money(payable)} · Pending notes reserved: {money(pendingAdjustments)} · Available capacity for a new note: {money(availableToIssue)}. Note is applied only after the counterparty accepts it.</p>
   <div className="mt-2 grid grid-cols-2 gap-2">
    <label className="text-[10px] font-semibold">Note number<input value={number} onChange={e=>setNumber(e.target.value)} maxLength={80} className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>
    <label className="text-[10px] font-semibold">Note date<input type="date" max={today()} value={date} onChange={e=>setDate(e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>
    <label className="col-span-2 text-[10px] font-semibold">Reason<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={2000} placeholder="Short supply, damage, expiry, rate / GST correction…" className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>
    <label className="col-span-2 text-[10px] font-semibold">Original document / supplier reference (optional)<input value={reference} onChange={e=>setReference(e.target.value)} maxLength={120} className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>
    <label className="col-span-2 text-[10px] font-semibold">Attach supporting PDF / image (max 10 MB)<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0]||null;if(f&&(f.size>10*1024*1024||!["application/pdf","image/jpeg","image/png","image/webp"].includes(f.type))){setError("Choose a PDF, JPG, PNG or WebP file up to 10 MB.");setDocumentFile(null);e.target.value="";return;}setError("");setDocumentFile(f);}} className="mt-1 block w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>
    <label className="col-span-2 text-[10px] font-semibold">Round-off (+ / − ₹)<input type="number" step="0.01" min="-1" max="1" value={roundOff} onChange={e=>setRoundOff(e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>
   </div>
   <div className="mt-3 space-y-2">
    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#68756b]">Select affected invoice SKU lines</p>
    {invoiceLines.map(line=>{const d=lineDrafts[line.id]||{selected:false,qty:"",rate:String(Number(line.unit_rate_paise)/100),taxable:"",gst:String(line.gst_rate),cgst:"0",sgst:"0",igst:"0",cess:"0",reason:""};const set=(key:keyof LineDraft,value:string|boolean)=>setLineDrafts(old=>({...old,[line.id]:{...d,[key]:value}}));return <div key={line.id} className="rounded-lg border border-[#e5e8df] p-2">
     <label className="flex items-start gap-2 text-xs font-semibold"><input type="checkbox" checked={d.selected} onChange={e=>set("selected",e.target.checked)}/><span>{line.product_name_snapshot} · {line.sku_code_snapshot}<small className="block text-[10px] font-normal text-[#68756b]">HSN {line.hsn_code_snapshot||"—"} · Invoice qty {Number(line.invoiced_quantity)} · Previously adjusted {Number(reservedAdjustmentQtyByInvoiceItem.get(line.id)||0)} · Remaining eligible {availableAdjustmentQty(line)} · Invoice rate {money(line.unit_rate_paise)}</small></span></label>
     {d.selected?<div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {([[ "qty","Adjustment qty"],["rate","Unit rate ₹"],["taxable","Taxable ₹"],["gst","GST %"],["cgst","CGST ₹"],["sgst","SGST ₹"],["igst","IGST ₹"],["cess","Cess ₹"]] as [keyof LineDraft,string][]).map(([key,label])=><label key={key} className="text-[10px] font-semibold">{label}<input type="number" min="0" max={key==="qty"?availableAdjustmentQty(line):undefined} step={key==="qty"?"0.001":"0.01"} value={d[key] as string} onChange={e=>set(key,e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>)}
      <label className="col-span-2 text-[10px] font-semibold sm:col-span-4">Line reason<input value={d.reason} onChange={e=>set("reason",e.target.value)} maxLength={500} placeholder="Damage, expiry, short supply, rate correction…" className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>
     </div>:null}
    </div>;})}
   </div>
   <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf0e9] pt-3"><span className="text-xs">Selected SKU adjustment total <strong>{money(total)}</strong></span><button type="button" disabled={busy==="create"} onClick={()=>void create()} className="rounded-full px-4 py-2 text-xs font-semibold ink-button disabled:opacity-50">{busy==="create"?"Issuing…":"Issue note"}</button></div>
  </details>:null}
 </div>;
}
