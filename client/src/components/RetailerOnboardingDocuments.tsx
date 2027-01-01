import { useEffect, useState, type FormEvent } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type DocumentRow = { id:string; document_type:string; storage_path:string; original_filename:string; byte_size:number; review_status:string; review_note:string|null; uploaded_at:string };
const mimeExtensions: Record<string,string> = { "application/pdf":"pdf", "image/jpeg":"jpg", "image/png":"png", "image/webp":"webp" };

export default function RetailerOnboardingDocuments({ storeId, organizationId, role }: { storeId:string; organizationId:string; role:string }) {
  const [rows,setRows] = useState<DocumentRow[]>([]);
  const [kind,setKind] = useState("business_registration");
  const [file,setFile] = useState<File|null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");

  async function refresh() {
    const {data,error} = await getSupabaseClient().rpc("list_lokli_retailer_store_onboarding_documents",{p_store_id:storeId});
    if(error) { setMessage(error.message); return; }
    setRows(Array.isArray(data) ? data as DocumentRow[] : []);
  }
  useEffect(()=>{ void refresh(); },[storeId]);

  async function upload(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(role!=="owner" || !file) return;
    if(!mimeExtensions[file.type] || file.size<1 || file.size>10485760) { setMessage("Choose a PDF, JPG, PNG or WebP file up to 10 MB."); return; }
    const path=organizationId+"/"+storeId+"/"+crypto.randomUUID()+"."+mimeExtensions[file.type];
    setBusy(true); setMessage("");
    let stored=false;
    try {
      const {error:uploadError}=await getSupabaseClient().storage.from("retailer-onboarding-documents").upload(path,file,{contentType:file.type,upsert:false});
      if(uploadError) throw uploadError;
      stored=true;
      const {error:submitError}=await getSupabaseClient().rpc("submit_lokli_store_onboarding_document",{p_store_id:storeId,p_document_type:kind,p_storage_path:path,p_original_filename:file.name.slice(0,255),p_mime_type:file.type,p_byte_size:file.size});
      if(submitError) throw submitError;
      setFile(null);
      const input=document.getElementById("retailer-onboarding-document-file") as HTMLInputElement|null;
      if(input) input.value="";
      await refresh();
      setMessage("Document uploaded securely. Admin can review it; activation does not depend on documents during testing.");
    } catch(error) {
      if(stored) await getSupabaseClient().storage.from("retailer-onboarding-documents").remove([path]);
      setMessage(error instanceof Error ? error.message : "Document upload failed.");
    } finally { setBusy(false); }
  }

  async function openDocument(path:string) {
    const {data,error}=await getSupabaseClient().storage.from("retailer-onboarding-documents").createSignedUrl(path,60);
    if(error || !data?.signedUrl) { setMessage(error?.message ?? "Secure link could not be created."); return; }
    window.open(data.signedUrl,"_blank","noopener,noreferrer");
  }

  return <section className="mt-5 rounded-2xl border border-[#e2e5dc] bg-white p-4 sm:p-5">
    <div className="mb-4"><h4 className="text-base font-semibold">Business documents</h4><p className="mt-1 text-xs leading-5 text-[#788378]">Optional during testing. Upload registration, owner identity, address or GST documents for Admin review.</p></div>
    {role==="owner" ? <form onSubmit={upload} className="grid gap-3 sm:grid-cols-[1fr_1.3fr_auto]">
      <label className="text-xs font-semibold text-[#526258]">Document type<select value={kind} onChange={e=>setKind(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-3 py-3 text-sm"><option value="business_registration">Business registration</option><option value="owner_identity">Owner identity</option><option value="address_proof">Address proof</option><option value="gst_certificate">GST certificate</option><option value="other">Other</option></select></label>
      <label className="text-xs font-semibold text-[#526258]">File (PDF / JPG / PNG / WebP · max 10 MB)<input id="retailer-onboarding-document-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]??null)} className="mt-2 block w-full rounded-xl border border-[#d9dfd3] bg-white px-3 py-2.5 text-xs"/></label>
      <button type="submit" disabled={busy||!file} className="self-end rounded-full bg-[#203e31] px-5 py-3 text-xs font-semibold text-white disabled:opacity-50">{busy?"Uploading…":"Upload document"}</button>
    </form> : <p className="text-xs text-[#788378]">Only the active store owner can upload business documents.</p>}
    {message ? <p role="status" className="mt-3 rounded-xl bg-[#f0f4eb] p-3 text-xs leading-5 text-[#526258]">{message}</p> : null}
    <div className="mt-5 space-y-2"><h5 className="text-xs font-bold uppercase tracking-wide text-[#788378]">Uploaded documents</h5>
      {rows.map(doc=><div key={doc.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#edf0e9] px-3 py-3"><div className="min-w-0"><p className="break-all text-xs font-semibold">{doc.original_filename}</p><p className="mt-1 text-[10px] capitalize text-[#788378]">{doc.document_type.replaceAll("_"," ")} · {(doc.byte_size/1024).toFixed(0)} KB · {doc.review_status}</p>{doc.review_note?<p className="mt-1 text-[10px] text-[#788378]">{doc.review_note}</p>:null}</div><span className="rounded-full bg-[#edf3eb] px-3 py-1 text-[10px] font-semibold capitalize">{doc.review_status}</span><button type="button" onClick={()=>void openDocument(doc.storage_path)} className="text-xs font-semibold text-[#315e45]">Secure view</button></div>)}
      {rows.length===0?<p className="text-xs text-[#879187]">No documents uploaded for this store yet.</p>:null}
    </div>
  </section>;
}
