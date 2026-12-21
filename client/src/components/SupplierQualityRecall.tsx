import React,{useCallback,useEffect,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {AlertTriangle,CheckCircle2,RefreshCw,ShieldCheck} from "lucide-react";

type Org={id:string;name:string};
type PO={id:string;po_number:string;supplier_organization_id:string;buyer_organization_id:string;supplier_name_snapshot:string;buyer_name_snapshot:string};
type GRN={id:string;grn_number:string;purchase_order_id:string;received_at:string};
type GRNLine={id:string;goods_receipt_id:string;purchase_order_item_id:string;quantity_received:number;sku_id:string};
type POLine={id:string;product_name_snapshot:string;sku_code_snapshot:string};
type SKU={id:string;sku_code:string;products?:{title?:string}|{title?:string}[]};
type Quality={id:string;purchase_order_id:string;check_type:string;outcome:string;checked_quantity:number;passed_quantity:number;failed_quantity:number;findings:string;created_at:string;checked_by_organization_type:string};
type Recall={id:string;recall_number:string;sku_id:string;batch_number:string;severity:string;status:string;reason:string;description:string;created_at:string};
type RecallLot={id:string;recall_id:string;source_type:string;organization_id:string;organization_type:string;location_label:string|null;quantity_at_issue:number;status:string;response_note:string|null};
const field="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2 text-sm outline-none focus:border-[#315e45]";
const label=(s:string)=>s.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
const dateText=(s:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(s));
const productName=(sku?:SKU)=>{const p=Array.isArray(sku?.products)?sku?.products[0]:sku?.products;return p?.title||sku?.sku_code||"Catalogue SKU";};

export function SupplierQualityRecall({mode,orgs}:{mode:"supplier"|"retailer";orgs:Org[]}){
 const {user}=useOptionalSupabaseAuth();
 const [pos,setPos]=useState<PO[]>([]);const [grns,setGrns]=useState<GRN[]>([]);const [grnLines,setGrnLines]=useState<GRNLine[]>([]);
 const [poLines,setPoLines]=useState<POLine[]>([]);const [skus,setSkus]=useState<SKU[]>([]);
 const [quality,setQuality]=useState<Quality[]>([]);const [recalls,setRecalls]=useState<Recall[]>([]);const [lots,setLots]=useState<RecallLot[]>([]);
 const [grnLineId,setGrnLineId]=useState("");const [qualityOrgId,setQualityOrgId]=useState(orgs[0]?.id??"");const [checkType,setCheckType]=useState("visual");const [outcome,setOutcome]=useState("pass");
 const [checkedQty,setCheckedQty]=useState("");const [passedQty,setPassedQty]=useState("");const [failedQty,setFailedQty]=useState("");
 const [findings,setFindings]=useState("");const [qualityEvidence,setQualityEvidence]=useState("");const [recallEvidence,setRecallEvidence]=useState("");
 const [recallOrg,setRecallOrg]=useState(orgs[0]?.id??"");const [skuId,setSkuId]=useState("");const [batch,setBatch]=useState("");
 const [severity,setSeverity]=useState("medium");const [recallReason,setRecallReason]=useState("quality_defect");const [recallDescription,setRecallDescription]=useState("");
 const [lotNotes,setLotNotes]=useState<Record<string,string>>({});const [busy,setBusy]=useState<string|null>(null);const [error,setError]=useState("");const [notice,setNotice]=useState("");

 const load=useCallback(async()=>{
  if(!user||!orgs.length){setPos([]);setGrns([]);setGrnLines([]);setPoLines([]);setSkus([]);setQuality([]);setRecalls([]);setLots([]);return;}
  try{
   const db=getSupabaseClient();const ids=orgs.map(o=>o.id);const scope=mode==="supplier"?"supplier_organization_id":"buyer_organization_id";
   const [pr,qr,kr]=await Promise.all([
    db.from("purchase_orders").select("id,po_number,supplier_organization_id,buyer_organization_id,supplier_name_snapshot,buyer_name_snapshot").in(scope,ids).order("created_at",{ascending:false}).limit(300),
    db.from("supplier_grn_quality_checks").select("*").in(scope,ids).order("created_at",{ascending:false}).limit(200),
    db.from("product_skus").select("id,sku_code,products(title)").eq("status","active").limit(1000)
   ]);
   if(pr.error)throw pr.error;if(qr.error)throw qr.error;if(kr.error)throw kr.error;
   const poRows=(pr.data??[]) as PO[];setPos(poRows);setQuality((qr.data??[]) as Quality[]);setSkus((kr.data??[]) as SKU[]);
   const poIds=poRows.map(p=>p.id);
   const gr=poIds.length?await db.from("purchase_goods_receipts").select("id,grn_number,purchase_order_id,received_at").in("purchase_order_id",poIds).order("received_at",{ascending:false}):{data:[],error:null};
   if(gr.error)throw gr.error;const grRows=(gr.data??[]) as GRN[];setGrns(grRows);
   const grIds=grRows.map(g=>g.id);
   const gl=grIds.length?await db.from("purchase_goods_receipt_items").select("id,goods_receipt_id,purchase_order_item_id,quantity_received,sku_id").in("goods_receipt_id",grIds):{data:[],error:null};
   if(gl.error)throw gl.error;const grLineRows=(gl.data??[]) as GRNLine[];setGrnLines(grLineRows);
   const poItemIds=Array.from(new Set(grLineRows.map(l=>l.purchase_order_item_id)));
   const pl=poItemIds.length?await db.from("purchase_order_items").select("id,product_name_snapshot,sku_code_snapshot").in("id",poItemIds):{data:[],error:null};
   if(pl.error)throw pl.error;setPoLines((pl.data??[]) as POLine[]);
   let recallRows:Recall[]=[];
   if(mode==="supplier"){
    const rr=await db.from("supplier_product_recalls").select("*").in("supplier_organization_id",ids).order("created_at",{ascending:false}).limit(200);
    if(rr.error)throw rr.error;recallRows=(rr.data??[]) as Recall[];
   }else{
    const lr=await db.from("supplier_product_recall_lots").select("id,recall_id,source_type,organization_id,organization_type,location_label,quantity_at_issue,status,response_note").in("organization_id",ids).order("created_at",{ascending:false}).limit(500);
    if(lr.error)throw lr.error;const lotRows=(lr.data??[]) as RecallLot[];setLots(lotRows);
    const recallIds=Array.from(new Set(lotRows.map(l=>l.recall_id)));
    if(recallIds.length){const rr=await db.from("supplier_product_recalls").select("*").in("id",recallIds).order("created_at",{ascending:false});if(rr.error)throw rr.error;recallRows=(rr.data??[]) as Recall[];}
   }
   setRecalls(recallRows);
   if(mode==="supplier"&&recallRows.length){
    const lr=await db.from("supplier_product_recall_lots").select("id,recall_id,source_type,organization_id,organization_type,location_label,quantity_at_issue,status,response_note").in("recall_id",recallRows.map(r=>r.id)).order("created_at",{ascending:false});
    if(lr.error)throw lr.error;setLots((lr.data??[]) as RecallLot[]);
   }else if(mode==="supplier")setLots([]);
   setError("");
  }catch(e){setError(e instanceof Error?e.message:"Quality and recall records could not be loaded.");}
 },[user,orgs,mode]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{if(!grnLineId&&grnLines[0])setGrnLineId(grnLines[0].id);},[grnLineId,grnLines]);
 useEffect(()=>{if(!qualityOrgId&&orgs[0])setQualityOrgId(orgs[0].id);if(!recallOrg&&orgs[0])setRecallOrg(orgs[0].id);if(!skuId&&skus[0])setSkuId(skus[0].id);},[qualityOrgId,recallOrg,skuId,orgs,skus]);

 const saveQuality=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy("quality");setError("");setNotice("");
  try{
   const {error:e}=await getSupabaseClient().rpc("record_lokli_supplier_grn_quality_check",{
    p_goods_receipt_item_id:grnLineId,p_actor_organization_id:qualityOrgId,p_check_type:checkType,p_outcome:outcome,p_checked_quantity:Number(checkedQty),
    p_passed_quantity:Number(passedQty||(outcome==="pass"?checkedQty:0)),p_failed_quantity:Number(failedQty||0),p_findings:findings.trim(),p_evidence_reference:qualityEvidence.trim()||null
   });
   if(e)throw e;setNotice("GRN quality check recorded.");setFindings("");setQualityEvidence("");setCheckedQty("");setPassedQty("");setFailedQty("");await load();
  }catch(e){setError(e instanceof Error?e.message:"Quality check could not be saved.");}
  finally{setBusy(null);}
 };
 const createRecall=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy("recall");setError("");setNotice("");
  try{
   const {data,error:e}=await getSupabaseClient().rpc("create_lokli_supplier_product_recall",{
    p_supplier_organization_id:recallOrg,p_sku_id:skuId,p_batch_number:batch.trim(),p_severity:severity,p_reason:recallReason,
    p_description:recallDescription.trim(),p_evidence_reference:recallEvidence.trim()||null
   });
   if(e)throw e;setNotice("Recall created: "+String(data??""));setBatch("");setRecallDescription("");setRecallEvidence("");await load();
  }catch(e){setError(e instanceof Error?e.message:"Product recall could not be created.");}
  finally{setBusy(null);}
 };
 const respondLot=async(l:RecallLot,action:string)=>{
  setBusy(l.id);setError("");setNotice("");
  try{const {error:e}=await getSupabaseClient().rpc("respond_lokli_supplier_recall_lot",{p_lot_id:l.id,p_action:action,p_note:lotNotes[l.id]||null});if(e)throw e;setNotice("Affected lot updated.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Recall lot response could not be saved.");}
  finally{setBusy(null);}
 };
 const updateRecall=async(r:Recall,action:string)=>{
  setBusy(r.id);setError("");setNotice("");
  try{const {error:e}=await getSupabaseClient().rpc("update_lokli_supplier_recall_status",{p_recall_id:r.id,p_action:action});if(e)throw e;setNotice("Recall status updated.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Recall status could not be updated.");}
  finally{setBusy(null);}
 };
 const lineLabel=(l:GRNLine)=>{const po=poLines.find(x=>x.id===l.purchase_order_item_id);const gr=grns.find(x=>x.id===l.goods_receipt_id);return (po?.product_name_snapshot||"SKU")+" · "+(po?.sku_code_snapshot||"")+" · "+(gr?.grn_number||"GRN")+" · received "+Number(l.quantity_received);};
 const recallById=(id:string)=>recalls.find(r=>r.id===id);
 const ownedLots=(r:Recall)=>lots.filter(l=>l.recall_id===r.id);
 const ownLot=(l:RecallLot)=>orgs.some(o=>o.id===l.organization_id);
 return <section className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5" aria-labelledby="supplier-quality-recall-title">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d836f]">Traceability &amp; compliance</p><h2 id="supplier-quality-recall-title" className="mt-1 text-lg font-semibold">Quality &amp; Batch Recall</h2><p className="mt-1 text-xs text-[#68756b]">GRN inspection records and supplier batch recalls with affected warehouse and retailer stock visibility.</p></div><button type="button" onClick={()=>void load()} className="rounded-full border border-[#d9ddd3] px-3 py-2 text-xs font-semibold"><RefreshCw className="mr-1 inline h-3.5 w-3.5"/>Refresh</button></div>
  {error?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700"><AlertTriangle className="mr-1 inline h-4 w-4"/>{error}</p>:null}
  {notice?<p role="status" className="mt-3 rounded-lg bg-green-50 p-3 text-xs text-green-800"><CheckCircle2 className="mr-1 inline h-4 w-4"/>{notice}</p>:null}
  <form onSubmit={saveQuality} className="mt-4 rounded-xl bg-[#f7f8f4] p-3 sm:p-4">
   <h3 className="text-sm font-semibold">Record GRN quality inspection</h3>
   <div className="mt-3 grid gap-3 sm:grid-cols-2">
    <label className="text-xs font-semibold">Workspace organisation<select required value={qualityOrgId} onChange={e=>setQualityOrgId(e.target.value)} className={field}>{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
    <label className="text-xs font-semibold sm:col-span-2">GRN item<select required value={grnLineId} onChange={e=>setGrnLineId(e.target.value)} className={field}><option value="">Select GRN item</option>{grnLines.map(l=><option key={l.id} value={l.id}>{lineLabel(l)}</option>)}</select></label>
    <label className="text-xs font-semibold">Inspection type<select value={checkType} onChange={e=>setCheckType(e.target.value)} className={field}><option value="visual">Visual</option><option value="quantity">Quantity</option><option value="temperature">Temperature</option><option value="expiry">Expiry / shelf life</option><option value="packaging">Packaging</option><option value="documents">Documents</option><option value="lab_test">Lab test</option><option value="other">Other</option></select></label>
    <label className="text-xs font-semibold">Outcome<select value={outcome} onChange={e=>setOutcome(e.target.value)} className={field}><option value="pass">Pass</option><option value="hold">Hold / review</option><option value="fail">Fail</option></select></label>
    <label className="text-xs font-semibold">Checked quantity<input required type="number" min="0.001" step="0.001" value={checkedQty} onChange={e=>setCheckedQty(e.target.value)} className={field}/></label>
    <label className="text-xs font-semibold">Passed quantity<input type="number" min="0" step="0.001" value={passedQty} onChange={e=>setPassedQty(e.target.value)} className={field}/></label>
    <label className="text-xs font-semibold">Failed quantity<input type="number" min="0" step="0.001" value={failedQty} onChange={e=>setFailedQty(e.target.value)} className={field}/></label>
    <label className="text-xs font-semibold">Findings<textarea required minLength={3} maxLength={2000} rows={2} value={findings} onChange={e=>setFindings(e.target.value)} className={field} placeholder="Inspection findings and observations"/></label>
    <label className="text-xs font-semibold sm:col-span-2">Evidence reference (optional)<input value={qualityEvidence} onChange={e=>setQualityEvidence(e.target.value)} className={field} placeholder="Optional photo / document reference"/></label>
   </div>
   <button disabled={busy==="quality"||!grnLines.length||!qualityOrgId} className="mt-3 rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{busy==="quality"?"Saving…":"Save quality check"}</button>
  </form>
  <div className="mt-4"><h3 className="text-sm font-semibold">Quality inspection history</h3>{!quality.length?<p className="mt-2 rounded-lg border border-dashed border-[#d9ddd3] p-4 text-center text-xs text-[#68756b]">No GRN quality checks recorded yet.</p>:<div className="mt-2 space-y-2">{quality.map(q=><article key={q.id} className="rounded-lg border border-[#e1e6de] p-3"><div className="flex flex-wrap justify-between gap-2"><p className="text-xs font-semibold">{label(q.check_type)} · {label(q.outcome)}</p><span className="text-[10px] text-[#68756b]">{dateText(q.created_at)}</span></div><p className="mt-1 text-xs">{q.findings}</p><p className="mt-1 text-[10px] text-[#68756b]">Checked {Number(q.checked_quantity)} · Passed {Number(q.passed_quantity)} · Failed {Number(q.failed_quantity)} · By {label(q.checked_by_organization_type)}</p></article>)}</div>}</div>
  {mode==="supplier"?<form onSubmit={createRecall} className="mt-5 rounded-xl bg-[#fff9ef] p-3 sm:p-4">
   <h3 className="text-sm font-semibold"><ShieldCheck className="mr-1 inline h-4 w-4"/>Issue a batch recall</h3>
   <div className="mt-3 grid gap-3 sm:grid-cols-2">
    <label className="text-xs font-semibold">Supplier organisation<select value={recallOrg} onChange={e=>setRecallOrg(e.target.value)} className={field}>{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
    <label className="text-xs font-semibold">Product / SKU<select required value={skuId} onChange={e=>setSkuId(e.target.value)} className={field}><option value="">Select SKU</option>{skus.map(s=><option key={s.id} value={s.id}>{productName(s)} · {s.sku_code}</option>)}</select></label>
    <label className="text-xs font-semibold">Batch number<input required maxLength={100} value={batch} onChange={e=>setBatch(e.target.value)} className={field}/></label>
    <label className="text-xs font-semibold">Severity<select value={severity} onChange={e=>setSeverity(e.target.value)} className={field}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select></label>
    <label className="text-xs font-semibold">Recall reason<select value={recallReason} onChange={e=>setRecallReason(e.target.value)} className={field}><option value="quality_defect">Quality defect</option><option value="contamination_risk">Contamination risk</option><option value="lab_failure">Lab failure</option><option value="label_error">Label error</option><option value="expiry_error">Expiry / date error</option><option value="regulatory_notice">Regulatory notice</option><option value="other">Other</option></select></label>
    <label className="text-xs font-semibold">Description<textarea required minLength={3} maxLength={2000} rows={2} value={recallDescription} onChange={e=>setRecallDescription(e.target.value)} className={field}/></label>
    <label className="text-xs font-semibold sm:col-span-2">Evidence reference (optional)<input value={recallEvidence} onChange={e=>setRecallEvidence(e.target.value)} className={field}/></label>
   </div>
   <p className="mt-2 text-[10px] text-[#79664b]">Recall identifies supplier warehouse lots and retailer inventory batches from matching PO / GRN provenance. Active recalled batches are automatically excluded from customer availability, cart updates, reservations, POS sales and supplier dispatch. Returned or explicitly cleared lots can become eligible again; investigate and resolve only after affected lots are handled.</p>
   <button disabled={busy==="recall"||!skuId||!recallOrg} className="mt-3 rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{busy==="recall"?"Creating…":"Create batch recall"}</button>
  </form>:null}
  <div className="mt-5"><h3 className="text-sm font-semibold">Recall register &amp; affected lots</h3>{!recalls.length?<p className="mt-2 rounded-lg border border-dashed border-[#d9ddd3] p-4 text-center text-xs text-[#68756b]">No batch recalls found for this organisation.</p>:<div className="mt-2 space-y-3">{recalls.map(r=>{const related=ownedLots(r);return <article key={r.id} className="rounded-xl border border-[#e1e6de] p-3 sm:p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d836f]">{r.recall_number} · Batch {r.batch_number}</p><h4 className="mt-1 text-sm font-semibold">{label(r.reason)} · {label(r.severity)} severity</h4><p className="mt-1 text-xs">{r.description}</p><p className="mt-1 text-[10px] text-[#68756b]">Issued {dateText(r.created_at)}</p></div><span className="rounded-full bg-[#f1f5ed] px-3 py-1.5 text-[10px] font-semibold">{label(r.status)}</span></div>
   {mode==="supplier"&&r.status!=="closed"?<div className="mt-3 flex flex-wrap gap-2">{r.status==="issued"?<button type="button" disabled={busy===r.id} onClick={()=>void updateRecall(r,"investigate")} className="rounded-full border border-[#cbd8c8] px-3 py-2 text-[10px] font-semibold">Start investigation</button>:null}{["issued","investigating"].includes(r.status)?<button type="button" disabled={busy===r.id} onClick={()=>void updateRecall(r,"resolve")} className="rounded-full border border-[#cbd8c8] px-3 py-2 text-[10px] font-semibold">Mark resolved</button>:null}{r.status==="resolved"&&related.every(l=>["returned","cleared"].includes(l.status))?<button type="button" disabled={busy===r.id} onClick={()=>void updateRecall(r,"close")} className="rounded-full border border-[#cbd8c8] px-3 py-2 text-[10px] font-semibold">Close recall</button>:null}</div>:null}
   <div className="mt-3 space-y-2">{related.map(l=><div key={l.id} className="rounded-lg bg-[#f7f8f4] p-3"><div className="flex flex-wrap justify-between gap-2"><p className="text-xs font-semibold">{l.location_label||l.source_type.replaceAll("_"," ")} · {label(l.source_type)}</p><span className="text-[10px] font-semibold">{label(l.status)}</span></div><p className="mt-1 text-[10px] text-[#68756b]">Quantity at recall: {Number(l.quantity_at_issue)} · Organisation: {label(l.organization_type)}</p>{l.response_note?<p className="mt-1 text-[10px]">{l.response_note}</p>:null}{ownLot(l)&&!["returned","cleared"].includes(l.status)?<div className="mt-2"><input value={lotNotes[l.id]??""} onChange={e=>setLotNotes(v=>({...v,[l.id]:e.target.value}))} className={field} placeholder="Optional handling note"/><div className="mt-2 flex flex-wrap gap-2">{l.status==="pending"?<button type="button" disabled={busy===l.id} onClick={()=>void respondLot(l,"acknowledge")} className="rounded-full border border-[#cbd8c8] bg-white px-3 py-1.5 text-[10px] font-semibold">Acknowledge</button>:null}{["pending","acknowledged"].includes(l.status)?<button type="button" disabled={busy===l.id} onClick={()=>void respondLot(l,"segregate")} className="rounded-full border border-[#cbd8c8] bg-white px-3 py-1.5 text-[10px] font-semibold">Mark segregated</button>:null}{["pending","acknowledged","segregated"].includes(l.status)?<button type="button" disabled={busy===l.id} onClick={()=>void respondLot(l,"return")} className="rounded-full border border-[#cbd8c8] bg-white px-3 py-1.5 text-[10px] font-semibold">Mark returned</button>:null}{["acknowledged","segregated"].includes(l.status)?<button type="button" disabled={busy===l.id} onClick={()=>void respondLot(l,"clear")} className="rounded-full border border-[#cbd8c8] bg-white px-3 py-1.5 text-[10px] font-semibold">Clear lot</button>:null}</div></div>:null}</div>)}</div>
  </article>;})}</div>}</div>
 </section>;
}
