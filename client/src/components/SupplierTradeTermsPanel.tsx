import React,{useCallback,useEffect,useState} from "react";
import {CheckCircle2,Clock3,FilePenLine,Handshake,Loader2,XCircle} from "lucide-react";
import {toast} from "sonner";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
type Org={id:string;name:string};
type Counterparty={id:string;name:string;organization_type:string};
type Terms={id:string;supplier_organization_id:string;retailer_organization_id:string;status:string;payment_mode:string;credit_days:number;credit_limit_paise:number;cash_discount_percent:number;cash_discount_within_days:number;trade_discount_percent:number;minimum_order_value_paise:number;freight_terms:string|null;returns_policy:string|null;valid_from:string;valid_until:string|null;created_at:string;responded_at:string|null;response_note:string|null};
const input="mt-1 w-full rounded-xl border border-[#d9ddd3] bg-white px-3 py-2.5 text-sm";
const money=(v:number)=>"₹"+(Number(v||0)/100).toLocaleString("en-IN",{maximumFractionDigits:2});
export function SupplierTradeTermsPanel({mode,orgs}:{mode:"supplier"|"retailer";orgs:Org[]}){
 const {user}=useOptionalSupabaseAuth();
 const [orgId,setOrgId]=useState(orgs[0]?.id??"");
 const [counterparties,setCounterparties]=useState<Counterparty[]>([]);
 const [counterpartyId,setCounterpartyId]=useState("");
 const [rows,setRows]=useState<Terms[]>([]);
 const [canManageFinancials,setCanManageFinancials]=useState(false);
 const [paymentMode,setPaymentMode]=useState("cash");
 const [creditDays,setCreditDays]=useState("7");
 const [creditLimit,setCreditLimit]=useState("");
 const [cashDiscount,setCashDiscount]=useState("0");
 const [cashDays,setCashDays]=useState("0");
 const [tradeDiscount,setTradeDiscount]=useState("0");
 const [minOrder,setMinOrder]=useState("0");
 const [freight,setFreight]=useState("Supplier included");
 const [returns,setReturns]=useState("Damaged goods only");
 const [validFrom,setValidFrom]=useState(new Date().toISOString().slice(0,10));
 const [validUntil,setValidUntil]=useState("");
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(false);
 const db=getSupabaseClient();
 const load=useCallback(async()=>{
  if(!user||!orgId){setRows([]);setCounterparties([]);return;}
  setLoading(true);
  try{
   const [cp,tr,membership]=await Promise.all([
    db.rpc("get_lokli_trade_term_counterparties",{p_organization_id:orgId}),
    db.rpc("list_lokli_supplier_trade_terms",{p_organization_id:orgId}),
    db.from("organization_memberships").select("role").eq("organization_id",orgId).eq("user_id",user.id).eq("status","active").maybeSingle()
   ]);
   if(membership.error)throw membership.error;
   setCanManageFinancials(["owner","admin"].includes(String(membership.data?.role??"")));
   if(cp.error)throw cp.error;
   const list=(cp.data??[]) as Counterparty[];
   setCounterparties(list);
   if(!list.some(x=>x.id===counterpartyId))setCounterpartyId(list[0]?.id??"");
   if(tr.error)throw tr.error;
   setRows((tr.data??[]) as Terms[]);
  }catch(error){
   toast.error(error instanceof Error?error.message:"Unable to load commercial terms.");
  }finally{
   setLoading(false);
  }
 },[user,orgId,counterpartyId]);
 useEffect(()=>{if(!orgId&&orgs[0])setOrgId(orgs[0].id);},[orgs,orgId]);
 useEffect(()=>{void load();},[load]);
 const submit=async()=>{
  if(!user||!orgId||!counterpartyId)return;
  const days=Number(creditDays),limit=Math.round(Number(creditLimit||0)*100);
  const cd=Number(cashDiscount),cdDays=Number(cashDays),td=Number(tradeDiscount),mo=Math.round(Number(minOrder||0)*100);
  if(paymentMode==="credit"&&(!Number.isInteger(days)||days<1||days>365||limit<=0)){toast.error("Credit terms need 1–365 days and a positive credit limit.");return;}
  if(!Number.isFinite(cd)||cd<0||cd>100||!Number.isInteger(cdDays)||cdDays<0||cdDays>365||((cd>0)!==(cdDays>0))){toast.error("Enter a valid cash discount and payment window.");return;}
  if(!Number.isFinite(td)||td<0||td>100||mo<0){toast.error("Check trade discount and minimum order value.");return;}
  if(validUntil&&validUntil<validFrom){toast.error("Validity end date cannot be before start date.");return;}
  setBusy(true);
  try{
   const supplierId=mode==="supplier"?orgId:counterpartyId;
   const retailerId=mode==="retailer"?orgId:counterpartyId;
   const r=await db.rpc("propose_lokli_supplier_trade_terms",{
    p_supplier_organization_id:supplierId,
    p_retailer_organization_id:retailerId,
    p_payment_mode:paymentMode,
    p_credit_days:paymentMode==="credit"?days:0,
    p_credit_limit_paise:paymentMode==="credit"?limit:0,
    p_cash_discount_percent:cd,
    p_cash_discount_within_days:cdDays,
    p_trade_discount_percent:td,
    p_minimum_order_value_paise:mo,
    p_freight_terms:freight,
    p_returns_policy:returns,
    p_valid_from:validFrom,
    p_valid_until:validUntil||null
   });
   if(r.error)throw r.error;
   toast.success("Commercial terms proposal sent.");
   await load();
  }catch(error){
   toast.error(error instanceof Error?error.message:"Commercial terms proposal could not be sent.");
  }finally{
   setBusy(false);
  }
 };
 const respond=async(row:Terms,action:"accept"|"reject")=>{
  setBusy(true);
  try{
   const r=await db.rpc("respond_lokli_supplier_trade_terms",{p_trade_terms_id:row.id,p_action:action});
   if(r.error)throw r.error;
   toast.success(action==="accept"?"Terms accepted.":"Terms declined.");
   await load();
  }catch(error){
   toast.error(error instanceof Error?error.message:"The terms response could not be saved.");
  }finally{
   setBusy(false);
  }
 };
 const revoke=async(row:Terms)=>{
  setBusy(true);
  try{
   const r=await db.rpc("revoke_lokli_supplier_trade_terms",{p_trade_terms_id:row.id,p_reason:"Revoked by authorised organisation member"});
   if(r.error)throw r.error;
   toast.success("Terms revoked.");
   await load();
  }catch(error){
   toast.error(error instanceof Error?error.message:"The terms could not be revoked.");
  }finally{
   setBusy(false);
  }
 };
 const counterpartName=(row:Terms)=>counterparties.find(x=>x.id===(mode==="supplier"?row.retailer_organization_id:row.supplier_organization_id))?.name??"Business partner";
 if(!orgs.length)return null;
 return <section className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-5 sm:p-6">
  <div className="flex items-center gap-2"><Handshake className="h-5 w-5 text-[#55725b]"/><div><h2 className="font-semibold">Retailer–supplier commercial terms</h2><p className="text-xs text-[#68756b]">Negotiate payment, discounts, freight and returns for each business relationship.</p></div></div>
  <div className="mt-4 grid gap-3 sm:grid-cols-2">
   <label className="text-xs font-semibold">{mode==="supplier"?"Supplier organisation":"Retailer organisation"}<select className={input} value={orgId} onChange={e=>setOrgId(e.target.value)}>{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
   <label className="text-xs font-semibold">{mode==="supplier"?"Retailer / mart":"Supplier / distributor"}<select className={input} value={counterpartyId} onChange={e=>setCounterpartyId(e.target.value)}>{counterparties.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
  </div>
  {mode==="supplier"&&canManageFinancials?<details className="mt-4 rounded-xl border border-[#dce4d8] bg-[#f8faf6] p-4"><summary className="cursor-pointer text-sm font-semibold"><FilePenLine className="mr-2 inline h-4 w-4"/>Propose commercial terms</summary>
   <div className="mt-4 grid gap-3 sm:grid-cols-2">
    <label className="text-xs font-semibold">Payment terms<select className={input} value={paymentMode} onChange={e=>setPaymentMode(e.target.value)}><option value="cash">Cash / advance / payment on delivery</option><option value="credit">Credit (approved account)</option></select></label>
    {paymentMode==="credit"?<><label className="text-xs font-semibold">Credit period (days)<input className={input} type="number" min="1" max="365" value={creditDays} onChange={e=>setCreditDays(e.target.value)}/></label><label className="text-xs font-semibold">Credit limit (₹)<input className={input} type="number" min="1" value={creditLimit} onChange={e=>setCreditLimit(e.target.value)}/></label></>:null}
    <label className="text-xs font-semibold">Cash discount (%)<input className={input} type="number" min="0" max="100" step="0.1" value={cashDiscount} onChange={e=>setCashDiscount(e.target.value)}/></label>
    <label className="text-xs font-semibold">Pay within (days)<input className={input} type="number" min="0" max="365" value={cashDays} onChange={e=>setCashDays(e.target.value)}/></label>
    <label className="text-xs font-semibold">Trade / invoice discount (%)<input className={input} type="number" min="0" max="100" step="0.1" value={tradeDiscount} onChange={e=>setTradeDiscount(e.target.value)}/></label>
    <label className="text-xs font-semibold">Minimum order value (₹)<input className={input} type="number" min="0" value={minOrder} onChange={e=>setMinOrder(e.target.value)}/></label>
    <label className="text-xs font-semibold">Freight terms<input className={input} maxLength={500} value={freight} onChange={e=>setFreight(e.target.value)}/></label>
    <label className="text-xs font-semibold">Returns policy<input className={input} maxLength={1000} value={returns} onChange={e=>setReturns(e.target.value)}/></label>
    <label className="text-xs font-semibold">Valid from<input className={input} type="date" min={new Date().toISOString().slice(0,10)} value={validFrom} onChange={e=>setValidFrom(e.target.value)}/></label>
    <label className="text-xs font-semibold">Valid until (optional)<input className={input} type="date" min={validFrom} value={validUntil} onChange={e=>setValidUntil(e.target.value)}/></label>
   </div>
   <button disabled={busy||!counterpartyId} onClick={()=>void submit()} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-5 py-3 text-xs font-semibold text-white disabled:opacity-40">{busy?<Loader2 className="h-4 w-4 animate-spin"/>:<FilePenLine className="h-4 w-4"/>}Send terms proposal</button>
   <p className="mt-2 text-[10px] text-[#68756b]">Credit is a negotiated facility, not automatic. Terms become effective only after retailer acceptance.</p>
  </details>:null}
  <div className="mt-5"><h3 className="text-sm font-semibold">Terms and proposals</h3>
   {loading?<p className="mt-2 text-xs text-[#68756b]">Loading…</p>:rows.length===0?<p className="mt-2 rounded-xl bg-[#f7f8f4] p-3 text-xs text-[#68756b]">No commercial terms agreed yet.</p>:<div className="mt-3 space-y-3">{rows.map(row=>{
    const canRespond=canManageFinancials&&mode==="retailer"&&row.status==="pending";
    const canRevoke=canManageFinancials&&["pending","accepted"].includes(row.status);
    return <article key={row.id} className="rounded-xl border border-[#e0e5dc] p-4">
     <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold">{counterpartName(row)}</p><p className="mt-1 text-[10px] text-[#68756b]">Created {new Date(row.created_at).toLocaleDateString("en-IN")}</p></div><span className="rounded-full bg-[#f1f5ed] px-3 py-1 text-[10px] font-semibold capitalize">{row.status}</span></div>
     <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3"><p>Payment<strong className="block capitalize">{row.payment_mode}</strong></p>{row.payment_mode==="credit"?<p>Credit<strong className="block">{row.credit_days} days · {money(row.credit_limit_paise)}</strong></p>:null}<p>Cash discount<strong className="block">{row.cash_discount_percent}% in {row.cash_discount_within_days} days</strong></p><p>Trade discount<strong className="block">{row.trade_discount_percent}%</strong></p><p>Minimum order<strong className="block">{money(row.minimum_order_value_paise)}</strong></p><p>Freight<strong className="block">{row.freight_terms||"Not specified"}</strong></p><p>Returns<strong className="block">{row.returns_policy||"Not specified"}</strong></p><p>Validity<strong className="block">{row.valid_from}{row.valid_until?" – "+row.valid_until:" onwards"}</strong></p></div>
     {row.response_note?<p className="mt-2 text-xs text-[#68756b]">{row.response_note}</p>:null}
     {canRespond||canRevoke?<div className="mt-3 flex flex-wrap gap-2">{canRespond?<><button disabled={busy} onClick={()=>void respond(row,"accept")} className="inline-flex items-center gap-1 rounded-full bg-[#315e45] px-4 py-2 text-xs font-semibold text-white"><CheckCircle2 className="h-3.5 w-3.5"/>Accept</button><button disabled={busy} onClick={()=>void respond(row,"reject")} className="inline-flex items-center gap-1 rounded-full border px-4 py-2 text-xs font-semibold"><XCircle className="h-3.5 w-3.5"/>Decline</button></>:null}{canRevoke?<button disabled={busy} onClick={()=>void revoke(row)} className="inline-flex items-center gap-1 rounded-full border px-4 py-2 text-xs font-semibold">Revoke</button>:null}</div>:null}
    </article>;
   })}</div>}
  </div>
  {!canManageFinancials?<p className="mt-4 text-[10px] text-[#68756b]">Financial terms actions are available to organisation owners and admins. You can still view the terms history.</p>:null}
  <p className="mt-4 flex items-start gap-2 text-[10px] leading-5 text-[#68756b]"><Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0"/>Terms are proposals until accepted by the retailer. Lokli records agreed terms; it does not automatically reduce invoices or initiate payments.</p>
 </section>;
}
