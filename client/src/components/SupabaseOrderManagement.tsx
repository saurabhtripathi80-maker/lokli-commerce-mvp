import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Clock3, MessageCircle, PackageCheck, RefreshCw, Search, Truck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { Link } from "wouter";
import { RetailerCustomerReturns } from "@/components/RetailerCustomerReturns";
import { DeliveryPartnerLocationPublisher } from "@/components/DeliveryPartnerLocationPublisher";
import { RetailerDeliveryCompletionPanel } from "@/components/RetailerDeliveryCompletionPanel";

type StoreOrder = {
  id: string; order_number: string; status: string; payment_status: string; billing_status: string;
  item_subtotal_paise: number; grand_total_paise: number; tax_total_paise: number;
  delivery_address_snapshot: Record<string, string> | null; customer_note: string | null;
  created_at: string; accepted_at: string | null; delivered_at: string | null; delivery_assignee_user_id: string | null;
};
type DeliveryMember = { user_id: string; full_name: string; phone: string | null; role: string };
type OrderItem = {
  id: string; store_order_id: string; product_title_snapshot: string; sku_code_snapshot: string;
  quantity_unit_snapshot: string; quantity: number; unit_price_paise: number;
  line_total_paise: number; discount_paise: number; accepted_quantity: number; unavailable_quantity: number;
  reserved_quantity: number; fulfilment_status: string;
};
type OrderEvent = { id: string; event_type: string; previous_status: string | null; new_status: string; note: string | null; created_at: string };
type SubstitutionOption = { sku_id: string; offer_id: string; product_title: string; brand_name: string | null; sku_code: string; barcode: string | null; pack_size: string | null; quantity_unit: string; gst_rate: number; selling_price_paise: number; available_quantity: number };
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise) / 100);
const when = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const statusLabel = (status: string) => status.replaceAll("_", " ");
export function getOrderActionErrorMessage(error: unknown) {
  if (typeof error === "string" && error.trim()) return error;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string" && error.message.trim()) {
    return error.message;
  }
  return "The order status could not be updated. Refresh and try again.";
}
export const paymentStatusLabel = (status: string) => ({
  cod_due: "COD due",
  pending: "Payment pending",
  authorized: "Payment authorised",
  paid: "Paid",
  partially_refunded: "Partially refunded",
  refunded: "Refunded",
  failed: "Payment failed",
  cancelled: "Cancelled · no collection due",
}[status] ?? status.replaceAll("_", " "));

export function buildUnavailableItemsWhatsAppUrl(phone: string | null | undefined, orderNumber: string, items: { product_title_snapshot: string; unavailable_quantity: number; quantity_unit_snapshot: string }[]) {
  const digits = (phone ?? "").replace(/\D/g, "");
  const internationalNumber = digits.length === 10 ? `91${digits}` : digits.length === 11 && digits.startsWith("0") ? `91${digits.slice(1)}` : digits.length === 12 && digits.startsWith("91") ? digits : digits.length === 14 && digits.startsWith("0091") ? digits.slice(2) : "";
  const unavailable = items.filter(item => Number(item.unavailable_quantity) > 0);
  if (!internationalNumber || unavailable.length === 0) return null;
  const itemLines = unavailable.map(item => `• ${item.product_title_snapshot}: ${Number(item.unavailable_quantity)} ${item.quantity_unit_snapshot} unavailable`).join("\n");
  const message = `Namaste! Lokli order ${orderNumber} ke stock check mein kuch items available nahi mile — ${itemLines} — Kya hum available items deliver kar dein, ya aap substitute suggest karna chahenge? Kripya reply karke confirm karein. Dhanyavaad!`;
  return `https://wa.me/${internationalNumber}?text=${encodeURIComponent(message)}`;
}

