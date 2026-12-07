import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, ClipboardList, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";

type OnlineOrder = {
  id: string; order_number: string; status: string; payment_status: string;
  billing_status: string; item_subtotal_paise: number; discount_total_paise: number;
  delivery_fee_paise: number; grand_total_paise: number; created_at: string;
};
type OnlineOrderItem = {
  id: string; store_order_id: string; product_title_snapshot: string; sku_code_snapshot: string;
  quantity_unit_snapshot: string; quantity: number; accepted_quantity: number;
  unavailable_quantity: number; reserved_quantity: number; unit_price_paise: number;
  discount_paise: number; fulfilment_status: string;
};
type PaymentMethod = "cash" | "upi" | "card" | "bank_transfer" | "cheque" | "wallet" | "other";
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
const when = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export function SupabaseOrderBilling({ storeId, onBilled }: { storeId: string; onBilled?: () => void }) {
  const [orders, setOrders] = useState<OnlineOrder[]>([]);
  const [items, setItems] = useState<OnlineOrderItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [splitTender,setSplitTender]=useState(false);
  const [tenderAmounts,setTenderAmounts]=useState<Record<PaymentMethod,string>>({cash:"",upi:"",card:"",bank_transfer:"",cheque:"",wallet:"",other:""});
  const [paymentReferences,setPaymentReferences]=useState<Record<string,string>>({upi:"",card:"",bank_transfer:"",cheque:""});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.from("store_orders")
        .select("id,order_number,status,payment_status,billing_status,item_subtotal_paise,discount_total_paise,delivery_fee_paise,grand_total_paise,created_at")
        .eq("store_id", storeId).eq("billing_status", "not_billed")
        .in("status", ["accepted", "preparing", "ready_for_dispatch"])
        .order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      const rows = (data ?? []) as OnlineOrder[];
      setOrders(rows);
      const ids = rows.map(row => row.id);
      if (!ids.length) { setItems([]); setSelectedId(null); return; }
      const { data: itemRows, error: itemError } = await supabase.from("store_order_items")
        .select("id,store_order_id,product_title_snapshot,sku_code_snapshot,quantity_unit_snapshot,quantity,accepted_quantity,unavailable_quantity,reserved_quantity,unit_price_paise,discount_paise,fulfilment_status")
        .eq("store_id", storeId).in("store_order_id", ids);
      if (itemError) throw itemError;
      setItems((itemRows ?? []) as OnlineOrderItem[]);
      setSelectedId(current => current && ids.includes(current) ? current : ids[0]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load orders waiting for POS billing.");
    } finally { setLoading(false); }
  }, [storeId]);

  useEffect(() => { void load(); }, [load]);

  const selected = orders.find(order => order.id === selectedId) ?? null;
  const selectedItems = useMemo(() => selected ? items.filter(item => item.store_order_id === selected.id) : [], [items, selected]);
  const acceptedLines = selectedItems.filter(item => Number(item.accepted_quantity) > 0);
  const subtotal = acceptedLines.reduce((sum, item) => sum + Math.round(Number(item.unit_price_paise) * Number(item.accepted_quantity)), 0);
  const discount = acceptedLines.reduce((sum, item) => sum + Math.min(
    Math.round(Number(item.discount_paise) * Number(item.accepted_quantity) / Number(item.quantity)),
    Math.round(Number(item.unit_price_paise) * Number(item.accepted_quantity)),
  ), 0);
  const deliveryFee = Number(selected?.delivery_fee_paise ?? 0);
  const total = subtotal - discount + deliveryFee;
  const alreadyPaid = selected?.payment_status === "paid";
  const collectCodAtDelivery = selected?.payment_status === "cod_due";
  const paymentAuthorized = selected?.payment_status === "authorized";
  const prepaidAmountMismatch = Boolean(alreadyPaid && selected && total !== Number(selected.grand_total_paise));

  const createBill = async () => {
    if (!selected || !acceptedLines.length) return;
    if (acceptedLines.some(item => Number(item.reserved_quantity) !== Number(item.accepted_quantity))) {
      toast.error("Reserved stock is not matching accepted quantities. Refresh the order before billing.");
      return;
    }
    const paymentEntries = alreadyPaid || collectCodAtDelivery ? [] : splitTender
      ? (Object.entries(tenderAmounts) as [PaymentMethod,string][]).map(([method,value])=>({method,amount_paise:value.trim()===""?0:Math.round(Number(value)*100),reference_note:paymentReferences[method]?.trim()||null})).filter(p=>p.amount_paise>0)
      : [{method:paymentMethod,amount_paise:total,reference_note:paymentReferences[paymentMethod]?.trim()||null}];
    if(paymentEntries.some(p=>!Number.isSafeInteger(p.amount_paise)||p.amount_paise<=0)||Object.values(paymentReferences).some(v=>v.length>100)){
      toast.error("Check payment amounts and reference lengths.");return;
    }
    if(!alreadyPaid&&!collectCodAtDelivery&&paymentEntries.reduce((s,p)=>s+p.amount_paise,0)!==total){
      toast.error("Payment split must exactly match the adjusted bill total.");return;
    }
    setSaving(true);
    try {
      const { data, error } = await getSupabaseClient().rpc("create_lokli_order_pos_sale", {
        p_store_order_id: selected.id,
        p_request_id: crypto.randomUUID(),
        p_payments: paymentEntries,
        p_customer_note: null,
      });
      if (error) throw error;
      const result = data as { sale_number: string; grand_total_paise: number; idempotent_replay?: boolean };
      toast.success(`POS bill ${result.sale_number} saved · ${money(Number(result.grand_total_paise))}`);
      await load();
      onBilled?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Online order could not be billed.");
    } finally { setSaving(false); }
  };

  return <section className="mb-6 rounded-[24px] border border-[#cbdcc7] bg-[#f1f7ee] p-4 sm:p-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#55725b]">Online orders · Reserved stock</p><h3 className="mt-1 text-xl font-semibold text-[#20382c]">Bill accepted orders</h3><p className="mt-1 text-xs text-[#68736a]">Creates the POS sale from accepted quantities and consumes the existing reservation once.</p></div>
      <button type="button" onClick={() => void load()} disabled={loading || saving} className="inline-flex items-center gap-2 rounded-full border border-[#cbdcc7] bg-white px-3 py-2 text-xs font-semibold text-[#315e45] disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" />Refresh</button>
    </div>
    {loading ? <p className="mt-4 rounded-xl bg-white p-5 text-center text-sm text-[#718176]">Loading accepted orders…</p> : !orders.length ? <div className="mt-4 rounded-xl border border-dashed border-[#cbdcc7] bg-white p-5 text-center"><ClipboardList className="mx-auto h-5 w-5 text-[#718176]" /><p className="mt-2 text-sm font-semibold text-[#526257]">No accepted orders waiting for billing</p><p className="mt-1 text-xs text-[#718176]">Newly accepted orders will appear here.</p></div> : <div className="mt-4 grid gap-4 lg:grid-cols-[.8fr_1.2fr]">
      <div className="space-y-2">{orders.map(order => <button key={order.id} type="button" onClick={() => setSelectedId(order.id)} className={selected?.id === order.id ? "w-full rounded-xl border border-[#9fbea0] bg-white p-3 text-left" : "w-full rounded-xl border border-[#dbe3d7] bg-white/70 p-3 text-left"}><div className="flex justify-between gap-2"><strong className="text-sm text-[#20382c]">{order.order_number}</strong><span className="text-xs font-semibold text-[#315e45]">{money(Number(order.grand_total_paise))}</span></div><p className="mt-1 text-[11px] capitalize text-[#718176]">{order.status.replaceAll("_"," ")} · {when(order.created_at)}</p></button>)}</div>
      {selected ? <div className="rounded-xl border border-[#dbe3d7] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-semibold uppercase tracking-wide text-[#718176]">Selected order</p><h4 className="mt-1 text-lg font-semibold text-[#20382c]">{selected.order_number}</h4></div><span className="rounded-full bg-[#e7f2e3] px-3 py-1.5 text-[10px] font-semibold text-[#315e45]">Ready for POS bill</span></div>
        <div className="mt-3 divide-y divide-[#edf0ea]">{selectedItems.map(item => <div key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-xs"><div><p className="font-semibold text-[#20382c]">{item.product_title_snapshot}</p><p className="mt-0.5 text-[#718176]">{item.sku_code_snapshot} · ordered {Number(item.quantity)} {item.quantity_unit_snapshot}</p><p className="mt-0.5 text-[#315e45]">Accepted {Number(item.accepted_quantity)} · reserved {Number(item.reserved_quantity)} · unavailable {Number(item.unavailable_quantity)}</p></div><span className="font-semibold text-[#20382c]">{money(Math.round(Number(item.unit_price_paise)*Number(item.accepted_quantity)))}</span></div>)}</div>
        <div className="mt-3 space-y-2 border-t border-dashed border-[#dbe3d7] pt-3 text-xs"><div className="flex justify-between"><span className="text-[#718176]">Accepted items subtotal</span><strong>{money(subtotal)}</strong></div><div className="flex justify-between"><span className="text-[#718176]">Proportional item discount</span><strong>−{money(discount)}</strong></div><div className="flex justify-between"><span className="text-[#718176]">Delivery fee</span><strong>{money(deliveryFee)}</strong></div><div className="flex justify-between text-base"><strong>Adjusted bill total</strong><strong>{money(total)}</strong></div></div>
        {paymentAuthorized ? <p className="mt-3 rounded-lg bg-[#fff3e8] p-3 text-xs text-[#9a4934]">Payment is only authorized, not captured. POS billing is paused until payment capture is completed.</p> : prepaidAmountMismatch ? <p className="mt-3 rounded-lg bg-[#fff3e8] p-3 text-xs text-[#9a4934]">This prepaid order has an adjusted amount because some items are unavailable. Billing is paused until the refund/adjustment is handled.</p> : collectCodAtDelivery ? <p className="mt-3 rounded-lg bg-[#fff7e7] p-3 text-xs text-[#805b1c]">COD order: create the bill now without collecting money. Record cash / UPI / card collection from Payments when the delivery is handed over.</p> : alreadyPaid ? <p className="mt-3 rounded-lg bg-[#f2f6f0] p-3 text-xs text-[#315e45]">Online order is already paid at the full amount. No additional payment will be collected.</p> : <div className="mt-3"><div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold text-[#526257]">Record payment at POS</p><button type="button" onClick={()=>setSplitTender(v=>!v)} className="rounded-full border border-[#dbe3d7] px-3 py-1.5 text-[10px] font-semibold text-[#315e45]">{splitTender?"Single payment":"Split payment"}</button></div>{!splitTender?<><div className="mt-2 grid grid-cols-3 gap-2">{(["cash","upi","card","bank_transfer","cheque","wallet","other"] as const).map(method=><button key={method} type="button" onClick={()=>setPaymentMethod(method)} className={paymentMethod===method?"rounded-lg bg-[#1d4837] px-2 py-2 text-xs font-semibold capitalize text-white":"rounded-lg border border-[#dbe3d7] px-2 py-2 text-xs font-semibold capitalize text-[#526257]"}>{method.replaceAll("_"," ")}</button>)}</div>{["upi","card","bank_transfer","cheque"].includes(paymentMethod)?<label className="mt-2 block text-[11px] font-semibold text-[#526257]">UTR / payment reference (optional)<input value={paymentReferences[paymentMethod]||""} onChange={e=>setPaymentReferences(v=>({...v,[paymentMethod]:e.target.value}))} maxLength={100} className="mt-1 w-full rounded-lg border border-[#dbe3d7] px-3 py-2 text-sm"/></label>:null}</>:<div className="mt-2 grid gap-2 rounded-lg bg-[#f6f8f3] p-3 sm:grid-cols-2">{(["cash","upi","card","bank_transfer","cheque","wallet","other"] as const).map(method=><label key={method} className="text-[11px] font-semibold capitalize text-[#526257]">{method.replaceAll("_"," ")} (₹)<input type="number" min="0" step="0.01" value={tenderAmounts[method]} onChange={e=>setTenderAmounts(v=>({...v,[method]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#dbe3d7] bg-white px-2 py-2 text-sm"/>{["upi","card","bank_transfer","cheque"].includes(method)?<input value={paymentReferences[method]||""} onChange={e=>setPaymentReferences(v=>({...v,[method]:e.target.value}))} maxLength={120} placeholder="UTR / reference (optional)" className="mt-1 w-full rounded-lg border border-[#dbe3d7] bg-white px-2 py-2 text-xs"/>:null}</label>)}<p className="text-[10px] text-[#718176] sm:col-span-2">All payment modes together must equal the adjusted bill total.</p></div>}</div>}
        <button type="button" onClick={() => void createBill()} disabled={saving || !acceptedLines.length || total<=0 || paymentAuthorized || prepaidAmountMismatch} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1d4837] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"><CheckCircle2 className="h-4 w-4" />{saving ? "Creating POS bill…" : collectCodAtDelivery ? "Create POS bill · collect COD on delivery" : "Create POS bill & consume reserved stock"}</button>
        <p className="mt-2 text-[10px] leading-4 text-[#718176]">This action is atomic: bill, inventory ledger and order billing status succeed together or all roll back. Immediate payments are recorded with the bill; COD is collected later at delivery. Each online order can be billed only once.</p>
      </div> : null}
    </div>}
  </section>;
}
