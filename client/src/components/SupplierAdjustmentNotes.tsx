import React,{useCallback,useEffect,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {FileText,CheckCircle2} from "lucide-react";

type Org={id:string;name:string};
type Invoice={id:string;invoice_number:string;invoice_total_paise:number;paid_amount_paise:number};
type Note={id:string;document_path:string|null;note_type:"credit_note"|"debit_note";note_number:string;note_date:string;reason:string;document_reference:string|null;taxable_amount_paise:number;cgst_paise:number;sgst_paise:number;igst_paise:number;cess_paise:number;round_off_paise:number;total_amount_paise:number;status:string;response_note:string|null;created_at:string};
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
const money=(p:number)=>"₹"+(Number(p||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const paise=(v:string)=>Math.round(Number(v||0)*100);

export function SupplierAdjustmentNotes({mode,invoice,orgs,onUpdated}:{mode:"supplier"|"retailer";invoice:Invoice;orgs:Org[];onUpdated:()=>void}) {
 const {user}=useOptionalSupabaseAuth();
 const [notes,setNotes]=useState<Note[]>([]);\n const [documentUrls,setDocumentUrls]=useState<Record<string,string>>({});\n const [documentFile,setDocumentFile]=useState<File|null>(null);
 const [number,setNumber]=useState("");
 const [date,setDate]=useState(today());
 const [reason,setReason]=useState("");
 const [reference,setReference]=useState("");
 const [taxable,setTaxable]=useState("");
 const [cgst,setCgst]=useState("");
 const [sgst,setSgst]=useState("");
 const [igst,setIgst]=useState("");
 const [cess,setCess]=useState("");
 const [roundOff,setRoundOff]=useState("0");
 const [response,setResponse]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState<string|null>(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const noteType=mode==="supplier"?"credit_note":"debit_note";
 const load=useCallback(async()=>{
  if(!user||!orgs.length){setNotes([]);return;}
  const {data,error:e}=await getSupabaseClient().from("supplier_invoice_adjustment_notes").select("id,document_path,note_type,note_number,note_date,reason,document_reference,taxable_amount_paise,cgst_paise,sgst_paise,igst_paise,cess_paise,round_off_paise,total_amount_paise,status,response_note,created_at").eq("invoice_id",invoice.id).order("created_at",{ascending:false});
  if(e)setError(e.message);else {
   const loaded=(data??[]) as Note[];setNotes(loaded);
   const urls:Record<string,string>={};
   await Promise.all(loaded.filter(n=>n.document_path).map(async n=>{
    const {data:signed}=await getSupabaseClient().storage.from("supplier-adjustment-notes").createSignedUrl(n.document_path!,300);
    if(signed?.signedUrl)urls[n.id]=signed.signedUrl;
   }));
   setDocumentUrls(urls);
  }
 },[user,orgs,invoice.id]);
 useEffect(()=>{void load();},[load]);
 const total=paise(taxable)+paise(cgst)+paise(sgst)+paise(igst)+paise(cess)+paise(roundOff);
 const create=async()=>{
  if(!number.trim()||reason.trim().length<5||total<=0){setError("Note number, reason (minimum 5 characters) and a positive total are required.");return;}
  setBusy("create");setError("");setNotice("");
  const {data:created,error:e}=await getSupabaseClient().rpc("create_lokli_supplier_adjustment_note",{
   p_invoice_id:invoice.id,p_note_type:noteType,p_note_number:number.trim(),p_note_date:date,p_reason:reason.trim(),p_document_reference:reference.trim()||null,
   p_taxable_amount_paise:paise(taxable),p_cgst_paise:paise(cgst),p_sgst_paise:paise(sgst),p_igst_paise:paise(igst),p_cess_paise:paise(cess),p_round_off_paise:paise(roundOff)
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
   setNumber("");setReason("");setReference("");setTaxable("");setCgst("");setSgst("");setIgst("");setCess("");setRoundOff("0");setDocumentFile(null);await load();onUpdated();
  }
  setBusy(null);
 };
 const respond=async(n:Note,accept:boolean)=>{
  setBusy(n.id);setError("");setNotice("");
  const {error:e}=await getSupabaseClient().rpc("respond_lokli_supplier_adjustment_note",{p_note_id:n.id,p_accept:accept,p_response_note:response[n.id]?.trim()||null});
  if(e)setError(e.message);else{setNotice(accept?"Adjustment accepted and applied to the invoice outstanding.":"Adjustment note rejected; invoice balance is unchanged.");await load();onUpdated();}
  setBusy(null);
 };
 const canIssue=mode==="supplier"||mode==="retailer";
 const appliedAdjustments=notes.filter(n=>n.status==="applied").reduce((sum,n)=>sum+Number(n.total_amount_paise||0),0);
 const payable=Math.max(0,Number(invoice.invoice_total_paise)-Number(invoice.paid_amount_paise)-appliedAdjustments);
 return <div className="mt-3 rounded-xl border border-[#e5e8df] bg-[#fbfcf8] p-3">
  <div className="flex items-center gap-2"><FileText className="h-4 w-4 text-[#55725b]"/><div><p className="text-xs font-semibold">Credit note / debit note register</p><p className="text-[10px] text-[#68756b]">Original invoice remains unchanged. Accepted notes create a separate adjustment-ledger entry.</p></div></div>
  {error?<p role="alert" className="mt-2 rounded-lg bg-[#fff1e8] p-2 text-[10px] text-[#9a4934]">{error}</p>:null}
  {notice?<p role="status" className="mt-2 rounded-lg bg-[#edf7ec] p-2 text-[10px] text-[#315e45]">{notice}</p>:null}
  {notes.length>0?<div className="mt-3 space-y-2">{notes.map(n=>{
   const waitingForCurrent= n.status==="issued" && ((n.note_type==="credit_note"&&mode==="retailer")||(n.note_type==="debit_note"&&mode==="supplier"));
   return <div key={n.id} className="rounded-lg border border-[#e5e8df] bg-white p-3 text-xs">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong>{n.note_type==="credit_note"?"Credit note":"Debit note"} · {n.note_number}</strong><span className="rounded-full bg-[#f1f5ed] px-2 py-1 text-[10px] font-semibold">{n.status}</span></div>
    <p className="mt-1 text-[10px] text-[#68756b]">Dated {new Date(n.note_date+"T00:00:00").toLocaleDateString("en-IN")} · {n.reason}</p>
    {n.document_reference?<p className="mt-1 text-[10px] text-[#68756b]">Document reference: {n.document_reference}</p>:null}\n    {documentUrls[n.id]?<a href={documentUrls[n.id]} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-[10px] font-semibold text-[#315e45] underline">View attached document (5-minute secure link)</a>:null}
    <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-4"><span>Taxable: {money(n.taxable_amount_paise)}</span><span>CGST + SGST: {money(Number(n.cgst_paise)+Number(n.sgst_paise))}</span><span>IGST: {money(n.igst_paise)}</span><span>Cess / round-off: {money(Number(n.cess_paise)+Number(n.round_off_paise))}</span></div>
    <p className="mt-2 font-bold">Adjustment: {money(n.total_amount_paise)}</p>
    {n.response_note?<p className="mt-1 text-[10px] text-[#68756b]">Response: {n.response_note}</p>:null}
    {waitingForCurrent?<div className="mt-2 space-y-2"><input value={response[n.id]||""} onChange={e=>setResponse(v=>({...v,[n.id]:e.target.value}))} maxLength={1000} placeholder="Optional acknowledgement / rejection note" className="w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/><div className="flex flex-wrap gap-2"><button type="button" disabled={busy===n.id} onClick={()=>void respond(n,true)} className="rounded-full px-3 py-2 text-[10px] font-semibold ink-button disabled:opacity-50">{busy===n.id?"Saving…":"Accept & apply adjustment"}</button><button type="button" disabled={busy===n.id} onClick={()=>void respond(n,false)} className="rounded-full border border-[#cbd8c8] bg-white px-3 py-2 text-[10px] font-semibold disabled:opacity-50">Reject note</button></div></div>:null}
    {n.status==="applied"?<p className="mt-2 flex items-center gap-1 text-[10px] font-semibold text-[#315e45]"><CheckCircle2 className="h-3.5 w-3.5"/>Applied to supplier invoice outstanding</p>:null}
   </div>;
  })}</div>:<p className="mt-2 text-[10px] text-[#68756b]">No adjustment notes recorded for this invoice.</p>}
  {canIssue&&payable>0?<details className="mt-3 rounded-lg border border-[#e5e8df] bg-white p-3">
   <summary className="cursor-pointer text-xs font-semibold">Issue {noteType==="credit_note"?"supplier credit note":"retailer debit note"}</summary>
   <p className="mt-2 text-[10px] text-[#68756b]">Current outstanding after payments and accepted adjustments: {money(payable)}. Note is applied only after the counterparty accepts it.</p>
   <div className="mt-2 grid grid-cols-2 gap-2">
    <label className="text-[10px] font-semibold">Note number<input value={number} onChange={e=>setNumber(e.target.value)} maxLength={80} className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>
    <label className="text-[10px] font-semibold">Note date<input type="date" max={today()} value={date} onChange={e=>setDate(e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>
    <label className="col-span-2 text-[10px] font-semibold">Reason<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={2000} placeholder="Short supply, damage, expiry, rate / GST correction…" className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>
    <label className="col-span-2 text-[10px] font-semibold">Original document / supplier reference (optional)<input value={reference} onChange={e=>setReference(e.target.value)} maxLength={120} className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>\n    <label className="col-span-2 text-[10px] font-semibold">Attach supporting PDF / image (max 10 MB)<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0]||null;if(f&&(f.size>10*1024*1024||!["application/pdf","image/jpeg","image/png","image/webp"].includes(f.type))){setError("Choose a PDF, JPG, PNG or WebP file up to 10 MB.");setDocumentFile(null);e.target.value="";return;}setError("");setDocumentFile(f);}} className="mt-1 block w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>
    {([[taxable,setTaxable,"Taxable ₹"],[cgst,setCgst,"CGST ₹"],[sgst,setSgst,"SGST ₹"],[igst,setIgst,"IGST ₹"],[cess,setCess,"Cess ₹"],[roundOff,setRoundOff,"Round-off ₹"]] as [string,(v:string)=>void,string][]).map(([v,set,label])=><label key={label} className="text-[10px] font-semibold">{label}<input type="number" step="0.01" value={v} onChange={e=>set(e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] p-2 text-xs"/></label>)}
   </div>
   <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf0e9] pt-3"><span className="text-xs">Note total <strong>{money(total)}</strong></span><button type="button" disabled={busy==="create"} onClick={()=>void create()} className="rounded-full px-4 py-2 text-xs font-semibold ink-button disabled:opacity-50">{busy==="create"?"Issuing…":"Issue note"}</button></div>
  </details>:null}
 </div>;
}