export function SupabaseOrderManagement({ storeId, storeName, canManage }: { storeId: string; storeName: string; canManage: boolean }) {
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [events, setEvents] = useState<OrderEvent[]>([]);
  const [deliveryTeam, setDeliveryTeam] = useState<DeliveryMember[]>([]);
  const [deliveryAssignee, setDeliveryAssignee] = useState("");
  const [groupBuyingOrderIds, setGroupBuyingOrderIds] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [note, setNote] = useState("");
  const loadSequence = useRef(0);
  const loadedStoreId = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [substitutionSourceId, setSubstitutionSourceId] = useState<string | null>(null);
  const [substitutionOptions, setSubstitutionOptions] = useState<SubstitutionOption[]>([]);
  const [replacementSkuId, setReplacementSkuId] = useState("");
  const [replacementQuantity, setReplacementQuantity] = useState("1");
  const [substitutionBusy, setSubstitutionBusy] = useState(false);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    if (loadedStoreId.current !== storeId) {
      loadedStoreId.current = storeId;
      setOrders([]); setItems([]); setEvents([]); setDeliveryTeam([]); setDeliveryAssignee(""); setGroupBuyingOrderIds(new Set()); setSelectedId(null);
    }
    setLoading(true); setErrorMessage("");
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.from("store_orders")
        .select("id,order_number,status,payment_status,billing_status,item_subtotal_paise,grand_total_paise,tax_total_paise,delivery_address_snapshot,customer_note,created_at,accepted_at,delivered_at,delivery_assignee_user_id")
        .eq("store_id", storeId).order("created_at", { ascending: false }).limit(100);
      if (sequence !== loadSequence.current) return;
      if (error) throw error;
      const rows = (data ?? []) as StoreOrder[];
      setOrders(rows);
      const ids = rows.map(row => row.id);
      if (!ids.length) { setItems([]); setEvents([]); setGroupBuyingOrderIds(new Set()); setSelectedId(null); return; }
      const [itemResult, eventResult, groupBookingResult, deliveryTeamResult] = await Promise.all([
        supabase.from("store_order_items").select("id,store_order_id,product_title_snapshot,sku_code_snapshot,quantity_unit_snapshot,quantity,unit_price_paise,discount_paise,line_total_paise,accepted_quantity,unavailable_quantity,reserved_quantity,fulfilment_status")
          .eq("store_id", storeId).in("store_order_id", ids).order("created_at"),
        supabase.rpc("get_lokli_order_timeline", { p_store_order_ids: ids }),
        supabase.from("market_group_buy_bookings").select("store_order_id").in("store_order_id", ids),
        canManage ? supabase.rpc("get_lokli_delivery_team", { p_store_id: storeId }) : Promise.resolve({ data: [], error: null }),
      ]);
      if (sequence !== loadSequence.current) return;
      if (itemResult.error) throw itemResult.error;
      if (eventResult.error) throw eventResult.error;
      if (deliveryTeamResult.error) throw deliveryTeamResult.error;
      setDeliveryTeam((deliveryTeamResult.data ?? []) as DeliveryMember[]);
      setItems((itemResult.data ?? []) as OrderItem[]);
      setEvents((eventResult.data ?? []) as OrderEvent[]);
      // Best-effort source marker: a retailer must still be able to load orders if
      // booking-history visibility is unavailable under a restricted role.
      setGroupBuyingOrderIds(new Set((groupBookingResult.data ?? []).map(row => row.store_order_id).filter((id): id is string => typeof id === "string")));
      setSelectedId(current => current && ids.includes(current) ? current : ids[0]);
    } catch (error) {
      if (sequence === loadSequence.current) {
        const message = error instanceof Error ? error.message : "Store orders could not be loaded.";
        setErrorMessage(message); toast.error(message);
      }
    } finally { if (sequence === loadSequence.current) setLoading(false); }
  }, [storeId]);

  useEffect(() => {
    void load();
    const supabase = getSupabaseClient();
    const channel = supabase.channel(`retailer-orders-${storeId}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "store_orders",
        filter: `store_id=eq.${storeId}`,
      }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load, storeId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter(order => (statusFilter === "all" || order.status === statusFilter)
      && (!q || order.order_number.toLowerCase().includes(q) || (order.delivery_address_snapshot?.recipient_name ?? "").toLowerCase().includes(q)));
  }, [orders, query, statusFilter]);
  const selected = filtered.find(order => order.id === selectedId) ?? filtered[0] ?? null;
  const selectedItems = selected ? items.filter(item => item.store_order_id === selected.id) : [];
  const selectedEvents = selected ? events.filter(event => (event as OrderEvent & { store_order_id?: string }).store_order_id === selected.id) : [];
  useEffect(() => { setDeliveryAssignee(selected?.delivery_assignee_user_id ?? ""); }, [selected?.id, selected?.delivery_assignee_user_id]);
  const address = selected?.delivery_address_snapshot ?? {};
  const actions: Record<string, { action: string; label: string; icon: typeof CheckCircle2; style: string }[]> = {
    placed: [{ action: "accept", label: "Accept & check stock", icon: CheckCircle2, style: "bg-[#1d4837] text-white" }, { action: "reject", label: "Reject order", icon: XCircle, style: "border border-[#e5c6bd] bg-[#fff5f1] text-[#a14a33]" }],
    accepted: [{ action: "preparing", label: "Start preparing", icon: PackageCheck, style: "bg-[#1d4837] text-white" }, { action: "cancel", label: "Cancel order", icon: XCircle, style: "border border-[#e5c6bd] bg-[#fff5f1] text-[#a14a33]" }],
    preparing: [{ action: "ready_for_dispatch", label: "Mark ready", icon: PackageCheck, style: "bg-[#1d4837] text-white" }, { action: "cancel", label: "Cancel order", icon: XCircle, style: "border border-[#e5c6bd] bg-[#fff5f1] text-[#a14a33]" }],
    ready_for_dispatch: [{ action: "out_for_delivery", label: "Dispatch order", icon: Truck, style: "bg-[#1d4837] text-white" }, { action: "cancel", label: "Cancel order", icon: XCircle, style: "border border-[#e5c6bd] bg-[#fff5f1] text-[#a14a33]" }],
  };

  const assignDeliveryMember = async () => {
    if (!selected || !canManage || !deliveryAssignee) return;
    if (selected.status !== "ready_for_dispatch" || selected.billing_status !== "billed") {
      toast.error("Only billed orders marked ready for dispatch can be assigned.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await getSupabaseClient().rpc("assign_lokli_order_delivery", {
        p_store_order_id: selected.id,
        p_assignee_user_id: deliveryAssignee,
        p_note: note.trim() || null,
      });
      if (error) throw error;
      toast.success("Delivery team member assigned.");
      await load();
    } catch (error) {
      toast.error("Delivery assignment failed: " + getOrderActionErrorMessage(error));
    } finally { setBusy(false); }
  };

  const runAction = async (action: string) => {
    if (!selected || !canManage) return;
    if (action === "out_for_delivery" && !selected.delivery_assignee_user_id) {
      toast.error("Assign an active store delivery team member before dispatching this order.");
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await getSupabaseClient().rpc("manage_lokli_store_order", {
        p_store_order_id: selected.id, p_action: action, p_note: note.trim() || null,
      });
      if (error) throw error;
      const result = data as { status?: string };
      toast.success(`Order ${selected.order_number}: ${statusLabel(result.status ?? action)}.`);
      setNote("");
      await load();
    } catch (error) {
      toast.error("Order update failed: " + getOrderActionErrorMessage(error));
    } finally { setBusy(false); }
  };

  const openSubstitution = async (item: OrderItem) => {
    if (!selected || !canManage || Number(item.unavailable_quantity) <= 0) return;
    setSubstitutionBusy(true);
    setSubstitutionSourceId(item.id);
    setSubstitutionOptions([]);
    setReplacementSkuId("");
    setReplacementQuantity(String(item.unavailable_quantity));
    try {
      const { data, error } = await getSupabaseClient().rpc("get_lokli_order_substitution_catalog", {
        p_store_order_id: selected.id, p_source_order_item_id: item.id,
      });
      if (error) throw error;
      const options = (data ?? []) as SubstitutionOption[];
      setSubstitutionOptions(options);
      if (options.length) setReplacementSkuId(options[0].sku_id);
      else toast.info("No published replacement with available stock was found.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Replacement catalogue could not be loaded.");
      setSubstitutionSourceId(null);
    } finally { setSubstitutionBusy(false); }
  };

  const sendSubstitution = async () => {
    if (!selected || !substitutionSourceId || !replacementSkuId) return;
    setSubstitutionBusy(true);
    try {
      const { error } = await getSupabaseClient().rpc("create_lokli_order_substitution", {
        p_store_order_id: selected.id,
        p_source_order_item_id: substitutionSourceId,
        p_replacement_sku_id: replacementSkuId,
        p_quantity: Number(replacementQuantity),
      });
      if (error) throw error;
      toast.success("Replacement option sent. It will be billed only if the customer approves.");
      setSubstitutionSourceId(null); setSubstitutionOptions([]); setReplacementSkuId("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send replacement option.");
    } finally { setSubstitutionBusy(false); }
  };

  const counts = orders.reduce((result, order) => { result[order.status] = (result[order.status] ?? 0) + 1; return result; }, {} as Record<string, number>);
  const tabs = ["all", "placed", "accepted", "preparing", "ready_for_dispatch", "out_for_delivery", "delivered", "rejected", "cancelled"];

  return <section className="mt-6 text-[#20382c]">
    {canManage ? <RetailerCustomerReturns storeId={storeId} /> : null}
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Supabase · Store-scoped orders</p><h2 className="mt-2 text-3xl font-semibold tracking-[-.05em]">Order management</h2><p className="mt-1 text-sm text-[#68736a]">{storeName} · Latest 100 customer orders</p></div>
      <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" />Refresh</button>
    </header>
    <div className="mt-5 flex flex-wrap gap-2">{tabs.map(tab => <button key={tab} type="button" onClick={() => setStatusFilter(tab)} className={statusFilter === tab ? "rounded-full bg-[#1d4837] px-3 py-2 text-xs font-semibold text-white" : "rounded-full border border-[#dbe0d7] bg-white px-3 py-2 text-xs font-semibold text-[#68736a]"}>{tab === "all" ? "All" : statusLabel(tab)} <span className="ml-1 opacity-70">{tab === "all" ? orders.length : counts[tab] ?? 0}</span></button>)}</div>
    <label className="mt-4 flex max-w-xl items-center gap-2 rounded-xl border border-[#dbe0d7] bg-white px-3 py-2.5"><Search className="h-4 w-4 text-[#718176]" /><input aria-label="Search orders" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search order number or customer" className="w-full text-sm outline-none" /></label>
    {errorMessage ? <p className="mt-4 rounded-xl bg-[#fff1e8] p-4 text-sm text-[#9a4934]">Orders could not be loaded: {errorMessage}</p> : null}
    <div className="mt-5 grid gap-5 xl:grid-cols-[.85fr_1.15fr]">
      <div className="space-y-2">
        {loading ? <p className="rounded-2xl bg-white p-8 text-center text-sm text-[#718176]">Loading store orders…</p> : filtered.length ? filtered.map(order => <button type="button" key={order.id} onClick={() => setSelectedId(order.id)} className={selected?.id === order.id ? "w-full rounded-2xl border border-[#9fbea0] bg-[#eff6ec] p-4 text-left" : "w-full rounded-2xl border border-[#dbe0d7] bg-white p-4 text-left hover:bg-[#f8faf6]"}><div className="flex items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><strong className="text-sm">{order.order_number}</strong>{groupBuyingOrderIds.has(order.id) ? <span className="rounded-full bg-[#f0eaff] px-2 py-1 text-[10px] font-semibold text-[#6243a6]">Group Buying</span> : null}</div><span className="text-sm font-semibold">{money(order.grand_total_paise)}</span></div><div className="mt-2 flex justify-between gap-2 text-xs text-[#718176]"><span>{when(order.created_at)}</span><span className="capitalize">{statusLabel(order.status)}</span></div><p className="mt-2 text-xs text-[#68736a]">{order.delivery_address_snapshot?.recipient_name ?? "Customer order"} · {paymentStatusLabel(order.payment_status)}</p></button>) : <p className="rounded-2xl border border-dashed border-[#dbe0d7] bg-white p-8 text-center text-sm text-[#718176]">No orders match this filter.</p>}
      </div>
      <div className="min-w-0">
        {selected ? <article className="rounded-2xl border border-[#dbe0d7] bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#718176]">Store order</p>{groupBuyingOrderIds.has(selected.id) ? <span className="rounded-full bg-[#f0eaff] px-2.5 py-1 text-[10px] font-semibold text-[#6243a6]">Group Buying · COD</span> : null}</div><h3 className="mt-2 text-2xl font-semibold">{selected.order_number}</h3><p className="mt-1 text-xs text-[#718176]">{when(selected.created_at)} · Payment: {paymentStatusLabel(selected.payment_status)}</p></div><span className="rounded-full bg-[#eff6ec] px-3 py-1.5 text-xs font-semibold capitalize text-[#315e45]">{statusLabel(selected.status)}</span></div>
          <div className="mt-5 grid gap-3 rounded-xl bg-[#f7f9f5] p-4 sm:grid-cols-2"><div><p className="text-[10px] font-semibold uppercase tracking-wide text-[#718176]">Customer</p><p className="mt-1 text-sm font-semibold">{address.recipient_name ?? "Customer"}</p><p className="mt-1 text-xs text-[#68736a]">{address.phone ?? "Phone not available"}</p></div><div><p className="text-[10px] font-semibold uppercase tracking-wide text-[#718176]">Delivery address</p><p className="mt-1 text-sm">{[address.address_line1,address.address_line2,address.landmark,address.locality,address.city,address.postal_code].filter(Boolean).join(", ") || "Address not available"}</p></div></div>
          {selected.customer_note ? <p className="mt-3 rounded-xl border border-[#e8ece5] p-3 text-sm"><strong>Customer note:</strong> {selected.customer_note}</p> : null}
          <div className="mt-5"><h4 className="text-sm font-semibold">Items & stock availability</h4>{groupBuyingOrderIds.has(selected.id) ? <p className="mt-1 text-xs text-[#6243a6]">Deal prices are locked from the customer’s group booking. Line discounts show the saving against the regular price.</p> : null}<div className="mt-2 divide-y divide-[#edf0ea]">{selectedItems.map(item => <div key={item.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><div><p className="text-sm font-semibold">{item.product_title_snapshot}</p><p className="mt-1 text-[10px] text-[#718176]">{item.sku_code_snapshot} · {Number(item.quantity)} {item.quantity_unit_snapshot}</p></div><div className="text-right"><strong className="text-sm">{money(item.line_total_paise)}</strong>{Number(item.discount_paise)>0 ? <p className="mt-1 text-[10px] font-semibold text-[#6243a6]">Saved {money(Number(item.discount_paise))}</p> : null}</div></div><div className="mt-2 flex flex-wrap gap-2 text-[11px]"><span className="rounded-full bg-[#eef6ec] px-2 py-1 text-[#315e45]">Available: {Number(item.accepted_quantity)}</span><span className="rounded-full bg-[#fff5e7] px-2 py-1 text-[#8b652b]">Unavailable: {Number(item.unavailable_quantity)}</span><span className="rounded-full bg-[#f1f3ef] px-2 py-1 text-[#68736a]">Reserved: {Number(item.reserved_quantity)}</span></div>{canManage && Number(item.unavailable_quantity)>0 && ["accepted","preparing"].includes(selected.status) ? <div className="mt-2"><button type="button" disabled={substitutionBusy || selected.billing_status==="billed"} onClick={() => void openSubstitution(item)} className="rounded-full border border-[#cbdcc8] px-3 py-1.5 text-[11px] font-semibold text-[#315e45] disabled:opacity-50">Suggest replacement</button>{substitutionSourceId===item.id ? <div className="mt-3 grid gap-2 rounded-xl bg-[#f7f9f5] p-3"><label className="text-xs font-semibold">Replacement product<select value={replacementSkuId} onChange={event=>setReplacementSkuId(event.target.value)} className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-2 text-xs">{substitutionOptions.map(option=><option key={option.sku_id} value={option.sku_id}>{option.product_title} · {option.pack_size ?? option.sku_code} · {money(option.selling_price_paise)} · Stock {Number(option.available_quantity)}</option>)}</select></label><label className="text-xs font-semibold">Quantity<input type="number" min="0.001" max={Number(item.unavailable_quantity)} step="0.001" value={replacementQuantity} onChange={event=>setReplacementQuantity(event.target.value)} className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white p-2 text-xs" /></label><p className="text-[10px] text-[#718176]">Customer approval is mandatory. The replacement stock is reserved only after approval.</p><div className="flex gap-2"><button type="button" disabled={substitutionBusy || !replacementSkuId || Number(replacementQuantity)<=0 || Number(replacementQuantity)>Number(item.unavailable_quantity)} onClick={()=>void sendSubstitution()} className="rounded-full bg-[#1d4837] px-3 py-2 text-[11px] font-semibold text-white disabled:opacity-50">{substitutionBusy?"Sending…":"Send for approval"}</button><button type="button" onClick={()=>setSubstitutionSourceId(null)} className="rounded-full border px-3 py-2 text-[11px]">Close</button></div></div>:null}</div>:null}</div>)}</div></div>
          <div className="mt-4 flex justify-end border-t border-dashed border-[#dbe0d7] pt-4"><div className="w-full max-w-xs space-y-2 text-sm"><div className="flex justify-between"><span className="text-[#718176]">Subtotal</span><span>{money(selected.item_subtotal_paise)}</span></div><div className="flex justify-between"><span className="text-[#718176]">Tax</span><span>{money(selected.tax_total_paise)}</span></div><div className="flex justify-between text-base font-bold"><span>Total</span><span>{money(selected.grand_total_paise)}</span></div></div></div>
          {selected.status === "out_for_delivery" ? <><DeliveryPartnerLocationPublisher orderId={selected.id} status={selected.status} assigneeUserId={selected.delivery_assignee_user_id} />{canManage ? <RetailerDeliveryCompletionPanel orderId={selected.id} onCompleted={() => load()} /> : null}</> : null}
          {canManage && actions[selected.status]?.length ? <div className="mt-5 border-t border-[#edf0ea] pt-4">{selected.status === "ready_for_dispatch" && canManage ? <div className="mt-3 rounded-xl border border-[#dbe0d7] bg-[#f7f9f5] p-3"><label className="block text-xs font-semibold text-[#68736a]">Delivery team member<select value={deliveryAssignee} onChange={event => setDeliveryAssignee(event.target.value)} disabled={selected.billing_status !== "billed" || busy} className="mt-2 w-full rounded-lg border border-[#dbe0d7] bg-white p-3 text-sm"><option value="">Select active team member</option>{deliveryTeam.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name} · {member.role}{member.phone ? " · " + member.phone : ""}</option>)}</select></label><div className="mt-2 flex flex-wrap items-center gap-2"><button type="button" onClick={() => void assignDeliveryMember()} disabled={busy || !deliveryAssignee || selected.billing_status !== "billed" || deliveryAssignee === selected.delivery_assignee_user_id} className="rounded-full border border-[#b7cbb9] bg-white px-3 py-2 text-xs font-semibold text-[#315e45] disabled:opacity-50">{selected.delivery_assignee_user_id ? "Update assignment" : "Assign delivery member"}</button><span className="text-[11px] text-[#718176]">{selected.delivery_assignee_user_id ? "A delivery member is assigned." : "Assignment is required before dispatch."}</span></div>{deliveryTeam.length === 0 ? <p className="mt-2 text-xs text-[#9a4934]">No active delivery team member found. Add an active store team member first.</p> : null}</div> : null}<label className="block text-xs font-semibold text-[#68736a]">Internal order note (optional)<textarea value={note} onChange={event => setNote(event.target.value)} maxLength={500} rows={2} placeholder="Add a note for the order history…" className="mt-2 w-full rounded-xl border border-[#dbe0d7] p-3 text-sm outline-none focus:border-[#9fbea0]" /></label><div className="mt-3 flex flex-wrap gap-2">{actions[selected.status].map(action => { const Icon = action.icon; return <Fragment key={action.action}><button type="button" disabled={busy || (action.action === "out_for_delivery" && (selected.billing_status !== "billed" || !selected.delivery_assignee_user_id))} onClick={() => void runAction(action.action)} className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold disabled:opacity-50 ${action.style}`}><Icon className="h-3.5 w-3.5" />{busy ? "Updating…" : action.label}</button>{action.action === "out_for_delivery" && selected.billing_status !== "billed" ? <Link href="/retailer/pos" className="inline-flex items-center rounded-full border border-[#b7cbb9] bg-white px-4 py-2.5 text-xs font-semibold text-[#315e45]">Create POS bill</Link> : null}</Fragment>; })}</div><p className="mt-3 text-[11px] leading-5 text-[#718176]">Accepting an order checks live store stock and reserves only available quantities. Unavailable quantities are recorded separately; WhatsApp is always sent manually after retailer review.</p>{selected.status === "ready_for_dispatch" && !selected.delivery_assignee_user_id && selected.billing_status === "billed" ? <p role="status" className="mt-3 rounded-xl bg-[#fff5e7] p-3 text-xs text-[#8b652b]">Assign an active store delivery team member above before dispatching. This is required to track the delivery.</p> : null}{selected.status === "ready_for_dispatch" && selected.billing_status !== "billed" ? <p role="status" className="mt-3 rounded-xl bg-[#fff5e7] p-3 text-xs text-[#8b652b]">Dispatch is locked until this order is billed. Open POS / Billing, create the customer bill, then return here to dispatch.</p> : null}
            {selectedItems.some(item => Number(item.unavailable_quantity) > 0) ? (() => {
              const whatsappUrl = buildUnavailableItemsWhatsAppUrl(address.phone, selected.order_number, selectedItems);
              return whatsappUrl ? <a href={whatsappUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#b7d7c0] bg-[#edf8ef] px-4 py-2.5 text-xs font-semibold text-[#23633a]"><MessageCircle className="h-4 w-4" />Review unavailable items on WhatsApp</a> : <p className="mt-3 text-xs text-[#9a4934]">Customer mobile number is missing or invalid. Contact details must be corrected before sending an availability update.</p>;
            })() : null}</div> : null}
          {!canManage ? <p className="mt-5 rounded-xl bg-[#f7f9f5] p-3 text-xs text-[#68736a]">Read-only order access. A store owner, admin or manager must process this order.</p> : null}
          {selectedEvents.length ? <div className="mt-5 border-t border-[#edf0ea] pt-4"><h4 className="text-sm font-semibold">Order activity</h4><div className="mt-3 space-y-3">{selectedEvents.map(event => <div key={event.id} className="flex gap-3 text-xs"><Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#718176]" /><div><p className="font-semibold capitalize">{statusLabel(event.event_type)}</p><p className="mt-0.5 text-[#718176]">{when(event.created_at)}{event.note ? ` · ${event.note}` : ""}</p></div></div>)}</div></div> : null}
        </article> : <p className="rounded-2xl border border-dashed border-[#dbe0d7] bg-white p-8 text-center text-sm text-[#718176]">Select an order to review its details.</p>}
      </div>
    </div>
  </section>;
}
