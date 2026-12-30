import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { CustomerMobileNav } from "@/components/CustomerMobileNav";
import { CustomerDeliveryBatchPanel } from "@/components/CustomerDeliveryBatchPanel";
import { CustomerDeliveryTrackingMap } from "@/components/CustomerDeliveryTrackingMap";
import { CustomerOrderReturnPanel } from "@/components/CustomerOrderReturnPanel";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { ArrowLeft, Clock3, RefreshCw, ShoppingBag, Store, Truck } from "lucide-react";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type CheckoutGroup = { id: string; checkout_number: string; payment_status: string; grand_total_paise: number; created_at: string };
type StoreOrder = { id: string; checkout_group_id: string; order_number: string; status: string; payment_status: string; billing_status: string; grand_total_paise: number; billed_total_paise: number | null; created_at: string };
type OrderItem = { id: string; store_order_id: string; store_id: string; sku_id: string; product_title_snapshot: string; quantity: number; accepted_quantity: number; unavailable_quantity: number; billed_quantity:number; quantity_unit_snapshot: string };
type TimelineEvent = { id: string; store_order_id: string; event_type: string; new_status: string; created_at: string };
type SubstitutionProposal = { id: string; store_order_id: string; source_order_item_id: string; product_title_snapshot: string; brand_name_snapshot: string | null; sku_code_snapshot: string; pack_size_snapshot: string | null; quantity_unit_snapshot: string; quantity: number; unit_price_paise: number; status: string; created_at: string };
type CustomerNotification = { id:string; title:string; body:string; notification_type:string; target_path:string; created_at:string; read_at:string|null };
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise) / 100);
const when = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const label = (value: string) => value.replaceAll("_", " ");
const eventTitle = (event: TimelineEvent) => {
  const batchEventTitles: Record<string, string> = {
    delivery_batch_created: "Delivery batch created",
    delivery_batch_dispatched: "Delivery batch dispatched",
    delivery_batch_delivered: "Delivery batch delivered",
    delivery_batch_cancelled: "Staged delivery batch cancelled",
    delivery_batch_failed: "Delivery attempt failed; store will arrange another trip",
  };
  if (batchEventTitles[event.event_type]) return batchEventTitles[event.event_type];
  if (event.event_type === "delivery_assigned") return "Delivery team assigned";
  if (event.event_type === "delivered") return "Order delivered";
  if (event.event_type === "out_for_delivery") return "Order is on the way";
  if (event.event_type === "ready_for_dispatch") return "Order ready for dispatch";
  if (event.event_type === "substitution_proposed") return "Replacement suggested by store";
  if (event.event_type === "substitution_accepted") return "Replacement approved";
  if (event.event_type === "substitution_rejected") return "Replacement declined";
  return label(event.new_status || event.event_type);
};
const stages = ["placed", "accepted", "preparing", "ready_for_dispatch", "out_for_delivery", "delivered"];
const progress = (status: string) => status === "rejected" || status === "cancelled" ? -1 : stages.indexOf(status);

