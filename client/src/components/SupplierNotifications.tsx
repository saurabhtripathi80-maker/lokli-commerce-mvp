import React,{useCallback,useEffect,useMemo,useState} from "react";
import {Bell,CheckCheck,Clock3,RefreshCw} from "lucide-react";
import {Link} from "wouter";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {getSupabaseClient} from "@/lib/supabase";

type NotificationRow={
 id:string;recipient_user_id:string;organization_id:string;organization_type:"supplier"|"retailer";
 event_type:string;entity_type:string;entity_id:string;title:string;body:string;target_path:string;
 metadata:Record<string,unknown>;created_at:string;read_at:string|null;
};
const dateText=(value:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(value));

export function SupplierNotifications(){
 const {user}=useOptionalSupabaseAuth();
 const [rows,setRows]=useState<NotificationRow[]>([]);
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!user){setRows([]);return;}
  setLoading(true);setError("");
  try{
   const {data,error:e}=await getSupabaseClient().from("supplier_operational_notifications")
    .select("id,recipient_user_id,organization_id,organization_type,event_type,entity_type,entity_id,title,body,target_path,metadata,created_at,read_at")
    .eq("recipient_user_id",user.id).eq("organization_type","supplier").order("created_at",{ascending:false}).limit(50);
   if(e)throw e;setRows((data??[]) as NotificationRow[]);
  }catch(e){setError(e instanceof Error?e.message:"Supplier notifications could not be loaded.");}
  finally{setLoading(false);}
 },[user]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{if(!user)return;const db=getSupabaseClient();const channel=db.channel("supplier-operational-notifications-"+user.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"supplier_operational_notifications",filter:"recipient_user_id=eq."+user.id},()=>{void load();}).subscribe();return()=>{void db.removeChannel(channel);};},[user,load]);
 const unread=useMemo(()=>rows.filter(r=>!r.read_at).length,[rows]);
 const markRead=async(id:string)=>{
  if(!user)return;setBusy(true);setError("");setNotice("");
  try{
   const readAt=new Date().toISOString();
   const {error:e}=await getSupabaseClient().from("supplier_operational_notifications").update({read_at:readAt})
    .eq("id",id).eq("recipient_user_id",user.id).eq("organization_type","supplier").is("read_at",null);
   if(e)throw e;setRows(current=>current.map(r=>r.id===id?{...r,read_at:readAt}:r));
  }catch(e){setError(e instanceof Error?e.message:"Notification could not be marked as read.");}
  finally{setBusy(false);}
 };
 const markAllRead=async()=>{
  if(!user||!unread)return;setBusy(true);setError("");setNotice("");
  try{
   const readAt=new Date().toISOString();
   const {error:e}=await getSupabaseClient().from("supplier_operational_notifications").update({read_at:readAt})
    .eq("recipient_user_id",user.id).eq("organization_type","supplier").is("read_at",null);
   if(e)throw e;setRows(current=>current.map(r=>r.read_at?r:{...r,read_at:readAt}));setNotice("All notifications marked as read.");
  }catch(e){setError(e instanceof Error?e.message:"Notifications could not be updated.");}
  finally{setBusy(false);}
 };
 return <section className="mt-5 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5" aria-labelledby="supplier-notifications-title">
  <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><span className="relative grid h-9 w-9 place-items-center rounded-full bg-[#eef4e9] text-[#315e45]"><Bell className="h-4 w-4"/>{unread>0?<span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[#d96645] px-1 text-center text-[9px] font-bold text-white">{unread>99?"99+":unread}</span>:null}</span><div><h2 id="supplier-notifications-title" className="text-sm font-semibold">Supplier notifications</h2><p className="text-[10px] text-[#68756b]">{unread} unread · purchase orders, dispatch, invoices, claims, quality and recalls</p></div></div><div className="flex gap-2"><button type="button" onClick={()=>void load()} disabled={loading} className="rounded-full border border-[#d9ddd3] px-3 py-2 text-[10px] font-semibold disabled:opacity-50"><RefreshCw className="mr-1 inline h-3.5 w-3.5"/>{loading?"Refreshing":"Refresh"}</button><button type="button" onClick={()=>void markAllRead()} disabled={busy||unread===0} className="rounded-full border border-[#d9ddd3] px-3 py-2 text-[10px] font-semibold disabled:opacity-50"><CheckCheck className="mr-1 inline h-3.5 w-3.5"/>Mark all read</button></div></div>
  {error?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</p>:null}
  {notice?<p role="status" className="mt-3 rounded-lg bg-green-50 p-3 text-xs text-green-800">{notice}</p>:null}
  {!rows.length&&!loading?<p className="mt-4 rounded-xl border border-dashed border-[#d9ddd3] p-5 text-center text-xs text-[#68756b]">No supplier alerts yet. New purchase orders, retailer receipts, invoice reviews, return claims and batch recall actions will appear here.</p>:null}
  <div className="mt-3 space-y-2">{rows.map(r=><article key={r.id} className={"rounded-xl border p-3 "+(r.read_at?"border-[#edf0e9] bg-white":"border-[#dce8d8] bg-[#f7faf5]")}><div className="flex items-start gap-2"><span className={"mt-1.5 h-2 w-2 shrink-0 rounded-full "+(r.read_at?"bg-[#a8b2a8]":"bg-[#d96645]")}/><div className="min-w-0 flex-1"><div className="flex flex-wrap items-start justify-between gap-2"><h3 className="text-xs font-semibold">{r.title}</h3><span className="text-[10px] text-[#68756b]"><Clock3 className="mr-1 inline h-3 w-3"/>{dateText(r.created_at)}</span></div><p className="mt-1 text-xs leading-5 text-[#68756b]">{r.body}</p><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><Link href={r.target_path} onClick={()=>{if(!r.read_at)void markRead(r.id);}} className="text-[10px] font-semibold text-[#315e45] underline underline-offset-2">Open related workspace</Link>{!r.read_at?<button type="button" disabled={busy} onClick={()=>void markRead(r.id)} className="text-[10px] font-semibold text-[#68756b] underline underline-offset-2 disabled:opacity-50">Mark read</button>:<span className="text-[10px] text-[#879187]">Read</span>}</div></div></div></article>)}</div>
 </section>;
}
