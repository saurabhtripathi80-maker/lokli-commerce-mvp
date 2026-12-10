import { useCallback, useEffect, useMemo, useState } from "react";
import { Printer, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";

type Sale = {
  id: string; sale_number: string; status: string; item_subtotal_paise: number;
  discount_total_paise: number; tax_total_paise: number; delivery_fee_paise: number; grand_total_paise: number;
  created_at: string; cashier_id: string; customer_note: string | null; source_order_number: string | null;
};
type SaleItem = {
  id: string; sale_id: string; product_title_snapshot: string; sku_code_snapshot: string;
  barcode_snapshot: string | null; quantity_unit_snapshot: string; quantity: number;
  unit_price_paise: number; gross_line_paise: number; discount_paise: number;
  gst_rate_snapshot: number; tax_paise: number; line_total_paise: number;
};
type Payment = { id: string; sale_id: string; payment_method: string; amount_paise: number; reference_note: string | null; created_at: string };
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise) / 100);
const dateTime = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export function SupabasePosTransactions({ storeId, storeName }: { storeId: string; storeName: string }) {
  const [sales, setSales] = useState<Sale[]>([]);
  const [items, setItems] = useState<SaleItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setErrorMessage("");
    try {
      const supabase = getSupabaseClient();
      let request = supabase.from("pos_sales")
        .select("id,sale_number,status,item_subtotal_paise,discount_total_paise,tax_total_paise,delivery_fee_paise,grand_total_paise,created_at,cashier_id,customer_note,source_order_number")
        .eq("store_id", storeId).order("created_at", { ascending: false }).limit(100);
      if (from) request = request.gte("created_at", new Date(from + "T00:00:00").toISOString());
      if (to) request = request.lt("created_at", new Date(new Date(to + "T00:00:00").getTime() + 86400000).toISOString());
      const { data, error } = await request;
      if (error) throw error;
      const rows = (data ?? []) as Sale[];
      setSales(rows);
      const ids = rows.map(row => row.id);
      if (!ids.length) { setItems([]); setPayments([]); setSelected(null); return; }
      const [itemResult, paymentResult] = await Promise.all([
        supabase.from("pos_sale_items").select("id,sale_id,product_title_snapshot,sku_code_snapshot,barcode_snapshot,quantity_unit_snapshot,quantity,unit_price_paise,gross_line_paise,discount_paise,gst_rate_snapshot,tax_paise,line_total_paise").eq("store_id", storeId).in("sale_id", ids).order("created_at"),
        supabase.from("pos_payments").select("id,sale_id,payment_method,amount_paise,reference_note,created_at").eq("store_id", storeId).in("sale_id", ids).order("created_at"),
      ]);
      if (itemResult.error) throw itemResult.error;
      if (paymentResult.error) throw paymentResult.error;
      setItems((itemResult.data ?? []) as SaleItem[]);
      setPayments((paymentResult.data ?? []) as Payment[]);
      setSelected(current => current && ids.includes(current) ? current : ids[0]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load POS transactions.";
      setErrorMessage(message); toast.error(message);
    } finally { setLoading(false); }
  }, [storeId, from, to]);

  useEffect(() => { void load(); }, [load]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? sales.filter(s => s.sale_number.toLowerCase().includes(q) || s.status.toLowerCase().includes(q)) : sales;
  }, [sales, query]);
  const sale = sales.find(s => s.id === selected) ?? filtered[0] ?? null;
  const saleItems = sale ? items.filter(i => i.sale_id === sale.id) : [];
  const salePayments = sale ? payments.filter(p => p.sale_id === sale.id) : [];

  return <section className="mt-6 text-[#20382c]">
    <style>{`@media print { body * { visibility:hidden !important } #lokli-pos-receipt, #lokli-pos-receipt * { visibility:visible !important } #lokli-pos-receipt { position:absolute; inset:0; width:100%; padding:20px; background:white; color:black } .no-print { display:none !important } }`}</style>
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Supabase live records</p><h2 className="mt-2 text-3xl font-semibold tracking-[-.05em]">POS transactions</h2><p className="mt-1 text-sm text-[#68736a]">{storeName} · Latest 100 bills</p></div>
      <button type="button" onClick={() => void load()} disabled={loading} className="no-print inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" />Refresh</button>
    </header>
    <div className="no-print mt-5 grid gap-3 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:grid-cols-4">
      <label className="flex items-center gap-2 rounded-xl border border-[#dbe0d7] px-3 py-2 sm:col-span-2"><Search className="h-4 w-4 text-[#718176]" /><input aria-label="Search receipt number" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search receipt number or status" className="w-full text-sm outline-none" /></label>
      <label className="grid gap-1 text-[11px] font-semibold text-[#68736a]">From<input type="date" value={from} onChange={e => setFrom(e.target.value)} className="rounded-lg border border-[#dbe0d7] px-2 py-2 text-sm text-[#20382c]" /></label>
      <label className="grid gap-1 text-[11px] font-semibold text-[#68736a]">To<input type="date" value={to} onChange={e => setTo(e.target.value)} min={from || undefined} className="rounded-lg border border-[#dbe0d7] px-2 py-2 text-sm text-[#20382c]" /></label>
    </div>
    {errorMessage ? <p className="mt-4 rounded-xl bg-[#fff1e8] p-4 text-sm text-[#9a4934]">Transactions could not be loaded: {errorMessage}</p> : null}
    <div className="mt-5 grid gap-5 xl:grid-cols-[.85fr_1.15fr]">
      <div className="space-y-2">
        {loading ? <p className="rounded-2xl bg-white p-8 text-center text-sm text-[#718176]">Loading store bills…</p> : filtered.length ? filtered.map(row => <button type="button" key={row.id} onClick={() => setSelected(row.id)} className={sale?.id === row.id ? "w-full rounded-2xl border border-[#9fbea0] bg-[#eff6ec] p-4 text-left" : "w-full rounded-2xl border border-[#dbe0d7] bg-white p-4 text-left hover:bg-[#f8faf6]"}><div className="flex items-center justify-between gap-2"><strong className="text-sm">{row.sale_number}</strong><span className="text-xs font-semibold">{money(row.grand_total_paise)}</span></div><div className="mt-2 flex justify-between gap-2 text-xs text-[#718176]"><span>{dateTime(row.created_at)}</span><span className="capitalize">{row.status}</span></div></button>) : <p className="rounded-2xl border border-dashed border-[#dbe0d7] bg-white p-8 text-center text-sm text-[#718176]">No POS bills found for this filter.</p>}
      </div>
      <div className="min-w-0">
        {sale ? <article id="lokli-pos-receipt" className="rounded-2xl border border-[#dbe0d7] bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#718176]">Lokli · Retail POS receipt</p><h3 className="mt-2 text-2xl font-semibold">{storeName}</h3><p className="mt-1 text-xs text-[#718176]">{dateTime(sale.created_at)}</p></div><button type="button" onClick={() => window.print()} className="no-print inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white"><Printer className="h-3.5 w-3.5" />Print receipt</button></div>
          <div className="mt-5 border-y border-dashed border-[#dbe0d7] py-3"><div className="flex justify-between gap-3 text-sm"><span className="text-[#718176]">Receipt number</span><strong>{sale.sale_number}</strong></div><div className="mt-2 flex justify-between gap-3 text-sm"><span className="text-[#718176]">Status</span><strong className="capitalize">{sale.status}</strong></div>{sale.source_order_number ? <div className="mt-2 flex justify-between gap-3 text-sm"><span className="text-[#718176]">Online order</span><strong>{sale.source_order_number}</strong></div> : null}</div>
          <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b border-[#e8ece5] text-[#718176]"><th className="py-2 pr-2">Item</th><th className="px-2 py-2 text-right">Qty</th><th className="px-2 py-2 text-right">Rate</th><th className="py-2 pl-2 text-right">Amount</th></tr></thead><tbody>{saleItems.map(item => <tr key={item.id} className="border-b border-[#f0f2ee] align-top"><td className="py-3 pr-2"><strong>{item.product_title_snapshot}</strong><p className="mt-1 text-[10px] text-[#718176]">SKU {item.sku_code_snapshot}{item.barcode_snapshot ? " · " + item.barcode_snapshot : ""}</p><p className="text-[10px] text-[#718176]">GST {Number(item.gst_rate_snapshot)}%</p></td><td className="px-2 py-3 text-right">{Number(item.quantity)} {item.quantity_unit_snapshot}</td><td className="px-2 py-3 text-right">{money(item.unit_price_paise)}</td><td className="py-3 pl-2 text-right font-semibold">{money(item.line_total_paise)}</td></tr>)}</tbody></table></div>
          <div className="mt-4 ml-auto max-w-xs space-y-2 text-sm"><div className="flex justify-between"><span className="text-[#718176]">Item subtotal</span><span>{money(sale.item_subtotal_paise)}</span></div><div className="flex justify-between"><span className="text-[#718176]">Discount</span><span>{money(sale.discount_total_paise)}</span></div><div className="flex justify-between"><span className="text-[#718176]">GST / Tax</span><span>{money(sale.tax_total_paise)}</span></div>{sale.delivery_fee_paise > 0 ? <div className="flex justify-between"><span className="text-[#718176]">Delivery fee</span><span>{money(sale.delivery_fee_paise)}</span></div> : null}<div className="flex justify-between border-t border-dashed border-[#dbe0d7] pt-3 text-base font-bold"><span>Grand total</span><span>{money(sale.grand_total_paise)}</span></div></div>
          <div className="mt-5 border-t border-dashed border-[#dbe0d7] pt-4"><h4 className="text-xs font-semibold uppercase tracking-wide text-[#718176]">Payment records</h4>{salePayments.length ? salePayments.map(payment => <div key={payment.id} className="mt-2 flex justify-between gap-3 text-sm"><span className="capitalize">{payment.payment_method}{payment.reference_note ? " · " + payment.reference_note : ""}</span><strong>{money(payment.amount_paise)}</strong></div>) : <p className="mt-2 text-xs text-[#718176]">No payment records attached.</p>}</div>
          <p className="mt-6 text-center text-[10px] text-[#8a948a]">Thank you for shopping local.</p>
        </article> : <p className="rounded-2xl border border-dashed border-[#dbe0d7] bg-white p-8 text-center text-sm text-[#718176]">Select a bill to view its receipt.</p>}
      </div>
    </div>
  </section>;
}
