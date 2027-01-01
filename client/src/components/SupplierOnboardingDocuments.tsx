import React,{useCallback,useEffect,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";

type DocumentRow={id:string;document_type:string;file_name:string;storage_path:string;mime_type:string|null;review_status:string;review_note:string|null;created_at:string};
const field="mt-1 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2 text-xs";
const errorMessage=(value:unknown,fallback:string)=>value&&typeof value==="object"&&"message" in value&&typeof (value as {message?:unknown}).message==="string"?(value as {message:string}).message:value instanceof Error?value.message:fallback;
export default function SupplierOnboardingDocuments({organizationId,userId}:{organizationId:string;userId:string}){
 const [rows,setRows]=useState<DocumentRow[]>([]);
 const [details,setDetails]=useState<any>({contact_name:"",contact_email:"",contact_phone:"",address:"",city:"",state:"",postal_code:"",business_type:"",notes:""});
 const [type,setType]=useState("gst_certificate");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const db=getSupabaseClient();
 const refresh=useCallback(async()=>{
  setError("");
  const [docs,info]=await Promise.all([
   db.from("supplier_onboarding_documents").select("id,document_type,file_name,storage_path,mime_type,review_status,review_note,created_at").eq("supplier_organization_id",organizationId).order("created_at",{ascending:false}),
   db.from("supplier_onboarding_details").select("contact_name,contact_email,contact_phone,address,city,state,postal_code,business_type,notes").eq("organization_id",organizationId).maybeSingle()
  ]);
  if(docs.error)throw docs.error;
  if(info.error)throw info.error;
  setRows((docs.data??[]) as DocumentRow[]);
  setDetails((v:any)=>({...v,...(info.data??{})}));
 },[db,organizationId]);
 useEffect(()=>{void refresh().catch(e=>setError(errorMessage(e,"Unable to load supplier onboarding details.")));},[refresh]);
 async function upload(file?:File){
  if(!file)return;
  if(file.size>10*1024*1024){setError("File must be 10 MB or smaller.");return;}
  if(!["application/pdf","image/jpeg","image/png","image/webp"].includes(file.type)){setError("Upload a PDF, JPG, PNG or WebP file.");return;}
  setBusy(true);setError("");setNotice("");
  try{
   const extensionByMime:Record<string,string>={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png","image/webp":"webp"};    const extension=extensionByMime[file.type];    if(!extension)throw new Error("Unsupported document type.");    const path=organizationId+"/onboarding/"+crypto.randomUUID()+"."+extension;
   const {error:storageError}=await db.storage.from("supplier-onboarding-documents").upload(path,file,{contentType:file.type,upsert:false});
   if(storageError)throw storageError;
   const {error:rowError}=await db.from("supplier_onboarding_documents").insert({supplier_organization_id:organizationId,document_type:type,file_name:file.name,storage_path:path,mime_type:file.type,uploaded_by:userId});
   if(rowError){
    const {error:cleanupError}=await db.storage.from("supplier-onboarding-documents").remove([path]);
    if(cleanupError)throw new Error(rowError.message+". The uploaded file could not be cleaned up: "+cleanupError.message);
    throw rowError;
   }
   setNotice("Document uploaded. Verification is optional and does not block your supplier activity.");
   await refresh();
  }catch(e){setError(e instanceof Error?e.message:"Document upload failed.");}
  finally{setBusy(false);}
 }
 async function save(){
  setBusy(true);setError("");setNotice("");
  try{
   const {error:saveError}=await db.from("supplier_onboarding_details").upsert({organization_id:organizationId,...details,updated_by:userId,updated_at:new Date().toISOString()});
   if(saveError)throw saveError;
   setNotice("Business details saved. All fields and documents are optional.");
   await refresh();
  }catch(e){setError(e instanceof Error?e.message:"Unable to save business details.");}
  finally{setBusy(false);}
 }
 async function open(path:string){
  try{const {data,error:linkError}=await db.storage.from("supplier-onboarding-documents").createSignedUrl(path,60);if(linkError)throw linkError;if(data?.signedUrl)window.open(data.signedUrl,"_blank","noopener,noreferrer");}
  catch(e){setError(e instanceof Error?e.message:"Unable to open document.");}
 }
 return <section className="mt-5 rounded-2xl border border-[#dbe0d7] bg-white p-5">
  <div><h2 className="font-semibold">Business profile & documents (optional)</h2><p className="mt-1 text-xs text-[#68756b]">Add or update business details and supporting documents whenever convenient. Missing information or pending verification does not block supplier workspace activity.</p></div>
  <div className="mt-4 grid gap-3 sm:grid-cols-2">
   {([["contact_name","Contact person"],["contact_email","Business email"],["contact_phone","Phone"],["address","Address"],["city","City"],["state","State"],["postal_code","PIN code"],["business_type","Business type"]] as const).map(([key,label])=><label key={key} className="text-[11px] font-semibold text-[#52665a]">{label}<input value={details[key]??""} onChange={e=>setDetails((v:any)=>({...v,[key]:e.target.value}))} className={field}/></label>)}
   <label className="text-[11px] font-semibold text-[#52665a] sm:col-span-2">Notes<input value={details.notes??""} onChange={e=>setDetails((v:any)=>({...v,notes:e.target.value}))} className={field}/></label>
  </div>
  <button type="button" disabled={busy} onClick={()=>void save()} className="mt-3 rounded-xl border border-[#cbd8c8] px-4 py-2 text-xs font-semibold disabled:opacity-50">{busy?"Saving…":"Save business details"}</button>
  <div className="mt-5 border-t border-[#edf0e9] pt-4"><h3 className="text-xs font-semibold">Supporting documents</h3><div className="mt-2 flex flex-wrap gap-2"><select aria-label="Document type" value={type} onChange={e=>setType(e.target.value)} className={field+" max-w-48"}>{[["gst_certificate","GST certificate"],["pan_card","PAN"],["business_registration","Business registration"],["address_proof","Address proof"],["bank_proof","Bank proof"],["other","Other"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><label className="cursor-pointer rounded-xl bg-[#244b36] px-4 py-2 text-xs font-semibold text-white">{busy?"Uploading…":"Upload document"}<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" className="hidden" disabled={busy} onChange={e=>{void upload(e.target.files?.[0]);e.currentTarget.value="";}}/></label><span className="self-center text-[10px] text-[#87948a]">PDF/JPG/PNG/WebP · max 10 MB</span></div>
   <div className="mt-3 space-y-2">{rows.length?rows.map(d=><div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f7f8f4] p-3"><div><p className="text-xs font-semibold">{d.file_name}</p><p className="mt-1 text-[10px] capitalize text-[#68756b]">{d.document_type.replaceAll("_"," ")} · {d.review_status}{d.review_note?" · "+d.review_note:""}</p></div><button type="button" onClick={()=>void open(d.storage_path)} className="rounded-lg border px-3 py-1.5 text-[10px] font-semibold">View</button></div>):<p className="text-[11px] text-[#87948a]">No documents uploaded. You can add them later if needed.</p>}</div>
  </div>
  {error?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-800">{error}</p>:null}{notice?<p role="status" className="mt-3 rounded-lg bg-[#f1f7ef] p-2 text-xs text-[#315e45]">{notice}</p>:null}
 </section>;
}
