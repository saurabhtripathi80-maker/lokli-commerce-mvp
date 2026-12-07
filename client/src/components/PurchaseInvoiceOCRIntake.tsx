import React,{useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {FileUp,Loader2,ScanText,ShieldCheck} from "lucide-react";
import {toast} from "sonner";

type Intake={id:string;original_file_name:string;status:string;supplier_name:string|null;invoice_number:string|null;invoice_date:string|null;extraction_warnings:any;created_at:string};

async function ocrFile(file:File,onProgress:(value:number)=>void):Promise<string>{
 const moduleUrl="https://esm.sh/tesseract.js@6.0.1";
 const tesseract:any=await import(/* @vite-ignore */ moduleUrl);
 const worker=await tesseract.createWorker("eng+hin",undefined,{logger:(m:any)=>{if(m.status==="recognizing text")onProgress(Math.round((m.progress||0)*100));}});
 try{
  const pages:HTMLCanvasElement[]=[];
  if(file.type==="application/pdf"){
   const pdfUrl="https://esm.sh/pdfjs-dist@4.10.38";
   const pdfjs:any=await import(/* @vite-ignore */ pdfUrl);
   pdfjs.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";
   const bytes=await file.arrayBuffer();const pdf=await pdfjs.getDocument({data:bytes}).promise;
   if(pdf.numPages>30)throw new Error("PDF has more than 30 pages. Split it into smaller invoices.");
   for(let pageNo=1;pageNo<=pdf.numPages;pageNo++){
    const page=await pdf.getPage(pageNo);const viewport=page.getViewport({scale:1.6});
    const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    await page.render({canvas,canvasContext:canvas.getContext("2d")}).promise;pages.push(canvas);
   }
  }else{
   const image=await createImageBitmap(file);const canvas=document.createElement("canvas");
   const scale=Math.min(2,2600/Math.max(image.width,image.height));canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
   canvas.getContext("2d")?.drawImage(image,0,0,canvas.width,canvas.height);pages.push(canvas);
  }
  const texts:string[]=[];
  for(let i=0;i<pages.length;i++){
   const result=await worker.recognize(pages[i]);texts.push(`--- PAGE ${i+1} ---\n${result.data.text||""}`);
   onProgress(Math.round(((i+1)/pages.length)*100));
  }
  return texts.join("\n\n").trim();
 }finally{await worker.terminate();}
}

function parseHeader(text:string){
 const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const gstin=text.match(/\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/i)?.[0]?.toUpperCase()??"";
 const invoiceNo=lines.find(x=>/invoice\s*(no|number|#)/i.test(x))?.replace(/^.*?invoice\s*(no|number|#)\s*[:.-]?\s*/i,"").slice(0,80)??"";
 const date=text.match(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/)?.[0]??"";
 const totalLine=lines.find(x=>/(grand\s*total|invoice\s*total|net\s*payable|total\s*amount)/i.test(x));
 const amount=totalLine?.match(/[₹]?[\s]*([\d,]+\.\d{1,2})\s*$/)?.[1]?.replace(/,/g,"")??"";
 return {supplier_name:lines[0]?.slice(0,160)??"",supplier_gstin:gstin,invoice_number:invoiceNo,invoice_date:date,invoice_total:amount};
}

export function PurchaseInvoiceOCRIntake({storeId}:{storeId:string}){
 const {user}=useOptionalSupabaseAuth();const [file,setFile]=useState<File|null>(null);const [busy,setBusy]=useState(false);const [progress,setProgress]=useState(0);const [intakes,setIntakes]=useState<Intake[]>([]);const [ocrText,setOcrText]=useState("");const [review,setReview]=useState<ReturnType<typeof parseHeader>|null>(null);
 const load=async()=>{if(!user)return;const {data,error}=await getSupabaseClient().from("purchase_invoice_intakes").select("id,original_file_name,status,supplier_name,invoice_number,invoice_date,extraction_warnings,created_at").eq("store_id",storeId).order("created_at",{ascending:false}).limit(20);if(error){toast.error(error.message);return;}setIntakes((data??[]) as Intake[]);};
 React.useEffect(()=>{void load();},[user,storeId]);
 const upload=async()=>{
  if(!file||!user)return;
  const allowed=["application/pdf","image/jpeg","image/png","image/webp"];
  if(!allowed.includes(file.type)){toast.error("Upload PDF, JPG, PNG or WebP only.");return;}
  if(file.size>20*1024*1024){toast.error("File size must be 20 MB or less.");return;}
  setBusy(true);setProgress(0);setOcrText("");setReview(null);
  const db=getSupabaseClient();const intakeId=crypto.randomUUID();const path=`${storeId}/${intakeId}/${file.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
  try{
   const {error:uploadError}=await db.storage.from("purchase-invoices").upload(path,file,{contentType:file.type,upsert:false});
   if(uploadError)throw uploadError;
   const {error:rowError}=await db.from("purchase_invoice_intakes").insert({id:intakeId,store_id:storeId,uploaded_by:user.id,file_path:path,original_file_name:file.name,mime_type:file.type,file_size_bytes:file.size,status:"uploaded"});
   if(rowError)throw rowError;
   const text=await ocrFile(file,setProgress);if(!text)throw new Error("No readable text detected. Try a clearer photo or searchable PDF.");
   const parsed=parseHeader(text);
   const {error:updateError}=await db.from("purchase_invoice_intakes").update({status:"needs_review",extracted_data:{...parsed,raw_text:text,page_count:(text.match(/--- PAGE /g)||[]).length},extraction_warnings:["OCR output is a draft. Verify every field against the original invoice.","Line items, tax breakup and batch details require retailer review."],extraction_provider:"browser-tesseract",extraction_model:"tesseract.js 6"}).eq("id",intakeId).eq("store_id",storeId);
   if(updateError)throw updateError;
   setOcrText(text);setReview(parsed);toast.success("Invoice OCR complete. Verify all fields before approval.");await load();
  }catch(e:any){await db.from("purchase_invoice_intakes").update({status:"uploaded",extraction_warnings:[String(e?.message||"OCR failed")]}).eq("id",intakeId).eq("store_id",storeId);toast.error(e?.message||"Invoice OCR failed.");await load();}
  finally{setBusy(false);}
 };
 return <section className="mt-5 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5">
  <div className="flex items-start gap-3"><div className="rounded-xl bg-[#edf5ea] p-2"><ScanText className="h-5 w-5 text-[#315e45]"/></div><div><h3 className="font-semibold">Purchase invoice OCR</h3><p className="mt-1 text-xs text-[#718176]">Upload supplier PDF or photo. OCR runs in this browser; the original file stays in private store storage.</p></div></div>
  <div className="mt-4 flex flex-wrap items-end gap-3"><label className="min-w-0 flex-1 text-xs font-semibold">Invoice file (PDF / JPG / PNG / WebP · max 20 MB)<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]??null)} className="mt-2 block w-full rounded-xl border border-[#d9ddd3] p-2 text-sm font-normal"/></label><button type="button" onClick={()=>void upload()} disabled={!file||busy||!user} className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{busy?<><Loader2 className="h-4 w-4 animate-spin"/>Reading {progress}%</>:<><FileUp className="h-4 w-4"/>Upload & read invoice</>}</button></div>
  <p className="mt-2 flex items-center gap-1 text-[10px] text-[#718176]"><ShieldCheck className="h-3 w-3"/>OCR uses browser-side Tesseract. No paid OCR API is called. Internet is required to load OCR engine files.</p>
  {review?<div className="mt-4 rounded-xl border border-[#e2e9de] bg-[#f7f9f5] p-3"><p className="text-xs font-semibold">Preliminary fields detected — not yet approved</p><div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{[["Supplier",review.supplier_name],["GSTIN",review.supplier_gstin],["Invoice no.",review.invoice_number],["Date text",review.invoice_date],["Total text",review.invoice_total]].map(([k,v])=><div key={k}><p className="text-[10px] text-[#718176]">{k}</p><p className="break-words text-sm font-medium">{v||"Not detected"}</p></div>)}</div><p className="mt-2 text-[10px] text-[#9a6530]">This is OCR text recognition only. Header parsing is heuristic; verify all values and line items on the original invoice.</p><details className="mt-3"><summary className="cursor-pointer text-xs font-semibold">Show complete OCR text</summary><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-3 text-[11px]">{ocrText}</pre></details></div>:null}
  <div className="mt-5"><h4 className="text-xs font-semibold">Recent uploaded invoices</h4>{intakes.length?<div className="mt-2 space-y-2">{intakes.map(x=><div key={x.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#edf0e9] p-3"><div><p className="text-xs font-semibold">{x.original_file_name}</p><p className="mt-1 text-[10px] text-[#718176]">{x.supplier_name||"Supplier not detected"} · {x.invoice_number||"Invoice number pending"}</p></div><span className="rounded-full bg-[#f1f5ed] px-2 py-1 text-[10px] font-semibold">{x.status.replaceAll("_"," ")}</span></div>)}</div>:<p className="mt-2 text-xs text-[#718176]">No invoices uploaded yet.</p>}</div>
 </section>;
}
