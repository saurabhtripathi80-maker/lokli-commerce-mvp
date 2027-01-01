import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowLeft, Clock3, RefreshCw, Search, Tag, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";

type Customer = {
  customer_id: string; customer_name: string; customer_phone: string | null;
  order_count: number; delivered_order_count: number; total_spend_paise: number;
  average_order_paise: number; last_order_at: string | null; segment: "new" | "repeat" | "loyal" | "inactive";
  tags: string[]; internal_notes: string | null;
};
type CustomerOrder = {
  store_order_id: string; order_number: string; order_status: string; payment_status: string;
  billing_status: string; order_total_paise: number; order_date: string; item_count: number;
};
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value || 0) / 100);
const date = (value: string | null) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(value)) : "No completed purchase";
const panel = "rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5";
const input = "mt-1 w-full rounded-xl border border-[#d9e1d7] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#7fa184]";

export function SupabaseRetailerCustomers({ storeId, storeName, canManage }: { storeId: string; storeName: string; canManage: boolean }) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [history, setHistory] = useState<CustomerOrder[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState("all");
  const [tags, setTags] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("get_lokli_store_customers", { p_store_id: storeId });
      if (rpcError) throw rpcError;
      const rows = (data ?? []) as Customer[];
      setCustomers(rows);
      setSelectedId(current => rows.some(row => row.customer_id === current) ? current : rows[0]?.customer_id ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Customer directory could not be loaded.");
    } finally { setLoading(false); }
  }, [storeId]);

  const selected = customers.find(row => row.customer_id === selectedId) ?? null;
  useEffect(() => { void load(); }, [load]);

  useEffect(() => { setTags(selected?.tags.join(", ") ?? ""); setNotes(selected?.internal_notes ?? ""); }, [selectedId, selected?.internal_notes, selected?.tags]);

  const loadHistory = useCallback(async () => {
    if (!selectedId) { setHistory([]); return; }
    setHistoryLoading(true);
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("get_lokli_store_customer_orders", { p_store_id: storeId, p_customer_id: selectedId });
      if (rpcError) throw rpcError;
      setHistory((data ?? []) as CustomerOrder[]);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Purchase history could not be loaded."); }
    finally { setHistoryLoading(false); }
  }, [storeId, selectedId]);
  useEffect(() => { void loadHistory(); }, [loadHistory]);

  // Refresh both the customer directory and the selected customer's history
  // when an online order is created or its status changes.
  useEffect(() => {
    const db = getSupabaseClient();
    const channel = db.channel("retailer-customer-orders-" + storeId)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "store_orders",
        filter: "store_id=eq." + storeId,
      }, () => { void load(); void loadHistory(); })
      .subscribe();
    return () => { void db.removeChannel(channel); };
  }, [storeId, load, loadHistory]);

  const filtered = useMemo(() => customers.filter(customer => {
    const matchesQuery = [customer.customer_name, customer.customer_phone ?? "", ...customer.tags].join(" ").toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (segment === "all" || customer.segment === segment);
  }), [customers, query, segment]);
  const totals = useMemo(() => ({
    customers: customers.length,
    repeat: customers.filter(c => c.order_count >= 2).length,
    revenue: customers.reduce((sum, c) => sum + Number(c.total_spend_paise), 0),
    inactive: customers.filter(c => c.segment === "inactive").length,
  }), [customers]);

  const save = async () => {
    if (!selected || !canManage) return;
    const normalizedTags = tags.split(",").map(tag => tag.trim()).filter(Boolean);
    if (normalizedTags.length > 10 || normalizedTags.some(tag => tag.length > 32)) { toast.error("Use up to 10 tags, each 32 characters or fewer."); return; }
    setSaving(true);
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("save_lokli_store_customer_profile", {
        p_store_id: storeId, p_customer_id: selected.customer_id, p_tags: normalizedTags, p_internal_notes: notes.trim() || null,
      });
      if (rpcError) throw rpcError;
      toast.success("Store customer details saved.");
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Customer details could not be saved."); }
    finally { setSaving(false); }
  };

  return <main className="min-h-screen bg-[#f4f6f1] text-[#20382c]">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#6d836f]">Retailer · Customer relationships</p><h2 className="mt-1 text-2xl font-semibold">{storeName} customers</h2><p className="mt-1 text-sm text-[#718176]">Customers who have placed an order with this store</p></div>
      <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />Refresh</button>
    </div>
    {error ? <p role="alert" className="mt-4 rounded-xl bg-[#fff0e9] p-3 text-sm text-[#9a4934]"><AlertCircle className="mr-2 inline h-4 w-4" />{error}</p> : null}
    <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <article className={panel}><p className="text-xs text-[#718176]">Store customers</p><p className="mt-2 text-2xl font-semibold">{totals.customers.toLocaleString("en-IN")}</p></article>
      <article className={panel}><p className="text-xs text-[#718176]">Repeat customers</p><p className="mt-2 text-2xl font-semibold">{totals.repeat.toLocaleString("en-IN")}</p></article>
      <article className={panel}><p className="text-xs text-[#718176]">Recorded order value</p><p className="mt-2 text-2xl font-semibold">{money(totals.revenue)}</p></article>
      <article className={panel}><p className="text-xs text-[#718176]">Inactive 30+ days</p><p className="mt-2 text-2xl font-semibold">{totals.inactive.toLocaleString("en-IN")}</p></article>
    </section>
    <div className="mt-5 grid gap-4 xl:grid-cols-[.85fr_1.15fr]">
      <section className={panel}>
        <label className="flex items-center gap-2 rounded-xl border border-[#d9e1d7] px-3"><Search className="h-4 w-4 text-[#718176]" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search name, phone or tag" className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none" /></label>
        <div className="mt-3 flex flex-wrap gap-2">{[["all","All"],["new","New"],["repeat","Repeat"],["loyal","Loyal"],["inactive","Inactive"]].map(([value,label]) => <button key={value} onClick={() => setSegment(value)} className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${segment===value?"bg-[#1d4837] text-white":"bg-[#eef2eb] text-[#5c6f60]"}`}>{label}</button>)}</div>
        {loading ? <p className="py-8 text-center text-sm text-[#718176]">Loading store customers…</p> : filtered.length ? <div className="mt-3 max-h-[650px] space-y-2 overflow-y-auto">{filtered.map(customer => <button key={customer.customer_id} onClick={() => setSelectedId(customer.customer_id)} className={`w-full rounded-xl border p-3 text-left ${selectedId===customer.customer_id?"border-[#8eaf91] bg-[#f0f7ed]":"border-[#edf0e9] bg-white hover:bg-[#f7f9f5]"}`}><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-semibold">{customer.customer_name}</p><p className="mt-1 text-[11px] text-[#718176]">{customer.customer_phone || "Phone not provided"}</p></div><span className="rounded-full bg-[#eef3eb] px-2 py-1 text-[10px] font-semibold capitalize">{customer.segment}</span></div><div className="mt-3 flex justify-between text-[11px] text-[#68736a]"><span>{customer.order_count} orders</span><strong>{money(customer.total_spend_paise)}</strong></div></button>)}</div> : <div className="py-9 text-center"><UsersRound className="mx-auto h-8 w-8 text-[#9aaa9b]" /><p className="mt-3 text-sm font-semibold">No customers found</p><p className="mt-1 text-xs text-[#718176]">{customers.length ? "Try another search or segment." : "Customers appear after they place an order with this store."}</p></div>}
      </section>
      <section className={panel}>
        {selected ? <>
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.13em] text-[#718176]">Customer profile</p><h3 className="mt-1 text-xl font-semibold">{selected.customer_name}</h3><p className="mt-1 text-xs text-[#718176]">{selected.customer_phone || "Phone not provided"} · Last order {date(selected.last_order_at)}</p></div><span className="rounded-full bg-[#eaf3e7] px-3 py-1.5 text-[10px] font-semibold capitalize">{selected.segment}</span></div>
          {selected.customer_phone ? <a href={`tel:${selected.customer_phone}`} className="mt-3 inline-flex rounded-full border border-[#d8ddd3] px-3 py-2 text-xs font-semibold text-[#315e45]">Call customer</a> : null}
          <div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-[#f5f8f2] p-3"><p className="text-[10px] text-[#718176]">Total orders</p><p className="mt-1 text-lg font-semibold">{selected.order_count}</p></div><div className="rounded-xl bg-[#f5f8f2] p-3"><p className="text-[10px] text-[#718176]">Order value</p><p className="mt-1 text-lg font-semibold">{money(selected.total_spend_paise)}</p></div><div className="rounded-xl bg-[#f5f8f2] p-3"><p className="text-[10px] text-[#718176]">Average order</p><p className="mt-1 text-lg font-semibold">{money(selected.average_order_paise)}</p></div></div>
          <div className="mt-5 border-t border-[#e7ebe4] pt-4"><h4 className="text-sm font-semibold">Recent purchase history</h4>{historyLoading?<p className="py-4 text-xs text-[#718176]">Loading history…</p>:history.length?<div className="mt-2 divide-y divide-[#edf0e9]">{history.map(order=><article key={order.store_order_id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><p className="text-xs font-semibold">{order.order_number}</p><p className="mt-1 text-[10px] capitalize text-[#718176]">{date(order.order_date)} · {order.item_count} line items · {order.order_status.replaceAll("_"," ")}</p></div><div className="text-right"><p className="text-xs font-semibold">{money(order.order_total_paise)}</p><p className="mt-1 text-[10px] capitalize text-[#718176]">{order.payment_status}</p></div></article>)}</div>:<p className="py-4 text-xs text-[#718176]">No purchase history available.</p>}</div>
          <div className="mt-5 border-t border-[#e7ebe4] pt-4"><h4 className="text-sm font-semibold">Store-only relationship notes</h4><p className="mt-1 text-[11px] text-[#718176]">Tags and notes are private to this store; they are not added to the customer’s public profile.</p><label className="mt-3 block text-[11px] font-semibold text-[#657469]">Tags (comma separated)<input disabled={!canManage} value={tags} onChange={e=>setTags(e.target.value)} placeholder="Regular, Monthly buyer" className={input}/></label><label className="mt-3 block text-[11px] font-semibold text-[#657469]">Internal notes<textarea disabled={!canManage} value={notes} onChange={e=>setNotes(e.target.value)} rows={3} maxLength={2000} placeholder="Store-specific service preferences or follow-up notes" className={input}/></label>{canManage?<div className="mt-3 flex justify-end"><button disabled={saving} onClick={()=>void save()} className="rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{saving?"Saving…":"Save customer details"}</button></div>:<p className="mt-2 text-[10px] text-[#718176]">You have read-only customer access.</p>}</div>
        </> : <div className="py-12 text-center text-sm text-[#718176]">Select a customer to view purchase history and store notes.</div>}
      </section>
    </div>
    <p className="mt-4 flex items-center gap-2 text-[11px] text-[#718176]"><Clock3 className="h-3.5 w-3.5" />Customer segments are derived from this store’s recorded order history only. No cross-store customer spend is shown.</p>
  </main>;
}