export default function CustomerOrders() {
  const { user, loading: authLoading } = useSupabaseAuth();
  const [groups, setGroups] = useState<CheckoutGroup[]>([]);
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [proposals, setProposals] = useState<SubstitutionProposal[]>([]);
  const [decisionBusy, setDecisionBusy] = useState<string | null>(null);
  const [reorderBusy, setReorderBusy] = useState<string | null>(null);
  const [deliveryCodes, setDeliveryCodes] = useState<Record<string, string>>({});
  const [batchCounts, setBatchCounts] = useState<Record<string, number>>({});
  const onBatchesChange = useCallback((orderId: string, count: number) => {
    setBatchCounts(current => current[orderId] === count ? current : { ...current, [orderId]: count });
  }, []);
  const [notifications, setNotifications] = useState<CustomerNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const loadSequence = useRef(0);
  const actionSequence = useRef(0);
  const loadedUserId = useRef<string | null>(null);
  const showHistory = new URLSearchParams(window.location.search).get("view") === "all";
  const visibleOrders = useMemo(() => showHistory ? orders : orders.filter(order => ["placed", "accepted", "preparing", "ready_for_dispatch", "out_for_delivery"].includes(order.status)), [orders, showHistory]);
  const visibleGroups = useMemo(() => groups.filter(group => visibleOrders.some(order => order.checkout_group_id === group.id)), [groups, visibleOrders]);

  useEffect(() => {
    const requestedOrderId = new URLSearchParams(window.location.search).get("orderId");
    if (!requestedOrderId || !orders.some(order => order.id === requestedOrderId)) return;
    document.getElementById(`customer-order-${requestedOrderId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [orders]);

  const load = useCallback(async (quiet = false) => {
    const sequence = ++loadSequence.current;
    if (!user) {
      actionSequence.current += 1;
      loadedUserId.current = null;
      setGroups([]); setOrders([]); setItems([]); setEvents([]); setProposals([]); setNotifications([]);
      setLoading(false); setRefreshing(false); setError("");
      return;
    }
    if (loadedUserId.current !== user.id) {
      actionSequence.current += 1;
      loadedUserId.current = user.id;
      setGroups([]); setOrders([]); setItems([]); setEvents([]); setProposals([]); setNotifications([]); setDeliveryCodes({});
    }
    if (quiet) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const supabase = getSupabaseClient();
      const { data: notificationRows, error: notificationError } = await supabase.from("user_notifications")
        .select("id,title,body,notification_type,target_path,created_at,read_at")
        .eq("recipient_user_id", user.id).order("created_at", { ascending: false }).limit(20);
      if (sequence !== loadSequence.current) return;
      if (notificationError) throw notificationError;
      setNotifications((notificationRows ?? []) as CustomerNotification[]);
      const { data: groupRows, error: groupError } = await supabase.from("checkout_groups")
        .select("id,checkout_number,payment_status,grand_total_paise,created_at")
        .eq("customer_id", user.id).order("created_at", { ascending: false }).limit(50);
      if (sequence !== loadSequence.current) return;
      if (groupError) throw groupError;
      const checkoutGroups = (groupRows ?? []) as CheckoutGroup[];
      setGroups(checkoutGroups);
      const groupIds = checkoutGroups.map(group => group.id);
      if (!groupIds.length) { setOrders([]); setItems([]); setEvents([]); setProposals([]); return; }
      const { data: orderRows, error: orderError } = await supabase.from("store_orders")
        .select("id,checkout_group_id,order_number,status,payment_status,billing_status,grand_total_paise,billed_total_paise,created_at")
        .eq("customer_id", user.id).in("checkout_group_id", groupIds).order("created_at", { ascending: false });
      if (sequence !== loadSequence.current) return;
      if (orderError) throw orderError;
      const storeOrders = (orderRows ?? []) as StoreOrder[];
      setOrders(storeOrders);
      const orderIds = storeOrders.map(order => order.id);
      if (!orderIds.length) { setItems([]); setEvents([]); setProposals([]); return; }
      const [itemResult, eventResult, proposalResult] = await Promise.all([
        supabase.from("store_order_items").select("id,store_order_id,store_id,sku_id,product_title_snapshot,quantity,accepted_quantity,unavailable_quantity,billed_quantity,quantity_unit_snapshot").in("store_order_id", orderIds).order("created_at"),
        supabase.rpc("get_lokli_order_timeline", { p_store_order_ids: orderIds }),
        supabase.from("store_order_substitution_proposals").select("id,store_order_id,source_order_item_id,product_title_snapshot,brand_name_snapshot,sku_code_snapshot,pack_size_snapshot,quantity_unit_snapshot,quantity,unit_price_paise,status,created_at").in("store_order_id", orderIds).order("created_at", { ascending: false }),
      ]);
      if (itemResult.error) throw itemResult.error;
      if (eventResult.error) throw eventResult.error;
      if (sequence !== loadSequence.current) return;
      if (proposalResult.error) throw proposalResult.error;
      setItems((itemResult.data ?? []) as OrderItem[]);
      setEvents((eventResult.data ?? []) as TimelineEvent[]);
      setProposals((proposalResult.data ?? []) as SubstitutionProposal[]);
    } catch (e) {
      if (sequence === loadSequence.current) setError(e instanceof Error ? e.message : "Order history could not be loaded.");
    } finally { if (sequence === loadSequence.current) { setLoading(false); setRefreshing(false); } }
  }, [user]);

  const reorder = async (order: StoreOrder, orderItems: OrderItem[]) => {
    if (!user || reorderBusy) return;
    if (order.status !== "delivered") return;
    const eligible = orderItems.filter(item => Number(item.billed_quantity || item.accepted_quantity || item.quantity) > 0);
    if (!eligible.length) { setError("There are no fulfilled items available to reorder from this order."); return; }
    setReorderBusy(order.id); setError("");
    let added = 0; const unavailable: string[] = [];
    try {
      for (const item of eligible) {
        const quantity = Number(item.billed_quantity || item.accepted_quantity || item.quantity);
        const { error: addError } = await getSupabaseClient().rpc("add_lokli_cart_item", {
          p_store_id: item.store_id, p_sku_id: item.sku_id, p_quantity: quantity,
        });
        if (addError) unavailable.push(item.product_title_snapshot);
        else added += 1;
      }
      if (added > 0) {
        window.dispatchEvent(new Event("lokli:cart-updated"));
        if (unavailable.length) {
          setError(`Added ${added} item(s). These could not be reordered because they may be unavailable or unpublished: ${unavailable.join(", ")}. Open your cart to review the available items.`);
        } else {
          window.location.assign("/customer/cart");
        }
      } else {
        setError(`No items could be reordered. They may be out of stock or no longer published: ${unavailable.join(", ")}.`);
      }
    } finally { setReorderBusy(null); }
  };

  const markNotificationRead = async (notificationId: string) => {
    const sequence = ++actionSequence.current;
    const userId = user?.id;
    if (!userId) return;
    try {
      const readAt = new Date().toISOString();
      const { error: updateError } = await getSupabaseClient().from("user_notifications")
        .update({ read_at: readAt }).eq("id", notificationId).eq("recipient_user_id", userId);
      if (sequence !== actionSequence.current || user?.id !== userId) return;
      if (updateError) throw updateError;
      setNotifications(current => current.map(item => item.id === notificationId ? { ...item, read_at: readAt } : item));
    } catch (err) {
      if (sequence === actionSequence.current && user?.id === userId) {
        setError(err instanceof Error ? err.message : "Notification could not be marked as read.");
      }
    }
  };

  const generateDeliveryCode = async (orderId: string) => {
    const sequence = ++actionSequence.current;
    const userId = user?.id;
    if (!userId) return;
    setDecisionBusy(orderId);
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("issue_lokli_delivery_otp", { p_store_order_id: orderId });
      if (sequence !== actionSequence.current || user?.id !== userId) return;
      if (rpcError) throw rpcError;
      const result = data as { code?: string; expires_at?: string } | null;
      if (!result || !/^\d{6}$/.test(result.code ?? "") || !result.expires_at) {
        throw new Error("The delivery service returned an invalid verification code. Please retry.");
      }
      setDeliveryCodes(current => ({ ...current, [orderId]: result.code! }));
    } catch (err) {
      if (sequence === actionSequence.current && user?.id === userId) {
        setError(err instanceof Error ? err.message : "Delivery code could not be generated.");
      }
    } finally {
      if (sequence === actionSequence.current && user?.id === userId) setDecisionBusy(null);
    }
  };

  const respondToSubstitution = async (proposalId: string, decision: "accept" | "reject") => {
    setDecisionBusy(proposalId);
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("respond_lokli_order_substitution", { p_proposal_id: proposalId, p_decision: decision });
      if (rpcError) throw rpcError;
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your response could not be saved.");
    } finally { setDecisionBusy(null); }
  };

  const cancelOrder = async (orderId: string) => {
    if (!window.confirm("Cancel this order? This is available only before the store accepts it.")) return;
    setDecisionBusy(orderId);
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("cancel_lokli_customer_order", { p_store_order_id: orderId, p_reason: "Customer cancelled before store acceptance" });
      if (rpcError) throw rpcError;
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order could not be cancelled.");
    } finally { setDecisionBusy(null); }
  };

  useEffect(() => {
    void load();
    if (!user) return;
    const supabase = getSupabaseClient();
    const channel = supabase.channel(`customer-orders-${user.id}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "store_orders",
        filter: `customer_id=eq.${user.id}`,
      }, () => { void load(true); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load, user]);

  if (authLoading) return <main className="mx-auto max-w-3xl p-6 text-sm text-[#68736a]">Checking your account…</main>;
  if (!user) return <main className="mx-auto max-w-3xl p-6 text-[#18233d]">
    <Link href="/customer" className="inline-flex items-center gap-2 text-sm text-[#6253c1]"><ArrowLeft className="h-4 w-4" /> Back to shopping</Link>
    <section className="mt-8 rounded-3xl border border-[#e3e8f1] bg-white p-7"><h1 className="text-2xl font-semibold">Your Lokli orders</h1><p className="mt-2 text-sm text-[#68736a]">Sign in to see orders placed from your account.</p><Link href="/auth" className="mt-5 inline-flex rounded-full bg-[#202c46] px-5 py-3 text-sm font-semibold text-white">Sign in</Link></section>
  </main>;

  return <main className="min-h-screen bg-[#f5f7fb] pb-24 text-[#18233d] sm:pb-6"><PlatformTopbar role="customer" /><div className="mx-auto max-w-4xl px-4 py-6 sm:px-7">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><Link href="/customer" className="inline-flex items-center gap-2 text-xs font-semibold text-[#55705b]"><ArrowLeft className="h-4 w-4" /> Continue shopping</Link><p className="mt-4 text-[10px] font-semibold uppercase tracking-[.16em] text-[#6d836f]">Customer account</p><h1 className="mt-1 text-3xl font-semibold tracking-[-.04em]">{showHistory ? "My Orders" : "Current Orders"}</h1><p className="mt-1 text-sm text-[#68736a]">{showHistory ? "All current and previous orders, including delivered and cancelled orders." : "Only orders that are still in progress are shown here."}</p></div><button type="button" onClick={() => void load(true)} disabled={refreshing || loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} /> Refresh</button></div>
    {error ? <p role="alert" className="mt-5 rounded-xl bg-[#fff1e8] p-4 text-sm text-[#9a4934]">{error}</p> : null}
    {notifications.length ? <section className="mt-5 rounded-2xl border border-[#e3e8f1] bg-white p-4"><div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Order updates</h2><span className="text-[11px] text-[#8792a8]">{notifications.filter(n=>!n.read_at).length} unread</span></div><div className="mt-3 space-y-2">{notifications.slice(0,8).map(item=><article key={item.id} className={`rounded-xl p-3 ${item.read_at?"bg-[#f7f9f5]":"bg-[#eff6ec]"}`}><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold">{item.title}</p><p className="mt-1 text-xs text-[#68736a]">{item.body}</p><p className="mt-1 text-[10px] text-[#89938a]">{when(item.created_at)}</p></div>{!item.read_at?<button type="button" onClick={()=>void markNotificationRead(item.id)} className="shrink-0 text-[10px] font-semibold text-[#6253c1]">Mark read</button>:null}</div></article>)}</div></section>:null}
    {loading ? <p className="mt-6 rounded-2xl bg-white p-8 text-center text-sm text-[#8792a8]">Loading your orders…</p> : visibleGroups.length === 0 ? <section className="mt-6 rounded-2xl border border-dashed border-[#cbd8c8] bg-white p-8 text-center"><Store className="mx-auto h-8 w-8 text-[#719078]" /><h2 className="mt-3 font-semibold">{showHistory ? "No orders yet" : "No current orders"}</h2><p className="mt-1 text-sm text-[#68736a]">{showHistory ? "Your orders will appear here after checkout." : "You have no orders waiting for fulfilment right now. Previous orders are available in Account → My Orders."}</p><Link href="/customer" className="mt-4 inline-flex rounded-full bg-[#202c46] px-4 py-2.5 text-xs font-semibold text-white">Explore local stores</Link></section> : <div className="mt-6 space-y-5">
      {visibleGroups.map(group => { const groupOrders = visibleOrders.filter(order => order.checkout_group_id === group.id); return <section key={group.id} className="rounded-2xl border border-[#e3e8f1] bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#edf0ea] pb-4"><div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#8792a8]">Checkout</p><h2 className="mt-1 text-lg font-semibold">{group.checkout_number}</h2><p className="mt-1 text-xs text-[#8792a8]">{when(group.created_at)} · {groupOrders.length} store order(s)</p></div><div className="text-right"><p className="text-lg font-bold">{money(group.grand_total_paise)}</p><p className="text-xs capitalize text-[#8792a8]">Payment {group.payment_status}</p></div></div>
        <div className="mt-4 space-y-4">{groupOrders.map(order => { const orderItems = items.filter(item => item.store_order_id === order.id); const timeline = events.filter(event => event.store_order_id === order.id); const current = progress(order.status); const finalAmount = order.billed_total_paise ?? order.grand_total_paise; return <article id={`customer-order-${order.id}`} tabIndex={-1} key={order.id} className="rounded-xl border border-[#e6ebe3] bg-[#fbfcf9] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[10px] uppercase tracking-wide text-[#8792a8]">Local store order</p><h3 className="mt-1 font-semibold">{order.order_number}</h3><Link href={`/support?referenceType=store_order&referenceId=${encodeURIComponent(order.id)}`} className="mt-1 inline-flex text-[10px] font-semibold text-[#315e45] underline underline-offset-2">Report an issue about this order</Link></div><span className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${current < 0 ? "bg-[#fff0e9] text-[#a14a33]" : "bg-[#eaf3e7] text-[#6253c1]"}`}>{label(order.status)}</span></div>
          {current >= 0 ? <div className="mt-4 grid grid-cols-6 gap-1" aria-label={`Order progress: ${label(order.status)}`}>{stages.map((stage,index) => <div key={stage} className="min-w-0"><div className={`h-1.5 rounded-full ${index <= current ? "bg-[#4d8058]" : "bg-[#e1e7de]"}`} /><p className={`mt-2 text-center text-[8px] capitalize leading-3 sm:text-[10px] ${index === current ? "font-bold text-[#6253c1]" : "text-[#8a958b]"}`}>{stage === "ready_for_dispatch" ? "Ready" : stage === "out_for_delivery" ? "On way" : stage}</p></div>)}</div> : <p className="mt-3 text-xs text-[#9a4934]">This store could not fulfil this order.</p>}
          <div className="mt-4 space-y-2">{orderItems.map(item => <div key={item.id} className="flex flex-wrap justify-between gap-2 text-xs"><span>{item.product_title_snapshot} · {Number(item.quantity)} {item.quantity_unit_snapshot}</span><span className="text-[#68736a]">{Number(item.accepted_quantity)} accepted{Number(item.unavailable_quantity) > 0 ? ` · ${Number(item.unavailable_quantity)} unavailable` : ""}</span></div>)}</div>{proposals.filter(proposal=>proposal.store_order_id===order.id).map(proposal=><div key={proposal.id} className="mt-4 rounded-xl border border-[#cbdcc8] bg-[#f2f8ef] p-3"><p className="text-xs font-semibold text-[#6253c1]">Store suggested a replacement</p><p className="mt-1 text-sm font-semibold">{proposal.product_title_snapshot} {proposal.pack_size_snapshot ? `· ${proposal.pack_size_snapshot}` : ""}</p><p className="mt-1 text-xs text-[#526b56]">{Number(proposal.quantity)} {proposal.quantity_unit_snapshot} · {money(proposal.unit_price_paise)} per unit</p><p className="mt-1 text-[11px] capitalize text-[#8792a8]">Status: {label(proposal.status)}</p>{proposal.status==="pending" ? <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={decisionBusy===proposal.id} onClick={()=>void respondToSubstitution(proposal.id,"accept")} className="rounded-full bg-[#202c46] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Approve replacement</button><button type="button" disabled={decisionBusy===proposal.id} onClick={()=>void respondToSubstitution(proposal.id,"reject")} className="rounded-full border border-[#cbdcc8] bg-white px-4 py-2 text-xs font-semibold text-[#6253c1] disabled:opacity-50">Decline</button></div>:null}</div>)}{order.status==="placed" ? <div className="mt-4"><button type="button" disabled={decisionBusy===order.id} onClick={()=>void cancelOrder(order.id)} className="rounded-full border border-[#e8c7b8] bg-[#fff2eb] px-4 py-2 text-xs font-semibold text-[#934b35] disabled:opacity-50">Cancel before store acceptance</button></div>:null}
          <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-[#e7ece4] pt-3 text-sm"><span className="text-[#68736a]">Order total · {order.billing_status === "billed" ? "Final bill" : "Checkout estimate"}</span><strong>{money(finalAmount)}</strong></div>
          {order.status === "out_for_delivery" ? <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#cbdcc8] bg-[#eff6ec] p-3"><Truck className="mt-0.5 h-5 w-5 shrink-0 text-[#6253c1]" /><div><p className="text-sm font-semibold text-[#6253c1]">Your order is on the way</p><p className="mt-1 text-xs text-[#55705b]">The store has handed your billed order to its delivery team. This page updates as the store confirms progress.</p></div></div> : null}
          {order.status === "out_for_delivery" ? <CustomerDeliveryTrackingMap orderId={order.id} /> : null}
          {["out_for_delivery", "delivered"].includes(order.status) ? <CustomerDeliveryBatchPanel orderId={order.id} onBatchesChange={onBatchesChange} /> : null}
          {order.status === "out_for_delivery" && (batchCounts[order.id] ?? 0) === 0 ? <div className="mt-3 rounded-xl border border-[#cbdcc8] bg-white p-4"><p className="text-sm font-semibold">Delivery verification code</p><p className="mt-1 text-xs text-[#68736a]">Generate a one-time code and share it with the assigned delivery person only when your order reaches you. It expires in 30 minutes.</p>{deliveryCodes[order.id] ? <p className="mt-3 rounded-lg bg-[#eff6ec] px-4 py-3 text-center text-2xl font-bold tracking-[.35em] text-[#6253c1]">{deliveryCodes[order.id]}</p> : null}<button type="button" disabled={decisionBusy===order.id} onClick={()=>void generateDeliveryCode(order.id)} className="mt-3 rounded-full bg-[#202c46] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{deliveryCodes[order.id]?"Generate a new code":"Generate delivery code"}</button></div> : null}
          {order.status === "delivered" ? <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#cbdcc8] bg-[#eff6ec] p-3"><Truck className="mt-0.5 h-5 w-5 shrink-0 text-[#6253c1]" /><div><p className="text-sm font-semibold text-[#6253c1]">Order delivered</p><p className="mt-1 text-xs text-[#55705b]">The store has confirmed delivery.</p></div></div> : null}
          {order.status === "delivered" ? <div className="mt-3 grid gap-2 sm:grid-cols-2"><button type="button" onClick={()=>void reorder(order,orderItems)} disabled={reorderBusy===order.id || !orderItems.length} className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6726ba] to-[#a13ec0] px-4 py-3 text-sm font-extrabold text-white shadow-md disabled:opacity-50"><ShoppingBag className="h-4 w-4"/>{reorderBusy===order.id?"Adding items…":"Reorder"}</button><CustomerOrderReturnPanel orderId={order.id} items={orderItems} /></div> : null}
          {timeline.length ? <div className="mt-4 border-t border-[#e7ece4] pt-3"><h4 className="text-xs font-semibold">Status & delivery history</h4><div className="mt-3 space-y-3">{timeline.map(event => <div key={event.id} className="flex items-start gap-2 text-xs"><Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8792a8]" /><div><p className="font-semibold capitalize">{eventTitle(event)}</p><p className="mt-0.5 text-[#8792a8]">{when(event.created_at)}</p></div></div>)}</div></div> : <p className="mt-3 text-[11px] text-[#8792a8]">Status history will appear after the store processes this order.</p>}
        </article>; })}</div>
      </section>; })}
    </div>}
    <p className="mt-5 flex items-center gap-2 text-[11px] text-[#8792a8]"><Truck className="h-3.5 w-3.5" /> Each store order is shown independently. Other customers’ or stores’ private operational data is not displayed.</p>
  </div><CustomerMobileNav active="orders" /></main>;
}
