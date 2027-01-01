import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, MapPin, RefreshCw, Truck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { SupabaseDeliveryBatchManager } from "@/components/SupabaseDeliveryBatchManager";

type DeliveryOrder = {
  store_order_id:string; order_number:string; status:string; payment_status:string; billing_status:string;
  grand_total_paise:number; created_at:string; delivery_address_snapshot:Record<string,string>|null;
  customer_note:string|null; delivery_assignee_user_id:string|null; delivery_assignee_name:string|null; delivery_assignee_phone:string|null;
};
type DeliveryMember = {user_id:string;full_name:string;phone:string|null;role:string};
const money=(paise:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(paise)/100);
const when=(value:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value));

export function SupabaseRetailerDelivery({storeId,storeName,canManage}:{storeId:string;storeName:string;canManage:boolean}) {
  const [orders,setOrders]=useState<DeliveryOrder[]>([]);
  const [team,setTeam]=useState<DeliveryMember[]>([]);
  const [selectedId,setSelectedId]=useState("");
  const [assignee,setAssignee]=useState("");
  const [note,setNote]=useState("");
  const [confirmation,setConfirmation]=useState("");
  const [deliveryOtp,setDeliveryOtp]=useState("");
  const [recipientName,setRecipientName]=useState("");
  const [proofFile,setProofFile]=useState<File|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [batchCounts,setBatchCounts]=useState<Record<string,number>>({});
  const loadSequence=useRef(0);
  const loadedStoreId=useRef<string|null>(null);
  const onBatchesChange=useCallback((orderId:string,count:number)=>{
    setBatchCounts(current=>current[orderId]===count?current:{...current,[orderId]:count});
  },[]);

  const load=useCallback(async()=>{
    const sequence=++loadSequence.current;
    if(loadedStoreId.current!==storeId){
      loadedStoreId.current=storeId;
      setOrders([]);setTeam([]);setSelectedId("");setAssignee("");setNote("");setConfirmation("");
      setDeliveryOtp("");setRecipientName("");setProofFile(null);setBatchCounts({});
    }
    setLoading(true);setError("");
    try {
      const supabase=getSupabaseClient();
      const results=await Promise.all([
        supabase.rpc("get_lokli_delivery_queue",{p_store_id:storeId}),
        canManage?supabase.rpc("get_lokli_delivery_team",{p_store_id:storeId}):Promise.resolve({data:[],error:null})
      ]);
      if(sequence!==loadSequence.current)return;
      if(results[0].error)throw results[0].error;
      if(results[1].error)throw results[1].error;
      const rows=(results[0].data??[]) as DeliveryOrder[];
      setOrders(rows);setTeam((results[1].data??[]) as DeliveryMember[]);
      setSelectedId(current=>current&&rows.some(x=>x.store_order_id===current)?current:(rows[0]?.store_order_id??""));
    } catch(e) {if(sequence===loadSequence.current){const message=e instanceof Error?e.message:"Could not load delivery queue.";setError(message);toast.error(message);}}
    finally {if(sequence===loadSequence.current)setLoading(false);}
  },[storeId,canManage]);
  useEffect(()=>{
    void load();
    const supabase=getSupabaseClient();
    const channel=supabase.channel("retailer-delivery-"+storeId).on("postgres_changes",{event:"*",schema:"public",table:"store_orders",filter:"store_id=eq."+storeId},()=>{void load();}).subscribe();
    return ()=>{void supabase.removeChannel(channel);};
  },[load,storeId]);
  const selected=useMemo(()=>orders.find(x=>x.store_order_id===selectedId)??null,[orders,selectedId]);
  useEffect(()=>{setAssignee(selected?.delivery_assignee_user_id??"");setNote("");setConfirmation("");},[selectedId,selected?.delivery_assignee_user_id]);

  const assign=async()=>{
    if(!selected||!assignee||!canManage)return;setBusy(true);
    try {const {error}=await getSupabaseClient().rpc("assign_lokli_order_delivery",{p_store_order_id:selected.store_order_id,p_assignee_user_id:assignee,p_note:note.trim()||null});if(error)throw error;toast.success("Delivery team member assigned.");await load();}
    catch(e){toast.error(e instanceof Error?e.message:"Could not assign delivery.");}finally{setBusy(false);}
  };
  const dispatch=async()=>{
    if(!selected||!canManage)return;setBusy(true);
    try {const {error}=await getSupabaseClient().rpc("manage_lokli_store_order",{p_store_order_id:selected.store_order_id,p_action:"out_for_delivery",p_note:note.trim()||null});if(error)throw error;toast.success("Order marked out for delivery.");await load();}
    catch(e){toast.error(e instanceof Error?e.message:"Could not dispatch order.");}finally{setBusy(false);}
  };
  const complete=async()=>{
    if(!selected||!/^\d{6}$/.test(deliveryOtp))return;setBusy(true);
    try {
      const supabase=getSupabaseClient();
      let proofPath:string|null=null;
      if(proofFile){
        const ext=proofFile.type==="image/png"?"png":proofFile.type==="image/webp"?"webp":"jpg";
        proofPath=storeId+"/"+selected.store_order_id+"/"+crypto.randomUUID()+"."+ext;
        const {error:uploadError}=await supabase.storage.from("delivery-proofs").upload(proofPath,proofFile,{contentType:proofFile.type,upsert:false});
        if(uploadError)throw uploadError;
      }
      const {data,error}=await supabase.rpc("complete_lokli_delivery_verified",{p_store_order_id:selected.store_order_id,p_otp:deliveryOtp,p_proof_storage_path:proofPath,p_recipient_name:recipientName.trim()||null,p_note:confirmation.trim()||null});
      if(error)throw error;
      if((data as {error?:string}|null)?.error)throw new Error((data as {error:string}).error);
      toast.success("OTP verified. Delivery completed.");setDeliveryOtp("");setRecipientName("");setProofFile(null);await load();
    }
    catch(e){toast.error(e instanceof Error?e.message:"Could not verify and complete delivery.");}finally{setBusy(false);}
  };

  const ready=orders.filter(x=>x.status==="ready_for_dispatch"&&x.billing_status==="billed");
  const awaitingBilling=orders.filter(x=>x.status==="ready_for_dispatch"&&x.billing_status!=="billed");
  const onRoad=orders.filter(x=>x.status==="out_for_delivery");
  const address=selected?.delivery_address_snapshot??{};
  const fullAddress=[address.address_line1,address.address_line2,address.landmark,address.locality,address.city,address.postal_code].filter(Boolean).join(", ");

  return <section className="mt-6 text-[#20382c]">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Store-scoped delivery operations</p><h2 className="mt-2 text-3xl font-semibold tracking-[-.05em]">Delivery & dispatch</h2><p className="mt-1 text-sm text-[#68736a]">{storeName} · Only billed orders can be dispatched</p></div>
      <button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button>
    </header>
    <div className="mt-4 rounded-2xl border border-[#dbe0d7] bg-white p-3"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#6d836f]">Connected order flow</p><div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#52665a]"><span className="rounded-full bg-[#f0f4ed] px-3 py-1.5">Order accepted</span><span className="text-[#9aaa9b]">→</span><span className="rounded-full bg-[#f0f4ed] px-3 py-1.5">POS billed</span><span className="text-[#9aaa9b]">→</span><span className="rounded-full bg-[#e8eef8] px-3 py-1.5">Assign & dispatch</span><span className="text-[#9aaa9b]">→</span><span className="rounded-full bg-[#eaf4e8] px-3 py-1.5">OTP verified · Delivered</span></div><p className="mt-2 text-[10px] text-[#718176]">Only billed orders can be assigned or dispatched. Order status changes refresh this queue automatically.</p></div>
    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-2xl border border-[#cce0c9] bg-[#eef6ec] p-4"><p className="text-xs text-[#55725b]">Ready for dispatch · billed</p><p className="mt-2 text-2xl font-semibold text-[#315e45]">{ready.length}</p></div>
      <div className="rounded-2xl border border-[#efdcb1] bg-[#fff8e9] p-4"><p className="text-xs text-[#806d43]">Awaiting POS billing</p><p className="mt-2 text-2xl font-semibold text-[#806d43]">{awaitingBilling.length}</p></div>
      <div className="rounded-2xl border border-[#d8e2f0] bg-[#f0f5fc] p-4"><p className="text-xs text-[#526987]">Out for delivery</p><p className="mt-2 text-2xl font-semibold text-[#294c73]">{onRoad.length}</p></div>
      <div className="rounded-2xl border border-[#dbe0d7] bg-white p-4"><p className="text-xs text-[#718176]">Awaiting assignment</p><p className="mt-2 text-2xl font-semibold">{ready.filter(x=>!x.delivery_assignee_user_id).length}</p></div>
    </div>
    {error?<p className="mt-4 rounded-xl bg-[#fff1e8] p-4 text-sm text-[#9a4934]">{error}</p>:null}
    <div className="mt-5 grid gap-5 xl:grid-cols-[.8fr_1.2fr]">
      <div className="space-y-2">
        {loading?<p className="rounded-2xl bg-white p-8 text-center text-sm text-[#718176]">Loading delivery queue…</p>:orders.length?orders.map(order=><button key={order.store_order_id} type="button" onClick={()=>setSelectedId(order.store_order_id)} className={selectedId===order.store_order_id?"w-full rounded-2xl border border-[#9fbea0] bg-[#eff6ec] p-4 text-left":"w-full rounded-2xl border border-[#dbe0d7] bg-white p-4 text-left"}>
          <div className="flex items-center justify-between gap-2"><strong className="text-sm">{order.order_number}</strong><strong className="text-sm">{money(order.grand_total_paise)}</strong></div>
          <p className="mt-2 text-xs capitalize text-[#68736a]">{order.status.replaceAll("_"," ")} · {order.billing_status==="billed"?"Billed":"Bill pending"}</p>
          <p className="mt-2 text-xs text-[#718176]">{order.delivery_address_snapshot?.recipient_name??"Customer"} · {order.delivery_assignee_name??"No delivery member assigned"}</p>
        </button>):<p className="rounded-2xl border border-dashed border-[#dbe0d7] bg-white p-8 text-center text-sm text-[#718176]">No ready or in-transit orders right now.</p>}
      </div>
      <div>{selected?<article className="rounded-2xl border border-[#dbe0d7] bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#718176]">Delivery order</p><h3 className="mt-2 text-2xl font-semibold">{selected.order_number}</h3><p className="mt-1 text-xs text-[#718176]">Placed {when(selected.created_at)}</p></div><span className="rounded-full bg-[#eff6ec] px-3 py-1.5 text-xs font-semibold capitalize text-[#315e45]">{selected.status.replaceAll("_"," ")}</span></div>
        <div className="mt-5 rounded-xl bg-[#f7f9f5] p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#718176]">Customer & destination</p><p className="mt-1 text-sm font-semibold">{address.recipient_name??"Customer"}</p><p className="mt-1 text-xs text-[#68736a]">{address.phone??"Phone not available"}</p><p className="mt-2 flex gap-2 text-sm"><MapPin className="h-4 w-4 shrink-0 text-[#718176]"/>{fullAddress||"Address not available"}</p>{selected.customer_note?<p className="mt-2 text-xs text-[#68736a]">Customer note: {selected.customer_note}</p>:null}</div>
        <div className="mt-4 flex flex-wrap gap-3 text-xs"><span className="rounded-full bg-[#f1f3ef] px-3 py-1.5">Payment: {selected.payment_status}</span><span className="rounded-full bg-[#f1f3ef] px-3 py-1.5">Billing: {selected.billing_status}</span><span className="rounded-full bg-[#f1f3ef] px-3 py-1.5">{money(selected.grand_total_paise)}</span></div>
        {canManage&&selected.status==="ready_for_dispatch"?<div className="mt-5 border-t border-[#edf0ea] pt-4">
          <label className="block text-xs font-semibold text-[#68736a]">Assign store delivery team member<select value={assignee} onChange={e=>setAssignee(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dbe0d7] bg-white p-3 text-sm"><option value="">Select active team member</option>{team.map(member=><option key={member.user_id} value={member.user_id}>{member.full_name} · {member.role}{member.phone?" · "+member.phone:""}</option>)}</select></label>
          <label className="mt-3 block text-xs font-semibold text-[#68736a]">Dispatch note (optional)<input value={note} onChange={e=>setNote(e.target.value)} maxLength={300} placeholder="Route / handover note" className="mt-2 w-full rounded-xl border border-[#dbe0d7] p-3 text-sm"/></label>
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={()=>void assign()} disabled={busy||!assignee||selected.billing_status!=="billed"} className="rounded-full border border-[#dbe0d7] px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><UserRound className="mr-1 inline h-3.5 w-3.5"/>Assign</button><button type="button" onClick={()=>void dispatch()} disabled={busy||selected.billing_status!=="billed"||!selected.delivery_assignee_user_id||(batchCounts[selected.store_order_id]??0)>0} className="rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"><Truck className="mr-1 inline h-3.5 w-3.5"/>Mark out for delivery</button></div>
          {selected.billing_status!=="billed"?<p className="mt-2 text-xs text-[#a14a33]">POS bill complete hone ke baad hi dispatch allowed hai.</p>:null}
        </div>:null}
        <SupabaseDeliveryBatchManager storeId={storeId} orderId={selected.store_order_id} orderStatus={selected.status} billingStatus={selected.billing_status} team={team} canManage={canManage} defaultAssignee={selected.delivery_assignee_user_id} onRefresh={()=>void load()} onBatchesChange={onBatchesChange}/>
        {selected.status==="out_for_delivery"&&(batchCounts[selected.store_order_id]??0)===0?<div className="mt-5 border-t border-[#edf0ea] pt-4"><p className="text-xs text-[#68736a]">Assigned to: <strong>{selected.delivery_assignee_name??"Not assigned"}</strong>{selected.delivery_assignee_phone?" · "+selected.delivery_assignee_phone:""}</p><label className="mt-3 block text-xs font-semibold text-[#68736a]">Customer delivery OTP<input value={deliveryOtp} onChange={e=>setDeliveryOtp(e.target.value.replace(/\D/g,"").slice(0,6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Enter 6-digit customer code" className="mt-2 w-full rounded-xl border border-[#dbe0d7] p-3 text-lg tracking-[.3em]"/></label><label className="mt-3 block text-xs font-semibold text-[#68736a]">Recipient name (optional)<input value={recipientName} onChange={e=>setRecipientName(e.target.value)} maxLength={120} placeholder="Person receiving the order" className="mt-2 w-full rounded-xl border border-[#dbe0d7] p-3 text-sm"/></label><label className="mt-3 block text-xs font-semibold text-[#68736a]">Proof photo (optional, max 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setProofFile(e.target.files?.[0]??null)} className="mt-2 block w-full rounded-xl border border-[#dbe0d7] p-3 text-sm"/></label><label className="mt-3 block text-xs font-semibold text-[#68736a]">Delivery note (optional)<input value={confirmation} onChange={e=>setConfirmation(e.target.value)} maxLength={300} placeholder="Handover note" className="mt-2 w-full rounded-xl border border-[#dbe0d7] p-3 text-sm"/></label><button type="button" onClick={()=>void complete()} disabled={busy||deliveryOtp.length!==6||(proofFile!==null&&(!["image/jpeg","image/png","image/webp"].includes(proofFile.type)||proofFile.size>5*1024*1024))} className="mt-3 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"><CheckCircle2 className="mr-1 inline h-3.5 w-3.5"/>Verify OTP & complete</button><p className="mt-2 text-[11px] text-[#718176]">OTP is single-use, expires in 30 minutes and locks after five incorrect attempts. Photo proof is stored privately.</p></div>:null}
        <p className="mt-5 border-t border-[#edf0ea] pt-4 text-[11px] leading-5 text-[#718176]">Customer OTP verification is required to complete delivery. GPS route tracking and external SMS/WhatsApp delivery messages are not connected yet.</p>
      </article>:<p className="rounded-2xl border border-dashed border-[#dbe0d7] bg-white p-8 text-center text-sm text-[#718176]">Select a delivery order.</p>}</div>
    </div>
  </section>;
}
