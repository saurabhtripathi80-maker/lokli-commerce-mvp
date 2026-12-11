import React,{useCallback,useEffect,useState} from "react";
import {Download,RefreshCw,CalendarClock,FileArchive,ShieldCheck} from "lucide-react";
import {toast} from "sonner";
import {getSupabaseClient} from "@/lib/supabase";

type PackSummary={id:string;period_start:string;period_end:string;generated_at:string;generated_by:string;sales?:{bill_count?:number;gross_sales_paise?:number;refund_paise?:number;net_after_refunds_paise?:number};pos_payment_collections?:{collected_paise?:number;payment_count?:number};khata_collections?:{repayments_paise?:number;repayment_count?:number};supplier_invoices?:{invoice_count?:number;outstanding_paise?:number};cash_summary?:{shift_count?:number;pending_review_count?:number;flagged_count?:number;variance_paise?:number}};
type Schedule={enabled:boolean;frequency:string;timezone:string;last_generated_period:string|null};

const inr=(value:unknown)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(value||0)/100);
const download=(name:string,value:unknown)=>{const blob=new Blob([JSON.stringify(value,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);};

export function SupabaseMonthlyReportPacks({storeId,canManageSchedule=false}:{storeId:string;canManageSchedule?:boolean}){
 const [schedule,setSchedule]=useState<Schedule|null>(null),[packs,setPacks]=useState<PackSummary[]>([]);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[opening,setOpening]=useState<string|null>(null);
 const load=useCallback(async()=>{
  setLoading(true);
  try{
   const client=getSupabaseClient();
   const [s,p]=await Promise.all([
    client.rpc("get_lokli_monthly_report_schedule",{p_store_id:storeId}),
    client.rpc("list_lokli_monthly_report_packs",{p_store_id:storeId,p_limit:12})
   ]);
   if(s.error)throw s.error;if(p.error)throw p.error;
   setSchedule(s.data as Schedule);setPacks((p.data||[]) as PackSummary[]);
  }catch(e){toast.error(e instanceof Error?e.message:"Monthly report history could not be loaded.");}
  finally{setLoading(false);}
 },[storeId]);
 useEffect(()=>{void load();},[load]);
 const toggle=async()=>{
  if(!schedule)return;
  setSaving(true);
  try{
   const {data,error}=await getSupabaseClient().rpc("set_lokli_monthly_report_schedule",{p_store_id:storeId,p_enabled:!schedule.enabled});
   if(error)throw error;
   setSchedule({...schedule,...(data as Partial<Schedule>)});
   toast.success(!schedule.enabled?"Monthly report generation enabled for this store.":"Monthly report generation paused.");
  }catch(e){toast.error(e instanceof Error?e.message:"Schedule setting could not be saved.");}
  finally{setSaving(false);}
 };
 const openPack=async(id:string)=>{
  setOpening(id);
  try{
   const {data,error}=await getSupabaseClient().rpc("get_lokli_monthly_report_pack",{p_store_id:storeId,p_pack_id:id});
   if(error)throw error;
   const pack=data as {period_start:string;period_end:string};
   download("lokli-monthly-report-pack-"+pack.period_start+"-to-"+pack.period_end+".json",data);
   toast.success("Monthly report pack downloaded.");
  }catch(e){toast.error(e instanceof Error?e.message:"Monthly report pack could not be opened.");}
  finally{setOpening(null);}
 };
 return <section className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><div className="flex items-center gap-2"><CalendarClock className="h-5 w-5 text-[#47724f]"/><h3 className="text-lg font-semibold">Monthly business report pack</h3></div>
    <p className="mt-1 max-w-2xl text-xs leading-5 text-[#718176]">Opt-in monthly snapshot, generated on the 1st at 3:00 AM IST for the previous calendar month. Packs stay private to this store.</p>
   </div>
   <button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] px-3 py-2 text-xs font-semibold"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button>
  </div>
  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f4f7f2] p-4">
   <div><p className="text-sm font-semibold">{loading?"Loading schedule…":schedule?.enabled?"Automatic monthly generation is ON":"Automatic monthly generation is OFF"}</p>
    <p className="mt-1 text-xs text-[#718176]">Timezone: Asia/Kolkata · Monthly · No email or external sharing</p>
    {schedule?.last_generated_period?<p className="mt-1 text-xs text-[#718176]">Latest generated period starts: {schedule.last_generated_period}</p>:null}
   </div>
   {canManageSchedule?<button type="button" onClick={()=>void toggle()} disabled={loading||saving||!schedule} className="rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{saving?"Saving…":schedule?.enabled?"Pause schedule":"Enable monthly packs"}</button>:<span className="inline-flex items-center gap-1 rounded-full border border-[#d8ddd3] px-3 py-2 text-xs text-[#68736a]"><ShieldCheck className="h-3.5 w-3.5"/>Store settings manager only</span>}
  </div>
  <div className="mt-4"><div className="flex items-center gap-2"><FileArchive className="h-4 w-4 text-[#47724f]"/><h4 className="text-sm font-semibold">Generated pack history</h4></div>
   {packs.length? <div className="mt-3 space-y-2">{packs.map(pack=><article key={pack.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e3e9e0] p-3">
    <div><p className="text-sm font-semibold">{pack.period_start} to {pack.period_end}</p><p className="mt-1 text-xs text-[#718176]">Gross sales: {inr(pack.sales?.gross_sales_paise)} · Refunds issued: {inr(pack.sales?.refund_paise)} · Bills: {pack.sales?.bill_count??0} · POS collections: {inr(pack.pos_payment_collections?.collected_paise)} · Khata repayments: {inr(pack.khata_collections?.repayments_paise)} · Supplier outstanding: {inr(pack.supplier_invoices?.outstanding_paise)}</p>
     <p className="mt-1 text-[10px] text-[#718176]">Refunds are dated by issue date and may relate to invoices from an earlier period; gross sales and refunds are shown separately.</p>
     <p className="mt-1 text-xs text-[#718176]">Cash shifts: {pack.cash_summary?.shift_count??0} · Pending reviews: {pack.cash_summary?.pending_review_count??0} · Flagged: {pack.cash_summary?.flagged_count??0}</p>
    </div>
    <button type="button" onClick={()=>void openPack(pack.id)} disabled={opening===pack.id} className="inline-flex items-center gap-2 rounded-full border border-[#cbd8c9] px-3 py-2 text-xs font-semibold text-[#315e45]"><Download className="h-3.5 w-3.5"/>{opening===pack.id?"Preparing…":"Download pack"}</button>
   </article>)}</div>:<p className="mt-3 rounded-xl border border-dashed border-[#d8ddd3] p-4 text-xs text-[#718176]">{loading?"Loading report packs…":"No monthly report packs generated yet. Enable the schedule to generate the next monthly snapshot."}</p>}
  </div>
  <p className="mt-3 text-[11px] leading-5 text-[#7b806f]">Monthly pack includes sales and billing summary, POS tender collections, Khata repayments, refund context, inventory snapshot at generation time, purchase and supplier payable summary, GST management summary, Khata outstanding and cashier shift reconciliation. Customer collections and supplier payables are kept separate. Detailed row-wise CSVs remain available in the reports above. GST data is not a statutory return.</p>
 </section>;
}
