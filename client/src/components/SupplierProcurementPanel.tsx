import React,{useCallback,useEffect,useRef,useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {CheckCircle2,ClipboardList,PackageCheck,Truck} from "lucide-react";
import {SupplierInvoiceReconciliation} from "@/components/SupplierInvoiceReconciliation";
import {SupplierInvoicePayments} from "@/components/SupplierInvoicePayments";
import {SupplierPerformanceScorecard} from "@/components/SupplierPerformanceScorecard";
import {SupplierReturnClaims} from "@/components/SupplierReturnClaims";
import {SupplierQualityRecall} from "@/components/SupplierQualityRecall";

type Org={id:string;name:string};
type PO={id:string;po_number:string;booking_id:string|null;campaign_id:string|null;order_source?:string;expected_delivery_date?:string|null;buyer_note?:string|null;supplier_organization_id:string;buyer_organization_id:string;status:string;supplier_name_snapshot:string;supplier_legal_name_snapshot:string|null;supplier_gstin_snapshot:string|null;buyer_name_snapshot:string;buyer_legal_name_snapshot:string|null;buyer_gstin_snapshot:string|null;subtotal_paise:number;gst_note:string;created_at:string;trade_terms_id?:string|null;payment_mode_snapshot?:string|null;credit_days_snapshot?:number|null;credit_limit_paise_snapshot?:number|null;cash_discount_percent_snapshot?:number|null;cash_discount_within_days_snapshot?:number|null;trade_discount_percent_snapshot?:number|null;minimum_order_value_paise_snapshot?:number|null;freight_terms_snapshot?:string|null;returns_policy_snapshot?:string|null;delivery_store_id:string|null;delivery_store_name_snapshot:string|null;delivery_address_snapshot:string|null;delivery_locality_snapshot:string|null;delivery_city_snapshot:string|null;delivery_state_snapshot:string|null;delivery_postal_code_snapshot:string|null};
type POLine={id:string;purchase_order_id:string;sku_id:string;product_name_snapshot:string;sku_code_snapshot:string;pack_size_snapshot:string|null;hsn_code_snapshot:string|null;gst_rate_snapshot:number;ordered_quantity:number;unit_price_paise:number;taxable_amount_paise:number};
type Dispatch={id:string;purchase_order_id:string;dispatch_number:string;supplier_invoice_number:string;supplier_invoice_date:string;eway_bill_number:string|null;transporter_name:string|null;lr_number:string|null;dispatched_at:string};
type DispatchLine={id:string;dispatch_id:string;purchase_order_item_id:string;quantity_dispatched:number};
type Receipt={id:string;purchase_order_id:string;dispatch_id:string;store_id:string;grn_number:string;received_at:string};
type ReceiptLine={id:string;goods_receipt_id:string;dispatch_item_id:string;purchase_order_item_id:string;quantity_received:number;quantity_accepted:number;quantity_damaged:number};
type Store={id:string;organization_id:string;name:string;locality:string|null;city:string|null;address_line1?:string|null;state?:string|null;postal_code?:string|null};
type LotDraft={id:string;quantity:string;batch_number:string;manufactured_on:string;expires_on:string};

const inr=(paise:number)=>"₹"+(Number(paise||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const qty=(value:number)=>Number(value||0).toLocaleString("en-IN",{maximumFractionDigits:3});
const dateIN=(value:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(value));
const titleCase=(value:string)=>value.replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase());

export function SupplierProcurementPanel({mode,orgs,view="purchase-orders"}:{mode:"supplier"|"retailer";orgs:Org[];view?:string}) {
  const {user}=useOptionalSupabaseAuth();
  const [pos,setPos]=useState<PO[]>([]);
  const [lines,setLines]=useState<POLine[]>([]);
  const [dispatches,setDispatches]=useState<Dispatch[]>([]);
  const [dispatchLines,setDispatchLines]=useState<DispatchLine[]>([]);
  const [receipts,setReceipts]=useState<Receipt[]>([]);
  const [receiptLines,setReceiptLines]=useState<ReceiptLine[]>([]);
  const [stores,setStores]=useState<Store[]>([]);
  const [deliveryStore,setDeliveryStore]=useState<Record<string,string>>({});
  const [invoice,setInvoice]=useState<Record<string,string>>({});
  const [invoiceDate,setInvoiceDate]=useState<Record<string,string>>({});
  const [eway,setEway]=useState<Record<string,string>>({});
  const [transporter,setTransporter]=useState<Record<string,string>>({});
  const [lr,setLr]=useState<Record<string,string>>({});
  const [dispatchQty,setDispatchQty]=useState<Record<string,string>>({});
  const [receiveQty,setReceiveQty]=useState<Record<string,string>>({});
  const [acceptedQty,setAcceptedQty]=useState<Record<string,string>>({});
  const [lotDrafts,setLotDrafts]=useState<Record<string,LotDraft[]>>({});
  const [receiveRequestIds,setReceiveRequestIds]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const loadSequence=useRef(0);
  const loadedScope=useRef("");

  const load=useCallback(async()=>{
    const sequence=++loadSequence.current;
    const scope=user?mode+":"+orgs.map(o=>o.id).sort().join(","):"";
    if(scope!==loadedScope.current){
      loadedScope.current=scope;
      setPos([]);setLines([]);setDispatches([]);setDispatchLines([]);setReceipts([]);setReceiptLines([]);setStores([]);
      setDeliveryStore({});setInvoice({});setInvoiceDate({});setEway({});setTransporter({});setLr({});
      setDispatchQty({});setReceiveQty({});setAcceptedQty({});setLotDrafts({});setReceiveRequestIds({});
      setBusy(null);setError("");setNotice("");
    }
    if(!user||!orgs.length){
      setPos([]);setLines([]);setDispatches([]);setDispatchLines([]);setReceipts([]);setReceiptLines([]);setStores([]);
      setError("");return;
    }
    try{
      const db=getSupabaseClient();
      const field=mode==="supplier"?"supplier_organization_id":"buyer_organization_id";
      const poResult=await db.from("purchase_orders").select("*").in(field,orgs.map(o=>o.id)).order("created_at",{ascending:false}).limit(200);
      if(sequence!==loadSequence.current)return;
      if(poResult.error)throw poResult.error;
      const poRows=(poResult.data??[]) as PO[];setPos(poRows);
      let storeRows:Store[]=[];
      if(mode==="retailer"){
        const sr=await db.from("stores").select("id,organization_id,name,locality,city,address_line1,state,postal_code").in("organization_id",orgs.map(o=>o.id)).eq("status","active").order("name");
        if(sequence!==loadSequence.current)return;
        if(sr.error)throw sr.error;
        storeRows=(sr.data??[]) as Store[];setStores(storeRows);
      }else setStores([]);
      const ids=poRows.map(x=>x.id);
      if(!ids.length){
        setLines([]);setDispatches([]);setDispatchLines([]);setReceipts([]);setReceiptLines([]);setError("");return;
      }
      const [li,di,ri]=await Promise.all([
        db.from("purchase_order_items").select("*").in("purchase_order_id",ids),
        db.from("purchase_order_dispatches").select("*").in("purchase_order_id",ids).order("dispatched_at",{ascending:false}),
        db.from("purchase_goods_receipts").select("*").in("purchase_order_id",ids).order("received_at",{ascending:false})
      ]);
      if(sequence!==loadSequence.current)return;
      if(li.error||di.error||ri.error)throw li.error||di.error||ri.error;
      const dispatchRows=(di.data??[]) as Dispatch[], receiptRows=(ri.data??[]) as Receipt[];
      setLines((li.data??[]) as POLine[]);setDispatches(dispatchRows);setReceipts(receiptRows);
      const dids=dispatchRows.map(x=>x.id),rids=receiptRows.map(x=>x.id);
      const [dil,ril]=await Promise.all([
        dids.length?db.from("purchase_order_dispatch_items").select("*").in("dispatch_id",dids):Promise.resolve({data:[],error:null}),
        rids.length?db.from("purchase_goods_receipt_items").select("*").in("goods_receipt_id",rids):Promise.resolve({data:[],error:null})
      ]);
      if(sequence!==loadSequence.current)return;
      if(dil.error||ril.error)throw dil.error||ril.error;
      setDispatchLines((dil.data??[]) as DispatchLine[]);setReceiptLines((ril.data??[]) as ReceiptLine[]);
      setError("");
    }catch(e){
      if(sequence===loadSequence.current)setError(e instanceof Error?e.message:"Purchase orders and GRN records could not be loaded.");
    }
  },[user,mode,orgs]);
  useEffect(()=>{void load();},[load]);

  const respond=async(po:PO,action:"confirm"|"reject")=>{
    setBusy(po.id);setError("");setNotice("");
    try{
      const {error:e}=await getSupabaseClient().rpc("respond_lokli_purchase_order",{p_purchase_order_id:po.id,p_action:action,p_note:null});
      if(e)throw e;
      setNotice(action==="confirm"?"Purchase order confirmed.":"Purchase order rejected.");
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Purchase order response could not be saved.");}
    finally{setBusy(null);}
  };
  const saveDeliveryStore=async(po:PO)=>{
    const selected=deliveryStore[po.id]||po.delivery_store_id||"";
    if(!selected){setError("Choose a delivery store for this purchase order.");return;}
    setBusy("shipto:"+po.id);setError("");setNotice("");
    try{
      const {error:e}=await getSupabaseClient().rpc("set_lokli_purchase_order_delivery_store",{p_purchase_order_id:po.id,p_store_id:selected});
      if(e)throw e;
      setNotice("PO delivery address saved. Supplier can now confirm the order.");
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Delivery store could not be saved.");}
    finally{setBusy(null);}
  };
  const dispatch=async(po:PO)=>{
    const poLines=lines.filter(x=>x.purchase_order_id===po.id);
    const enteredLines=poLines.filter(x=>(dispatchQty[x.id]??"").trim()!=="");
    if(!enteredLines.length){setError("Enter dispatch quantity for at least one product.");return;}
    const payload=enteredLines.map(x=>({purchase_order_item_id:x.id,quantity_dispatched:Number(dispatchQty[x.id])}));
    if(payload.some(x=>!Number.isFinite(x.quantity_dispatched)||x.quantity_dispatched<=0||x.quantity_dispatched>Math.max(0,Number(poLines.find(line=>line.id===x.purchase_order_item_id)?.ordered_quantity||0)-dispatchedFor(x.purchase_order_item_id)))){
      setError("Every entered dispatch quantity must be a positive number and cannot exceed that product's remaining PO quantity.");return;
    }
    if(!invoice[po.id]?.trim()||!invoiceDate[po.id]){setError("Supplier invoice number and date are required.");return;}
    if(eway[po.id]?.trim()&&!/^\d{12}$/.test(eway[po.id].trim())){setError("E-way bill number must contain exactly 12 digits.");return;}
    setBusy(po.id);setError("");setNotice("");
    try{
      const {error:e}=await getSupabaseClient().rpc("dispatch_lokli_purchase_order",{
        p_purchase_order_id:po.id,p_supplier_invoice_number:invoice[po.id].trim(),p_supplier_invoice_date:invoiceDate[po.id],
        p_eway_bill_number:eway[po.id]?.trim()||null,p_transporter_name:transporter[po.id]?.trim()||null,p_lr_number:lr[po.id]?.trim()||null,
        p_items:payload,p_note:null
      });
      if(e)throw e;
      setNotice("Dispatch recorded. Retailer can now create a Goods Receipt (GRN).");
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Purchase order dispatch could not be saved.");}
    finally{setBusy(null);}
  };
  const receive=async(po:PO,d:Dispatch)=>{
    const receivingStoreId=po.delivery_store_id||"";
    if(!receivingStoreId){setError("Select and save a delivery store on this purchase order first.");return;}
    const payload=dispatchLines.filter(x=>x.dispatch_id===d.id).map(x=>{
      const accepted=Number(acceptedQty[x.id]===undefined?receiveQty[x.id]||0:acceptedQty[x.id]);
      const lots=(lotDrafts[x.id]??[{id:"default",quantity:String(accepted||""),batch_number:"",manufactured_on:"",expires_on:""}])
        .map(l=>({quantity:Number(l.quantity||0),batch_number:l.batch_number.trim(),manufactured_on:l.manufactured_on||null,expires_on:l.expires_on||null}));
      return {dispatch_item_id:x.id,quantity_received:Number(receiveQty[x.id]||0),quantity_accepted:accepted,lots:accepted>0?lots:[]};
    }).filter(x=>x.quantity_received>0);
    if(!payload.length){setError("Enter received quantity for at least one dispatched product.");return;}
    if(payload.some(x=>{
      const dispatched=Number(dispatchLines.find(line=>line.id===x.dispatch_item_id)?.quantity_dispatched||0);
      const remaining=Math.max(0,dispatched-receivedFor(x.dispatch_item_id));
      return !Number.isFinite(x.quantity_received)||x.quantity_received<=0||x.quantity_received>remaining||
        !Number.isFinite(x.quantity_accepted)||x.quantity_accepted<0||x.quantity_accepted>x.quantity_received;
    })){setError("Received quantity must be positive and within the outstanding dispatch quantity. Accepted quantity must be between zero and received quantity.");return;}
    if(payload.some(x=>x.quantity_accepted>0&&(!x.lots.length||x.lots.some(l=>!Number.isFinite(l.quantity)||l.quantity<=0||!l.batch_number)))){setError("Each accepted lot needs a batch number and a positive quantity.");return;}
    if(payload.some(x=>x.quantity_accepted>0&&Math.abs(x.lots.reduce((n,l)=>n+l.quantity,0)-x.quantity_accepted)>0.000001)){setError("The total quantity across lots must exactly match the accepted quantity for each product.");return;}
    if(payload.some(x=>x.lots.some(l=>l.manufactured_on&&l.expires_on&&l.expires_on<l.manufactured_on))){setError("Expiry date cannot be earlier than manufacturing date.");return;}
    setBusy(d.id);setError("");setNotice("");
    const requestId=receiveRequestIds[d.id]??crypto.randomUUID();
    setReceiveRequestIds(v=>({...v,[d.id]:requestId}));
    try{
      const {error:e}=await getSupabaseClient().rpc("receive_lokli_purchase_order",{
        p_purchase_order_id:po.id,p_store_id:receivingStoreId,p_idempotency_key:requestId,p_items:payload,p_note:null
      });
      if(e)throw e;
      setNotice("Goods Receipt saved. Accepted quantities have been added to store inventory.");
      setReceiveRequestIds(v=>{const next={...v};delete next[d.id];return next;});
      const lineIds=dispatchLines.filter(x=>x.dispatch_id===d.id).map(x=>x.id);
      setReceiveQty(v=>{const next={...v};lineIds.forEach(id=>delete next[id]);return next;});
      setAcceptedQty(v=>{const next={...v};lineIds.forEach(id=>delete next[id]);return next;});
      setLotDrafts(v=>{const next={...v};lineIds.forEach(id=>delete next[id]);return next;});
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Goods Receipt could not be confirmed. Retry safely; the same request key will be reused.");}
    finally{setBusy(null);}
  };

  const dispatchedFor=(lineId:string)=>dispatchLines.filter(x=>x.purchase_order_item_id===lineId).reduce((n,x)=>n+Number(x.quantity_dispatched),0);
  const receivedFor=(dispatchLineId:string)=>receiptLines.filter(x=>x.dispatch_item_id===dispatchLineId).reduce((n,x)=>n+Number(x.quantity_received),0);
  const acceptedFor=(dispatchLineId:string)=>receiptLines.filter(x=>x.dispatch_item_id===dispatchLineId).reduce((n,x)=>n+Number(x.quantity_accepted),0);
  const damagedFor=(dispatchLineId:string)=>receiptLines.filter(x=>x.dispatch_item_id===dispatchLineId).reduce((n,x)=>n+Number(x.quantity_damaged),0);
  const lotsFor=(dispatchLineId:string,accepted:string):LotDraft[]=>lotDrafts[dispatchLineId]??[{id:"default",quantity:accepted,batch_number:"",manufactured_on:"",expires_on:""}];
  const updateLot=(dispatchLineId:string,lotId:string,patch:Partial<LotDraft>)=>{
    const current=lotsFor(dispatchLineId,acceptedQty[dispatchLineId]??receiveQty[dispatchLineId]??"");
    setLotDrafts(v=>({...v,[dispatchLineId]:current.map(l=>l.id===lotId?{...l,...patch}:l)}));
  };
  const addLot=(dispatchLineId:string)=>{
    const current=lotsFor(dispatchLineId,acceptedQty[dispatchLineId]??receiveQty[dispatchLineId]??"");
    setLotDrafts(v=>({...v,[dispatchLineId]:[...current,{id:crypto.randomUUID(),quantity:"",batch_number:"",manufactured_on:"",expires_on:""}]}));
  };
  const removeLot=(dispatchLineId:string,lotId:string)=>{
    const current=lotsFor(dispatchLineId,acceptedQty[dispatchLineId]??receiveQty[dispatchLineId]??"");
    setLotDrafts(v=>({...v,[dispatchLineId]:current.filter(l=>l.id!==lotId)}));
  };

  if(!user||!orgs.length)return null;
  return <section className="mt-8">
    <div hidden={view!=="purchase-orders"} className="mb-4 flex items-center gap-2"><ClipboardList className="h-5 w-5 text-[#55725b]"/><div><h2 className="font-semibold">{mode==="supplier"?"Purchase Orders & Dispatch":"Purchase Orders & Goods Receipt"}</h2><p className="text-xs text-[#68756b]">{mode==="supplier"?"Confirm mart orders and record supplier dispatch details.":"Receive supplier deliveries into the selected mart inventory."}</p></div></div>
    {error&&view==="purchase-orders"?<p role="alert" className="mb-3 rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p>:null}
    {notice&&view==="purchase-orders"?<p role="status" className="mb-3 rounded-xl bg-[#edf7ec] p-3 text-xs text-[#315e45]">{notice}</p>:null}

    <div hidden={view!=="purchase-orders"}>
    {pos.length===0?<div className="rounded-xl bg-white p-5 text-sm text-[#68756b]">No purchase orders generated yet. Supplier group-buy campaigns create individual POs after their closing time.</div>:<div className="space-y-4">{pos.map(po=>{
      const poLines=lines.filter(x=>x.purchase_order_id===po.id);
      const poDispatches=dispatches.filter(x=>x.purchase_order_id===po.id);
      return <article key={po.id} className="rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d836f]">{po.po_number}</p><h3 className="mt-1 font-semibold">{mode==="supplier"?po.buyer_name_snapshot:po.supplier_name_snapshot}</h3><p className="mt-1 text-xs text-[#68756b]">Created {dateIN(po.created_at)} · {po.order_source==="manual_reorder"?"Retailer purchase request":"Supplier bulk deal"} · Expected {po.expected_delivery_date?new Date(po.expected_delivery_date).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"}):"not specified"} · {po.supplier_gstin_snapshot?"Supplier GSTIN: "+po.supplier_gstin_snapshot:"Supplier GSTIN not provided"} · {po.buyer_gstin_snapshot?"Buyer GSTIN: "+po.buyer_gstin_snapshot:"Buyer GSTIN not provided"}</p>{po.buyer_note?<p className="mt-1 text-xs text-[#68756b]">Retailer note: {po.buyer_note}</p>:null}{po.trade_terms_id?<div className="mt-2 rounded-xl border border-[#e1e8dc] bg-[#f7faf4] p-3 text-xs"><p className="font-semibold text-[#315e45]">Accepted trade terms locked to this PO</p><div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3"><p>Payment<strong className="block capitalize">{(po.payment_mode_snapshot||"").replaceAll("_"," ")}</strong></p>{po.payment_mode_snapshot==="credit"?<p>Credit<strong className="block">{po.credit_days_snapshot} days · {inr(po.credit_limit_paise_snapshot||0)}</strong></p>:null}<p>Cash discount<strong className="block">{po.cash_discount_percent_snapshot||0}% in {po.cash_discount_within_days_snapshot||0} days</strong></p><p>Trade discount<strong className="block">{po.trade_discount_percent_snapshot||0}%</strong></p><p>Minimum order<strong className="block">{inr(po.minimum_order_value_paise_snapshot||0)}</strong></p><p>Freight<strong className="block capitalize">{(po.freight_terms_snapshot||"").replaceAll("_"," ")}</strong></p></div><p className="mt-2 text-[10px] text-[#68756b]">Commercial terms are snapshots for this purchase order. Cash/trade discounts are not automatically deducted from GST invoice totals.</p></div>:null}<p className="mt-1 text-xs text-[#68756b]">Ship to: {po.delivery_store_name_snapshot||"Retailer store selection pending"}{po.delivery_address_snapshot?", "+po.delivery_address_snapshot:""}{po.delivery_locality_snapshot?", "+po.delivery_locality_snapshot:""}{po.delivery_city_snapshot?", "+po.delivery_city_snapshot:""}{po.delivery_state_snapshot?", "+po.delivery_state_snapshot:""}{po.delivery_postal_code_snapshot?" - "+po.delivery_postal_code_snapshot:""}</p></div><span className="rounded-full bg-[#f1f5ed] px-3 py-1.5 text-[11px] font-semibold capitalize">{titleCase(po.status)}</span></div>
        {mode==="retailer"&&po.status==="pending_supplier_confirmation"?<div className="mt-3 rounded-xl bg-[#f7f8f4] p-3"><label className="block text-xs font-semibold">Deliver to this mart/store<select value={deliveryStore[po.id]??po.delivery_store_id??""} onChange={e=>setDeliveryStore(v=>({...v,[po.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] bg-white px-3 py-2.5 text-sm"><option value="">Select delivery store</option>{stores.filter(st=>st.organization_id===po.buyer_organization_id).map(st=><option key={st.id} value={st.id}>{st.name}{st.locality?", "+st.locality:""}{st.city?", "+st.city:""}</option>)}</select></label><button disabled={busy==="shipto:"+po.id||(!deliveryStore[po.id]&&!po.delivery_store_id)} onClick={()=>void saveDeliveryStore(po)} className="mt-2 rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold disabled:opacity-50">{busy==="shipto:"+po.id?"Saving…":"Save delivery location"}</button><p className="mt-1 text-[10px] text-[#68756b]">Supplier confirmation is enabled only after the delivery store is saved.</p></div>:null}<div className="mt-3 space-y-2">{poLines.map(line=>{
          const shipped=dispatchedFor(line.id);
          return <div key={line.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0e9] pt-2"><div className="min-w-0"><p className="text-sm font-semibold">{line.product_name_snapshot} · {line.pack_size_snapshot||line.sku_code_snapshot}</p><p className="text-[11px] text-[#68756b]">HSN {line.hsn_code_snapshot||"Not set"} · GST {qty(Number(line.gst_rate_snapshot))}% · {qty(Number(line.ordered_quantity))} × {inr(Number(line.unit_price_paise))}</p></div><p className="text-sm font-semibold tabular-nums">{inr(Number(line.taxable_amount_paise))}</p>{mode==="supplier"&&["confirmed","partially_dispatched","partially_received"].includes(po.status)&&poLines.some(x=>Number(x.ordered_quantity)>dispatchedFor(x.id))?<label className="w-28 text-[10px] font-semibold">Dispatch qty<input type="number" min="0" max={Math.max(0,Number(line.ordered_quantity)-shipped)} step="0.001" value={dispatchQty[line.id]??""} onChange={e=>setDispatchQty(v=>({...v,[line.id]:e.target.value}))} placeholder={qty(Math.max(0,Number(line.ordered_quantity)-shipped))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label>:null}</div>;
        })}</div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0e9] pt-3"><div><p className="text-xs text-[#68756b]">PO subtotal before GST</p><p className="text-lg font-semibold">{inr(Number(po.subtotal_paise))}</p><p className="max-w-xl text-[10px] text-[#778077]">{po.gst_note}</p></div>
        {mode==="supplier"&&po.status==="pending_supplier_confirmation"?<div className="flex gap-2"><button disabled={busy===po.id} onClick={()=>void respond(po,"reject")} className="rounded-full border border-[#d9ddd3] px-4 py-2 text-xs font-semibold">Reject</button><button disabled={busy===po.id||!po.delivery_store_id} onClick={()=>void respond(po,"confirm")} className="rounded-full px-4 py-2 text-xs font-bold ink-button disabled:opacity-50"><CheckCircle2 className="mr-1 inline h-4 w-4"/>{busy===po.id?"Saving…":"Confirm PO"}</button></div>:null}
        </div>
        {mode==="supplier"&&["confirmed","partially_dispatched","partially_received"].includes(po.status)?<div className="mt-4 rounded-xl bg-[#f7f8f4] p-3"><div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Truck className="h-4 w-4"/>Record dispatch</div><div className="grid gap-2 sm:grid-cols-2"><label className="text-[10px] font-semibold">Supplier invoice no.<input value={invoice[po.id]??""} onChange={e=>setInvoice(v=>({...v,[po.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[10px] font-semibold">Invoice date<input type="date" value={invoiceDate[po.id]??new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"})} onChange={e=>setInvoiceDate(v=>({...v,[po.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[10px] font-semibold">E-way bill no. (12 digits, if applicable)<input maxLength={12} value={eway[po.id]??""} onChange={e=>setEway(v=>({...v,[po.id]:e.target.value.replace(/\D/g,"")}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[10px] font-semibold">Transporter<input value={transporter[po.id]??""} onChange={e=>setTransporter(v=>({...v,[po.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[10px] font-semibold sm:col-span-2">LR / consignment no.<input value={lr[po.id]??""} onChange={e=>setLr(v=>({...v,[po.id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label></div><button disabled={busy===po.id} onClick={()=>void dispatch(po)} className="mt-3 rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{busy===po.id?"Saving…":"Save dispatch"}</button></div>:null}
        {poDispatches.map(d=>{
          const dlines=dispatchLines.filter(x=>x.dispatch_id===d.id);
          return <div key={d.id} className="mt-4 rounded-xl border border-[#dbe0d7] p-3"><div className="flex flex-wrap justify-between gap-2"><div><p className="text-xs font-semibold">{d.dispatch_number} · Invoice {d.supplier_invoice_number}</p><p className="text-[10px] text-[#68756b]">Invoice date {new Date(d.supplier_invoice_date).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})} · Dispatched {dateIN(d.dispatched_at)}</p><p className="text-[10px] text-[#68756b]">{d.eway_bill_number?"E-way bill "+d.eway_bill_number+" · ":""}{d.transporter_name||""}{d.lr_number?" · LR "+d.lr_number:""}</p></div></div>
            {mode==="retailer"?<div className="mt-3 space-y-2">{dlines.map(dl=>{
              const line=poLines.find(x=>x.id===dl.purchase_order_item_id);
              const remaining=Math.max(0,Number(dl.quantity_dispatched)-receivedFor(dl.id));
              const acceptedValue=acceptedQty[dl.id]??receiveQty[dl.id]??"";
              const lots=lotsFor(dl.id,acceptedValue);
              return <div key={dl.id} className="border-t border-[#edf0e9] pt-3"><div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><p className="text-xs font-semibold">{line?.product_name_snapshot||"Product"}</p><p className="text-[10px] text-[#68756b]">Dispatched {qty(Number(dl.quantity_dispatched))} · Received {qty(receivedFor(dl.id))} · Accepted {qty(acceptedFor(dl.id))} · Rejected / damaged {qty(damagedFor(dl.id))} · Balance {qty(remaining)}</p></div>{remaining<=0?<span className="text-[10px] text-[#315e45]">Fully received</span>:null}</div>{remaining>0?<><div className="mt-2 grid w-full gap-2 sm:grid-cols-2"><label className="text-[10px] font-semibold">Received<input type="number" min="0" max={remaining} step="0.001" value={receiveQty[dl.id]??""} onChange={e=>{setReceiveQty(v=>({...v,[dl.id]:e.target.value}));setAcceptedQty(v=>({...v,[dl.id]:e.target.value}));setLotDrafts(v=>({...v,[dl.id]:[{id:"default",quantity:e.target.value,batch_number:"",manufactured_on:"",expires_on:""}]}));}} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[10px] font-semibold">Accepted<input type="number" min="0" max={Number(receiveQty[dl.id]||0)} step="0.001" value={acceptedQty[dl.id]??""} onChange={e=>{setAcceptedQty(v=>({...v,[dl.id]:e.target.value}));setLotDrafts(v=>{const current=v[dl.id]??[{id:"default",quantity:e.target.value,batch_number:"",manufactured_on:"",expires_on:""}];return {...v,[dl.id]:current.length===1&&current[0].id==="default"?[{...current[0],quantity:e.target.value}]:current};});}} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label></div><div className="mt-3 rounded-lg bg-[#f7f8f4] p-3"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold">Accepted stock — batch / lot split</p><button type="button" onClick={()=>addLot(dl.id)} className="rounded-full border border-[#cbd8c8] bg-white px-3 py-1.5 text-[10px] font-semibold">+ Add another lot</button></div>{lots.map((lot,index)=><div key={lot.id} className="mb-2 rounded-lg border border-[#dbe0d7] bg-white p-2"><div className="mb-2 flex items-center justify-between"><span className="text-[10px] font-semibold">Lot {index+1}</span>{lots.length>1?<button type="button" onClick={()=>removeLot(dl.id,lot.id)} className="text-[10px] font-semibold text-[#9a4934]">Remove</button>:null}</div><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><label className="text-[10px] font-semibold">Lot quantity<input type="number" min="0" step="0.001" value={lot.quantity} onChange={e=>updateLot(dl.id,lot.id,{quantity:e.target.value})} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[10px] font-semibold">Supplier batch no.<input maxLength={80} value={lot.batch_number} onChange={e=>updateLot(dl.id,lot.id,{batch_number:e.target.value})} placeholder="Batch / lot no." className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[10px] font-semibold">Mfg. date (optional)<input type="date" value={lot.manufactured_on} onChange={e=>updateLot(dl.id,lot.id,{manufactured_on:e.target.value})} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[10px] font-semibold">Expiry / best before<input type="date" value={lot.expires_on} onChange={e=>updateLot(dl.id,lot.id,{expires_on:e.target.value})} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label></div></div>)}<p className="text-[10px] text-[#68756b]">Lot quantities ka total accepted quantity ke barabar hona chahiye. Damaged quantity inventory mein add nahi hogi.</p></div></>:null}</div>;
            })}<button disabled={busy===d.id||!po.delivery_store_id} onClick={()=>void receive(po,d)} className="mt-3 rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{busy===d.id?"Saving…":"Create Goods Receipt (GRN)"}</button></div>:null}
            {receipts.filter(r=>r.dispatch_id===d.id).map(r=><p key={r.id} className="mt-2 text-[10px] text-[#55725b]"><PackageCheck className="mr-1 inline h-3.5 w-3.5"/>{r.grn_number} · {dateIN(r.received_at)}</p>)}
          </div>;
        })}
      </article>;
    })}</div>}
    </div>
  <div id="supplier-returns" hidden={view!=="returns"}><SupplierReturnClaims mode={mode} orgs={orgs}/></div>
  <div id="supplier-quality" hidden={view!=="quality"}><SupplierQualityRecall mode={mode} orgs={orgs}/></div>
  <div id="supplier-analytics" hidden={view!=="analytics"}><SupplierPerformanceScorecard mode={mode} orgs={orgs}/></div>
  <div id="supplier-invoices" hidden={view!=="invoices"}><SupplierInvoiceReconciliation mode={mode} orgs={orgs}/></div>
    <div id="supplier-payments" hidden={view!=="invoices"}><SupplierInvoicePayments mode={mode} orgs={orgs}/></div>
  </section>;
}
