import React,{useCallback,useEffect,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {AlertCircle,CheckCircle2,Clock3,FileText,PackageCheck,RefreshCw,Truck} from "lucide-react";

type Org={id:string;name:string};
type PO={id:string;po_number:string;supplier_organization_id:string;buyer_organization_id:string;supplier_name_snapshot:string;buyer_name_snapshot:string};
type Receipt={id:string;grn_number:string;purchase_order_id:string;received_at:string};
type ReceiptLine={id:string;goods_receipt_id:string;purchase_order_item_id:string;quantity_accepted:number;sku_id:string};
type POLine={id:string;product_name_snapshot:string;sku_code_snapshot:string};
type Claim={id:string;claim_number:string;purchase_order_id:string;goods_receipt_id:string;dispatch_id:string;supplier_organization_id:string;buyer_organization_id:string;status:string;reason:string;description:string;evidence_reference:string|null;supplier_response:string|null;tracking_reference:string|null;credit_note_reference:string|null;created_at:string};
type ClaimLine={id:string;claim_id:string;receipt_item_id:string;purchase_order_item_id:string;sku_id:string;return_quantity:number;line_reason:string|null};
type Event={id:string;claim_id:string;from_status:string|null;to_status:string;note:string|null;created_at:string};
type DraftLine={receipt_item_id:string;quantity:string;reason:string};
const field="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm outline-none focus:border-[#315e45]";
const statusLabel=(s:string)=>s.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
const dateLabel=(s:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(s));

export function SupplierReturnClaims({mode,orgs}:{mode:"supplier"|"retailer";orgs:Org[]}){
 const {user}=useOptionalSupabaseAuth();
 const [claims,setClaims]=useState<Claim[]>([]);
 const [claimLines,setClaimLines]=useState<ClaimLine[]>([]);
 const [events,setEvents]=useState<Event[]>([]);
 const [pos,setPos]=useState<PO[]>([]);
 const [receipts,setReceipts]=useState<Receipt[]>([]);
 const [receiptLines,setReceiptLines]=useState<ReceiptLine[]>([]);
 const [poLines,setPoLines]=useState<POLine[]>([]);
 const [receiptId,setReceiptId]=useState("");
 const [reason,setReason]=useState("damage");
 const [description,setDescription]=useState("");
 const [evidence,setEvidence]=useState("");
 const [draft,setDraft]=useState<DraftLine>({receipt_item_id:"",quantity:"",reason:""});
 const [notes,setNotes]=useState<Record<string,string>>({});
 const [tracking,setTracking]=useState<Record<string,string>>({});
 const [creditRefs,setCreditRefs]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState<string|null>(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");

 const load=useCallback(async()=>{
  if(!user||!orgs.length){setClaims([]);setClaimLines([]);setEvents([]);setPos([]);setReceipts([]);setReceiptLines([]);setPoLines([]);return;}
  try{
   const db=getSupabaseClient();const ids=orgs.map(o=>o.id);const scope=mode==="supplier"?"supplier_organization_id":"buyer_organization_id";
   const [cr,pr]=await Promise.all([
    db.from("supplier_return_claims").select("*").in(scope,ids).order("created_at",{ascending:false}).limit(200),
    db.from("purchase_orders").select("id,po_number,supplier_organization_id,buyer_organization_id,supplier_name_snapshot,buyer_name_snapshot").or("supplier_organization_id.in.("+ids.join(",")+"),buyer_organization_id.in.("+ids.join(",")+")").limit(300)
   ]);
   if(cr.error)throw cr.error;if(pr.error)throw pr.error;
   const claimRows=(cr.data??[]) as Claim[];const poRows=(pr.data??[]) as PO[];
   setClaims(claimRows);setPos(poRows);
   const claimIds=claimRows.map(c=>c.id);const poIds=poRows.map(p=>p.id);
   const [li,ev,gr]=await Promise.all([
    claimIds.length?db.from("supplier_return_claim_items").select("*").in("claim_id",claimIds):Promise.resolve({data:[],error:null}),
    claimIds.length?db.from("supplier_return_claim_events").select("*").in("claim_id",claimIds).order("created_at",{ascending:true}):Promise.resolve({data:[],error:null}),
    mode==="retailer"&&poIds.length?db.from("purchase_goods_receipts").select("id,grn_number,purchase_order_id,received_at").in("purchase_order_id",poIds).order("received_at",{ascending:false}):Promise.resolve({data:[],error:null})
   ]);
   if(li.error)throw li.error;if(ev.error)throw ev.error;if(gr.error)throw gr.error;
   const lineRows=(li.data??[]) as ClaimLine[];setClaimLines(lineRows);setEvents((ev.data??[]) as Event[]);
   const receiptRows=(gr.data??[]) as Receipt[];setReceipts(receiptRows);
   const receiptIds=receiptRows.map(r=>r.id);const linePoIds=Array.from(new Set(lineRows.map(l=>l.purchase_order_item_id)));
   const rl=receiptIds.length?await db.from("purchase_goods_receipt_items").select("id,goods_receipt_id,purchase_order_item_id,quantity_accepted,sku_id").in("goods_receipt_id",receiptIds):{data:[],error:null};
   if(rl.error)throw rl.error;
   const receiptLineRows=(rl.data??[]) as ReceiptLine[];
   const allPoLineIds=Array.from(new Set(linePoIds.concat(receiptLineRows.map(l=>l.purchase_order_item_id))));
   const pl=allPoLineIds.length?await db.from("purchase_order_items").select("id,product_name_snapshot,sku_code_snapshot").in("id",allPoLineIds):{data:[],error:null};
   if(pl.error)throw pl.error;
   setReceiptLines(receiptLineRows);setPoLines((pl.data??[]) as POLine[]);
   if(!receiptId&&receiptRows[0])setReceiptId(receiptRows[0].id);
   setError("");
  }catch(e){setError(e instanceof Error?e.message:"Return claims could not be loaded.");}
 },[user,orgs,mode]);
 useEffect(()=>{void load();},[load]);

 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy("create");setError("");setNotice("");
  try{
   if(!receiptId||!draft.receipt_item_id||!Number(draft.quantity)||Number(draft.quantity)<=0)throw new Error("Choose a GRN line and enter a valid return quantity.");
   const {data,error:e}=await getSupabaseClient().rpc("create_lokli_supplier_return_claim",{
    p_goods_receipt_id:receiptId,p_reason:reason,p_description:description.trim(),p_evidence_reference:evidence.trim()||null,
    p_items:[{receipt_item_id:draft.receipt_item_id,quantity:Number(draft.quantity),reason:draft.reason.trim()||null}]
   });
   if(e)throw e;
   setNotice("Return claim "+String(data??"")+" submitted.");setDescription("");setEvidence("");setDraft({receipt_item_id:"",quantity:"",reason:""});await load();
  }catch(e){setError(e instanceof Error?e.message:"Return claim could not be submitted.");}
  finally{setBusy(null);}
 };
 const respond=async(c:Claim,action:string)=>{
  setBusy(c.id);setError("");setNotice("");
  try{
   const {error:e}=await getSupabaseClient().rpc("respond_lokli_supplier_return_claim",{
    p_claim_id:c.id,p_action:action,p_note:notes[c.id]||null,p_tracking_reference:tracking[c.id]||null,p_credit_note_reference:creditRefs[c.id]||null
   });
   if(e)throw e;setNotice("Claim "+c.claim_number+" updated.");await load();
  }catch(e){setError(e instanceof Error?e.message:"Supplier response could not be saved.");}
  finally{setBusy(null);}
 };
 const close=async(c:Claim)=>{
  setBusy(c.id);setError("");setNotice("");
  try{const {error:e}=await getSupabaseClient().rpc("close_lokli_supplier_return_claim",{p_claim_id:c.id,p_note:notes[c.id]||null});if(e)throw e;setNotice("Claim "+c.claim_number+" closed.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Claim could not be closed.");}
  finally{setBusy(null);}
 };
 const lineName=(id:string)=>{const line=poLines.find(x=>x.id===id);return line?line.product_name_snapshot+" · "+line.sku_code_snapshot:"SKU item";};
 const claimPO=(c:Claim)=>pos.find(p=>p.id===c.purchase_order_id);
 const availableReceiptLines=receiptLines.filter(l=>l.goods_receipt_id===receiptId);
 const claimActionButtons=(c:Claim)=>{
  const actions:string[]=c.status==="submitted"?["acknowledge","approve","reject","schedule_collection"]:c.status==="acknowledged"?["approve","reject","schedule_collection"]:["approved","collection_pending"].includes(c.status)?["mark_received"]:c.status==="received"?["request_credit"]:c.status==="credit_pending"?["mark_credited"]:[];
  return actions;
 };
 return <section className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5" aria-labelledby="supplier-return-claims-title">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d836f]">After-sales operations</p><h2 id="supplier-return-claims-title" className="mt-1 text-lg font-semibold">Returns &amp; Claims</h2><p className="mt-1 text-xs text-[#68756b]">GRN-linked product returns, supplier responses, collection tracking and credit-note closure.</p></div><button type="button" onClick={()=>void load()} className="rounded-full border border-[#d9ddd3] px-3 py-2 text-xs font-semibold"><RefreshCw className="mr-1 inline h-3.5 w-3.5"/>Refresh</button></div>
  {error?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700"><AlertCircle className="mr-1 inline h-4 w-4"/>{error}</p>:null}
  {notice?<p role="status" className="mt-3 rounded-lg bg-green-50 p-3 text-xs text-green-800"><CheckCircle2 className="mr-1 inline h-4 w-4"/>{notice}</p>:null}
  {mode==="retailer"?<form onSubmit={submit} className="mt-4 rounded-xl bg-[#f7f8f4] p-3 sm:p-4">
   <h3 className="text-sm font-semibold">Raise a return / product claim</h3>
   <div className="mt-3 grid gap-3 sm:grid-cols-2">
    <label className="text-xs font-semibold">Goods receipt (GRN)<select required value={receiptId} onChange={e=>{setReceiptId(e.target.value);setDraft({receipt_item_id:"",quantity:"",reason:""});}} className={field}><option value="">Select received GRN</option>{receipts.map(r=><option key={r.id} value={r.id}>{r.grn_number} · {dateLabel(r.received_at)}</option>)}</select></label>
    <label className="text-xs font-semibold">Reason<select value={reason} onChange={e=>setReason(e.target.value)} className={field}><option value="damage">Damaged goods</option><option value="shortage">Shortage</option><option value="wrong_item">Wrong item</option><option value="expired">Expired / near expiry</option><option value="quality_issue">Quality issue</option><option value="invoice_discrepancy">Invoice discrepancy</option><option value="other">Other</option></select></label>
    <label className="text-xs font-semibold sm:col-span-2">GRN item<select required value={draft.receipt_item_id} onChange={e=>setDraft(v=>({...v,receipt_item_id:e.target.value}))} className={field}><option value="">Select a received item</option>{availableReceiptLines.map(l=><option key={l.id} value={l.id}>{lineName(l.purchase_order_item_id)} · Accepted {Number(l.quantity_accepted)}</option>)}</select></label>
    <label className="text-xs font-semibold">Return quantity<input type="number" min="0.001" step="0.001" value={draft.quantity} onChange={e=>setDraft(v=>({...v,quantity:e.target.value}))} className={field} placeholder="Quantity"/></label>
    <label className="text-xs font-semibold">Line note (optional)<input maxLength={500} value={draft.reason} onChange={e=>setDraft(v=>({...v,reason:e.target.value}))} className={field} placeholder="Specific item issue"/></label>
    <label className="text-xs font-semibold sm:col-span-2">Description<textarea required minLength={3} maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)} className={field} rows={2} placeholder="Describe the issue and requested resolution."/></label>
    <label className="text-xs font-semibold sm:col-span-2">Evidence reference (optional)<input value={evidence} onChange={e=>setEvidence(e.target.value)} className={field} placeholder="Optional document / photo reference"/></label>
   </div>
   <button disabled={busy==="create"||!receipts.length} className="mt-3 rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{busy==="create"?"Submitting…":"Submit return claim"}</button>
  </form>:null}
  <div className="mt-4 space-y-3">
   {!claims.length?<div className="rounded-xl border border-dashed border-[#d9ddd3] p-5 text-center text-xs text-[#68756b]">No return claims found for this organisation yet.</div>:claims.map(c=>{
    const po=claimPO(c);const items=claimLines.filter(l=>l.claim_id===c.id);const history=events.filter(v=>v.claim_id===c.id);const actions=mode==="supplier"?claimActionButtons(c):[];
    return <article key={c.id} className="rounded-xl border border-[#e1e6de] p-3 sm:p-4">
     <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d836f]">{c.claim_number} · {po?.po_number||"Purchase order"}</p><h3 className="mt-1 text-sm font-semibold">{mode==="supplier"?(po?.buyer_name_snapshot||"Retailer"):(po?.supplier_name_snapshot||"Supplier")}</h3><p className="mt-1 text-[10px] text-[#68756b]">{statusLabel(c.reason)} · Raised {dateLabel(c.created_at)}</p></div><span className="rounded-full bg-[#f1f5ed] px-3 py-1.5 text-[10px] font-semibold">{statusLabel(c.status)}</span></div>
     <p className="mt-2 text-xs">{c.description}</p>
     {c.evidence_reference?<p className="mt-1 break-all text-[10px] text-[#55725b]"><FileText className="mr-1 inline h-3.5 w-3.5"/>{c.evidence_reference}</p>:null}
     <div className="mt-3 space-y-1 border-t border-[#edf0e9] pt-2">{items.map(l=><div key={l.id} className="flex flex-wrap justify-between gap-2 text-xs"><span>{lineName(l.purchase_order_item_id)}{l.line_reason?" · "+l.line_reason:""}</span><strong>Return qty {Number(l.return_quantity)}</strong></div>)}</div>
     {c.supplier_response?<p className="mt-2 rounded-lg bg-[#f7f8f4] p-2 text-xs">Supplier response: {c.supplier_response}</p>:null}
     {c.tracking_reference?<p className="mt-1 text-[10px] text-[#68756b]"><Truck className="mr-1 inline h-3.5 w-3.5"/>Tracking: {c.tracking_reference}</p>:null}
     {c.credit_note_reference?<p className="mt-1 text-[10px] text-[#68756b]">Credit note: {c.credit_note_reference}</p>:null}
     {mode==="supplier"&&actions.length?<div className="mt-3 rounded-lg bg-[#f7f8f4] p-3"><label className="block text-[10px] font-semibold">Response note<input value={notes[c.id]??""} onChange={e=>setNotes(v=>({...v,[c.id]:e.target.value}))} className={field} placeholder="Optional response"/></label>{actions.includes("schedule_collection")?<label className="mt-2 block text-[10px] font-semibold">Collection / LR tracking<input value={tracking[c.id]??""} onChange={e=>setTracking(v=>({...v,[c.id]:e.target.value}))} className={field} placeholder="Tracking reference"/></label>:null}{actions.includes("mark_credited")?<label className="mt-2 block text-[10px] font-semibold">Credit note reference<input required value={creditRefs[c.id]??""} onChange={e=>setCreditRefs(v=>({...v,[c.id]:e.target.value}))} className={field} placeholder="Credit note number"/></label>:null}<div className="mt-3 flex flex-wrap gap-2">{actions.map(action=><button key={action} type="button" disabled={busy===c.id||action==="mark_credited"&&!creditRefs[c.id]?.trim()} onClick={()=>void respond(c,action)} className="rounded-full border border-[#cbd8c8] bg-white px-3 py-2 text-[10px] font-semibold disabled:opacity-50">{busy===c.id?"Saving…":statusLabel(action)}</button>)}</div></div>:null}
     {mode==="retailer"&&["credited","rejected"].includes(c.status)?<button type="button" disabled={busy===c.id} onClick={()=>void close(c)} className="mt-3 rounded-full border border-[#cbd8c8] px-3 py-2 text-[10px] font-semibold disabled:opacity-50">{busy===c.id?"Closing…":"Confirm & close claim"}</button>:null}
     <details className="mt-3"><summary className="cursor-pointer text-[10px] font-semibold text-[#55725b]"><Clock3 className="mr-1 inline h-3.5 w-3.5"/>Status history ({history.length})</summary><div className="mt-2 space-y-2">{history.map(v=><p key={v.id} className="text-[10px] text-[#68756b]"><PackageCheck className="mr-1 inline h-3.5 w-3.5"/>{v.from_status?statusLabel(v.from_status)+" → ":""}{statusLabel(v.to_status)} · {dateLabel(v.created_at)}{v.note?" · "+v.note:""}</p>)}</div></details>
    </article>;
   })}
  </div>
 </section>;
}
