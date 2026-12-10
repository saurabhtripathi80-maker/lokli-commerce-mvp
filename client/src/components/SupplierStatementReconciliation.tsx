import React,{useCallback,useEffect,useMemo,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";

type Org={id:string;name:string};
type PO={supplier_organization_id:string;buyer_organization_id:string;supplier_name_snapshot:string;buyer_name_snapshot:string};
type StatementRow={invoice_number:string;invoice_date:string;invoice_total_paise:number;paid_amount_paise:number;due_date:string|null};
type Run={id:string;uploader_organization_id:string;counterparty_organization_id:string;statement_period_start:string;statement_period_end:string;statement_file_name:string|null;row_count:number;matched_count:number;variance_count:number;missing_count:number;created_at:string};
type Line={id:string;line_number:number;statement_invoice_number:string;statement_invoice_date:string|null;statement_invoice_total_paise:number;statement_paid_amount_paise:number;statement_due_date:string|null;lokli_invoice_date:string|null;lokli_invoice_total_paise:number|null;lokli_paid_amount_paise:number|null;lokli_due_date:string|null;invoice_total_variance_paise:number|null;paid_amount_variance_paise:number|null;mismatch_fields:string[];match_status:string};

const inr=(p:number)=>"₹"+(Number(p||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
const monthStart=()=>today().slice(0,8)+"01";

function parseCsv(text:string):string[][] {
  const rows:string[][]=[];let row:string[]=[];let cell="";let quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"'){
      if(quoted&&text[i+1]==='"'){cell+='"';i++;}
      else quoted=!quoted;
    }else if(ch===","&&!quoted){row.push(cell);cell="";}
    else if((ch==="\n"||ch==="\r")&&!quoted){
      if(ch==="\r"&&text[i+1]==="\n")i++;
      row.push(cell);cell="";
      if(row.some(v=>v.trim()!==""))rows.push(row);
      row=[];
    }else cell+=ch;
  }
  row.push(cell);if(row.some(v=>v.trim()!==""))rows.push(row);
  return rows;
}

export function SupplierStatementReconciliation({mode,orgs,pos}:{mode:"supplier"|"retailer";orgs:Org[];pos:PO[]}) {
  const uploaderOptions=useMemo(()=>orgs.filter(o=>pos.some(p=>mode==="retailer"?p.buyer_organization_id===o.id:p.supplier_organization_id===o.id)),[orgs,pos,mode]);
  const counterpartyOptions=useMemo(()=>{
    const map=new Map<string,string>();
    for(const p of pos){
      const id=mode==="retailer"?p.supplier_organization_id:p.buyer_organization_id;
      const name=mode==="retailer"?p.supplier_name_snapshot:p.buyer_name_snapshot;
      if(id&&!map.has(id))map.set(id,name||"Trading partner");
    }
    return Array.from(map,([id,name])=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name));
  },[pos,mode]);
  const [uploaderId,setUploaderId]=useState("");
  const [counterpartyId,setCounterpartyId]=useState("");
  const [periodStart,setPeriodStart]=useState(monthStart());
  const [periodEnd,setPeriodEnd]=useState(today());
  const [fileName,setFileName]=useState("");
  const [rows,setRows]=useState<StatementRow[]>([]);
  const [runs,setRuns]=useState<Run[]>([]);
  const [selectedRunId,setSelectedRunId]=useState("");
  const [lines,setLines]=useState<Line[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  useEffect(()=>{
    if(!uploaderOptions.some(x=>x.id===uploaderId))setUploaderId(uploaderOptions[0]?.id||"");
  },[uploaderOptions,uploaderId]);
  useEffect(()=>{
    if(!counterpartyOptions.some(x=>x.id===counterpartyId))setCounterpartyId(counterpartyOptions[0]?.id||"");
  },[counterpartyOptions,counterpartyId]);

  const loadRuns=useCallback(async()=>{
    if(!uploaderOptions.length){setRuns([]);setLines([]);return;}
    const {data,error:e}=await getSupabaseClient().from("purchase_supplier_statement_reconciliations")
      .select("id,uploader_organization_id,counterparty_organization_id,statement_period_start,statement_period_end,statement_file_name,row_count,matched_count,variance_count,missing_count,created_at")
      .in("uploader_organization_id",uploaderOptions.map(x=>x.id)).order("created_at",{ascending:false}).limit(20);
    if(e){setError(e.message);return;}
    const next=(data??[]) as Run[];setRuns(next);
    const chosen=next.find(x=>x.id===selectedRunId)?.id||next[0]?.id||"";
    setSelectedRunId(chosen);
    if(chosen){
      const {data:detail,error:detailError}=await getSupabaseClient().from("purchase_supplier_statement_reconciliation_lines")
        .select("id,line_number,statement_invoice_number,statement_invoice_date,statement_invoice_total_paise,statement_paid_amount_paise,statement_due_date,lokli_invoice_date,lokli_invoice_total_paise,lokli_paid_amount_paise,lokli_due_date,invoice_total_variance_paise,paid_amount_variance_paise,mismatch_fields,match_status")
        .eq("reconciliation_id",chosen).order("line_number");
      if(detailError)setError(detailError.message);else setLines((detail??[]) as Line[]);
    }else setLines([]);
  },[uploaderOptions,selectedRunId]);
  useEffect(()=>{void loadRuns();},[loadRuns]);

  const selectRun=async(id:string)=>{
    setSelectedRunId(id);setLines([]);
    if(!id)return;
    const {data,error:e}=await getSupabaseClient().from("purchase_supplier_statement_reconciliation_lines")
      .select("id,line_number,statement_invoice_number,statement_invoice_date,statement_invoice_total_paise,statement_paid_amount_paise,statement_due_date,lokli_invoice_date,lokli_invoice_total_paise,lokli_paid_amount_paise,lokli_due_date,invoice_total_variance_paise,paid_amount_variance_paise,mismatch_fields,match_status")
      .eq("reconciliation_id",id).order("line_number");
    if(e)setError(e.message);else setLines((data??[]) as Line[]);
  };

  const readFile=async(file?:File)=>{
    if(!file)return;
    setError("");setNotice("");setRows([]);setFileName(file.name);
    try{
      const parsed=parseCsv(await file.text());
      if(parsed.length<2)throw new Error("CSV must contain a header and at least one invoice row.");
      const headers=parsed[0].map((h,i)=>h.replace(/^\uFEFF/,"").trim().toLowerCase());
      const required=["invoice_number","invoice_date","invoice_total_paise","paid_amount_paise"];
      const missing=required.filter(h=>!headers.includes(h));
      if(missing.length)throw new Error("Missing required CSV columns: "+missing.join(", "));
      const ix=(name:string)=>headers.indexOf(name);
      const parsedRows=parsed.slice(1).map((r,i)=>{
        const get=(name:string)=>ix(name)>=0?(r[ix(name)]||"").trim():"";
        const invoiceNumber=get("invoice_number");
        const invoiceDate=get("invoice_date");
        const totalText=get("invoice_total_paise");
        const paidText=get("paid_amount_paise");
        const due=get("due_date");
        if(!invoiceNumber)throw new Error("Row "+(i+2)+": invoice_number is required.");
        if(!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate))throw new Error("Row "+(i+2)+": invoice_date must use YYYY-MM-DD.");
        if(!/^\d+$/.test(totalText)||!/^\d+$/.test(paidText))throw new Error("Row "+(i+2)+": total and paid amounts must be integer paise values.");
        const total=Number(totalText),paid=Number(paidText);
        if(!Number.isSafeInteger(total)||!Number.isSafeInteger(paid)||paid>total)throw new Error("Row "+(i+2)+": invalid or unsafe paise amount.");
        if(due&&!/^\d{4}-\d{2}-\d{2}$/.test(due))throw new Error("Row "+(i+2)+": due_date must use YYYY-MM-DD or be blank.");
        return {invoice_number:invoiceNumber,invoice_date:invoiceDate,invoice_total_paise:total,paid_amount_paise:paid,due_date:due||null};
      });
      if(parsedRows.length>500)throw new Error("A statement upload can contain up to 500 rows.");
      setRows(parsedRows);setNotice(parsedRows.length+" invoice rows ready for reconciliation.");
    }catch(e){setError(e instanceof Error?e.message:"Could not read the CSV file.");}
  };

  const downloadTemplate=()=>{
    const csv="invoice_number,invoice_date,invoice_total_paise,paid_amount_paise,due_date\nINV-001,2026-12-01,1250000,500000,2026-12-31\n";
    const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="lokli-supplier-statement-template.csv";a.click();URL.revokeObjectURL(url);
  };

  const submit=async()=>{
    if(!uploaderId||!counterpartyId){setError("Select both statement-owning organisation and counterparty.");return;}
    if(periodEnd<periodStart){setError("Statement end date cannot be before start date.");return;}
    if(!rows.length){setError("Upload a valid statement CSV first.");return;}
    setBusy(true);setError("");setNotice("");
    const {data,error:e}=await getSupabaseClient().rpc("create_lokli_supplier_statement_reconciliation",{
      p_uploader_organization_id:uploaderId,p_counterparty_organization_id:counterpartyId,
      p_period_start:periodStart,p_period_end:periodEnd,p_statement_file_name:fileName,p_rows:rows
    });
    if(e){setError(e.message);setBusy(false);return;}
    const result=data as {reconciliation_id?:string;row_count?:number;matched_count?:number;variance_count?:number;missing_count?:number};
    setNotice("Statement checked: "+(result.matched_count||0)+" matched, "+(result.variance_count||0)+" variance, "+(result.missing_count||0)+" missing. No invoice or payment balances were changed.");
    setRows([]);setFileName("");
    await loadRuns();
    if(result.reconciliation_id)await selectRun(result.reconciliation_id);
    setBusy(false);
  };

  if(!uploaderOptions.length||!counterpartyOptions.length)return null;
  const selectedRun=runs.find(r=>r.id===selectedRunId);
  return <section className="mb-5 rounded-2xl border border-[#dbe0d7] bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="text-sm font-semibold">Supplier statement reconciliation</h3><p className="mt-1 text-[10px] text-[#68756b]">Compare a supplier or retailer statement with Lokli invoice, payment and due-date records. This is a review-only process; it never auto-adjusts balances.</p></div>
      <button type="button" onClick={downloadTemplate} className="rounded-full border border-[#cbd8c8] px-3 py-2 text-[10px] font-semibold">Download CSV template</button>
    </div>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <label className="text-[10px] font-semibold">Your organisation<select value={uploaderId} onChange={e=>setUploaderId(e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white p-2 text-xs">{uploaderOptions.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <label className="text-[10px] font-semibold">Statement counterparty<select value={counterpartyId} onChange={e=>setCounterpartyId(e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white p-2 text-xs">{counterpartyOptions.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <label className="text-[10px] font-semibold">Statement period start<input type="date" value={periodStart} onChange={e=>setPeriodStart(e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white p-2 text-xs"/></label>
      <label className="text-[10px] font-semibold">Statement period end<input type="date" value={periodEnd} onChange={e=>setPeriodEnd(e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white p-2 text-xs"/></label>
    </div>
    <label className="mt-3 block text-[10px] font-semibold">Upload statement CSV<input type="file" accept=".csv,text/csv" onChange={e=>void readFile(e.target.files?.[0])} className="mt-1 block w-full rounded-lg border border-[#d9ddd3] bg-white p-2 text-xs font-normal"/></label>
    <p className="mt-1 text-[10px] text-[#68756b]">Required columns: invoice_number, invoice_date, invoice_total_paise, paid_amount_paise. Optional: due_date. Amounts are integer paise (₹1 = 100 paise).</p>
    {rows.length>0?<p className="mt-2 text-xs font-semibold">{fileName} · {rows.length} rows ready</p>:null}
    {error?<p role="alert" className="mt-2 rounded-lg bg-[#fff1e8] p-2 text-xs text-[#9a4934]">{error}</p>:null}
    {notice?<p role="status" className="mt-2 rounded-lg bg-[#edf7ec] p-2 text-xs text-[#315e45]">{notice}</p>:null}
    <button type="button" disabled={busy||!rows.length} onClick={()=>void submit()} className="mt-3 rounded-full px-4 py-2 text-xs font-semibold ink-button disabled:opacity-50">{busy?"Reconciling…":"Reconcile statement"}</button>
    {runs.length>0?<div className="mt-4 border-t border-[#edf0e9] pt-3">
      <label className="block text-[10px] font-semibold">Previous reconciliation<select value={selectedRunId} onChange={e=>void selectRun(e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white p-2 text-xs">{runs.map(r=><option key={r.id} value={r.id}>{new Date(r.created_at).toLocaleDateString("en-IN")} · {r.statement_file_name||"Statement"} · {r.matched_count}/{r.row_count} matched</option>)}</select></label>
      {selectedRun?<div className="mt-2 grid grid-cols-3 gap-2 text-[10px]">
        <div className="rounded-lg bg-[#f3f7ef] p-2">Matched<strong className="block text-sm">{selectedRun.matched_count}</strong></div>
        <div className="rounded-lg bg-[#fff7ec] p-2">Variance<strong className="block text-sm">{selectedRun.variance_count}</strong></div>
        <div className="rounded-lg bg-[#fff1e8] p-2">Missing<strong className="block text-sm">{selectedRun.missing_count}</strong></div>
      </div>:null}
      <div className="mt-2 max-h-72 space-y-2 overflow-auto">{lines.map(line=><div key={line.id} className="rounded-lg border border-[#e5e8df] p-2 text-[10px]">
        <div className="flex flex-wrap justify-between gap-2"><strong>#{line.line_number} · {line.statement_invoice_number}</strong><span className={line.match_status==="matched"?"text-[#315e45]":"text-[#9a5a35]"}>{line.match_status.replace(/_/g," ")}</span></div>
        <p className="mt-1 text-[#68756b]">Statement: {inr(line.statement_invoice_total_paise)} total · {inr(line.statement_paid_amount_paise)} paid · invoice date {line.statement_invoice_date||"—"}</p>
        {line.lokli_invoice_total_paise!==null?<p className="text-[#68756b]">Lokli: {inr(line.lokli_invoice_total_paise)} total · {inr(line.lokli_paid_amount_paise||0)} paid · invoice date {line.lokli_invoice_date||"—"}</p>:null}
        {line.mismatch_fields?.length?<p className="mt-1 text-[#9a5a35]">Review: {line.mismatch_fields.join(", ").replace(/_/g," ")}</p>:null}
      </div>)}</div>
    </div>:null}
  </section>;
}
