import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Barcode, Minus, Plus, RefreshCw, Search, ShoppingCart, X } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { SupabaseOrderBilling } from "@/components/SupabaseOrderBilling";

type PosProduct = {
  skuId: string; skuCode: string; barcode: string | null; title: string;
  brand: string | null; packSize: string | null; unit: string;
  gstRate: number; pricePaise: number; availableQuantity: number;
};
type PaymentMethod = "cash" | "upi" | "card" | "bank_transfer" | "cheque" | "wallet" | "other";
type PosCustomer = { customer_id: string; customer_name: string; customer_phone: string | null };
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
const stepFor = (unit: string) => unit === "kg" || unit === "litre" ? 0.1 : 1;

export function SupabasePosWorkspace({ storeId, storeName, canCreateCredit }: { storeId: string; storeName: string; canCreateCredit: boolean }) {
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [splitTender, setSplitTender] = useState(false);
  const [tenderAmounts, setTenderAmounts] = useState<Record<PaymentMethod,string>>({cash:"",upi:"",card:"",bank_transfer:"",cheque:"",wallet:"",other:""});
  const [paymentReferences, setPaymentReferences] = useState<Record<string,string>>({upi:"",card:"",bank_transfer:"",cheque:""});
  const [customers, setCustomers] = useState<PosCustomer[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [receivedAmount, setReceivedAmount] = useState("");
  const [creditDueDate, setCreditDueDate] = useState(() => { const d = new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [receipt, setReceipt] = useState<{ saleNumber: string; totalPaise: number; creditPaise: number } | null>(null);
  const posRequestRef = useRef<{ fingerprint: string; requestId: string } | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      const { data: offers, error: offerError } = await supabase.from("store_product_offers")
        .select("sku_id, selling_price_paise").eq("store_id", storeId)
        .eq("available_for_sale", true).in("status", ["published", "draft"]);
      if (offerError) throw offerError;
      const skuIds = Array.from(new Set((offers ?? []).map((offer) => offer.sku_id)));
      if (!skuIds.length) { setProducts([]); return; }

      const [skuResult, inventoryResult] = await Promise.all([
        supabase.from("product_skus")
          .select("id, product_id, sku_code, barcode, pack_size_label, quantity_unit, gst_rate")
          .in("id", skuIds).eq("status", "active"),
        supabase.from("store_inventory")
          .select("sku_id, on_hand_quantity, reserved_quantity")
          .eq("store_id", storeId).in("sku_id", skuIds),
      ]);
      if (skuResult.error) throw skuResult.error;
      if (inventoryResult.error) throw inventoryResult.error;
      const skus = skuResult.data ?? [];
      const productIds = Array.from(new Set(skus.map((sku) => sku.product_id)));
      if (!productIds.length) { setProducts([]); return; }
      const { data: productRows, error: productError } = await supabase.from("products")
        .select("id, title, brand_name").in("id", productIds).eq("status", "active");
      if (productError) throw productError;

      const productById = new Map((productRows ?? []).map((product) => [product.id, product]));
      const inventoryBySku = new Map((inventoryResult.data ?? []).map((row) => [
        row.sku_id, Number(row.on_hand_quantity) - Number(row.reserved_quantity),
      ]));
      const offerBySku = new Map((offers ?? []).map((offer) => [offer.sku_id, Number(offer.selling_price_paise)]));
      setProducts(skus.flatMap((sku) => {
        const product = productById.get(sku.product_id);
        const pricePaise = offerBySku.get(sku.id);
        if (!product || pricePaise === undefined) return [];
        return [{
          skuId: sku.id, skuCode: sku.sku_code, barcode: sku.barcode,
          title: product.title, brand: product.brand_name, packSize: sku.pack_size_label,
          unit: sku.quantity_unit, gstRate: Number(sku.gst_rate), pricePaise,
          availableQuantity: inventoryBySku.get(sku.id) ?? 0,
        }];
      }).sort((a, b) => a.title.localeCompare(b.title)));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load this store catalogue.");
    } finally { setLoading(false); }
  }, [storeId]);

  useEffect(() => { void loadCatalog(); }, [loadCatalog]);

  const loadCustomers = useCallback(async () => {
    try {
      const { data, error } = await getSupabaseClient().rpc("get_lokli_store_customers", { p_store_id: storeId });
      if (error) throw error;
      setCustomers((data ?? []) as PosCustomer[]);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Customer list could not be loaded."); }
  }, [storeId]);
  useEffect(() => { void loadCustomers(); }, [loadCustomers]);
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => { window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); };
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return products.slice(0, 30);
    return products.filter((product) =>
      [product.title, product.brand ?? "", product.skuCode, product.barcode ?? ""]
        .some((value) => value.toLowerCase().includes(query))
    ).slice(0, 30);
  }, [products, search]);

  const cartLines = useMemo(() => Object.entries(cart)
    .filter(([, quantity]) => quantity > 0)
    .map(([skuId, quantity]) => ({ product: products.find((item) => item.skuId === skuId), quantity }))
    .filter((line): line is { product: PosProduct; quantity: number } => Boolean(line.product)),
  [cart, products]);
  const totalPaise = cartLines.reduce((sum, line) => sum + Math.round(line.product.pricePaise * line.quantity), 0);

  const addProduct = (product: PosProduct) => {
    if (product.availableQuantity <= (cart[product.skuId] ?? 0)) { toast.error("Available stock is not enough."); return; }
    setCart((current) => ({ ...current, [product.skuId]: (current[product.skuId] ?? 0) + stepFor(product.unit) }));
    setReceipt(null);
  };
  const setExactQuantity = (skuId: string, value: number) => {
    const product = products.find((item) => item.skuId === skuId);
    if (!product || !Number.isFinite(value) || value < 0 || value > product.availableQuantity) return;
    if (product.unit === "piece" || product.unit === "pack" || product.unit === "dozen") {
      if (!Number.isInteger(value)) return;
    } else if (Number(value.toFixed(3)) !== value) return;
    setCart((current) => {
      const next = { ...current };
      if (value === 0) delete next[skuId]; else next[skuId] = value;
      return next;
    });
  };
  const changeQuantity = (skuId: string, delta: number) => {
    const product = products.find((item) => item.skuId === skuId);
    if (!product) return;
    setCart((current) => {
      const nextQuantity = Math.max(0, Number(((current[skuId] ?? 0) + delta).toFixed(3)));
      if (nextQuantity > product.availableQuantity) { toast.error("Quantity exceeds available stock."); return current; }
      const next = { ...current };
      if (nextQuantity === 0) delete next[skuId]; else next[skuId] = nextQuantity;
      return next;
    });
  };

  const completeSale = async () => {
    if (!cartLines.length) { toast.error("Add at least one product before billing."); return; }
    if (!online) { toast.error("POS billing needs an active connection. Offline queue is not enabled yet."); return; }
    const paymentEntries = splitTender
      ? (Object.entries(tenderAmounts) as [PaymentMethod,string][]).map(([method,value]) => {
          const amount = value.trim()==="" ? 0 : Math.round(Number(value)*100);
          return {method,amount_paise:amount,reference_note:paymentReferences[method]?.trim()||null};
        }).filter(entry=>entry.amount_paise>0)
      : (() => {
          const amount=receivedAmount.trim()===""?totalPaise:Math.round(Number(receivedAmount)*100);
          return amount>0?[{method:paymentMethod,amount_paise:amount,reference_note:paymentReferences[paymentMethod]?.trim()||null}]:[];
        })();
    if(paymentEntries.some(entry=>!Number.isSafeInteger(entry.amount_paise)||entry.amount_paise<0)||Object.values(paymentReferences).some(v=>v.length>100)){
      toast.error("Check payment amounts and reference lengths.");return;
    }
    const receivedPaise=paymentEntries.reduce((sum,entry)=>sum+entry.amount_paise,0);
    if(receivedPaise>totalPaise){toast.error("Received amount cannot exceed the bill total.");return;}
    const creditPaise=totalPaise-receivedPaise;
    if (creditPaise > 0 && !canCreateCredit) { toast.error("Only store owners, admins and managers can create Khata credit bills."); return; }
    if (creditPaise > 0 && !customerId) { toast.error("Select a Lokli customer before creating a credit bill."); return; }
    if (creditPaise > 0 && !creditDueDate) { toast.error("Choose a due date for the customer credit."); return; }
    const saleItems = cartLines.map((line) => ({ sku_id: line.product.skuId, quantity: line.quantity }));
    const requestFingerprint = JSON.stringify({
      storeId,
      items: saleItems,
      payments: paymentEntries,
      customerId: customerId || null,
      creditDueDate: creditPaise > 0 ? creditDueDate : null,
    });
    // Keep the same key when the exact same bill is retried after an uncertain network response.
    const requestId = posRequestRef.current?.fingerprint === requestFingerprint
      ? posRequestRef.current.requestId
      : crypto.randomUUID();
    posRequestRef.current = { fingerprint: requestFingerprint, requestId };
    setSaving(true);
    try {
      const { data, error } = await getSupabaseClient().rpc("create_lokli_pos_sale", {
        p_store_id: storeId,
        p_request_id: requestId,
        p_items: saleItems,
        p_payments: paymentEntries,
        p_customer_note: null,
        p_customer_id: customerId || null,
        p_credit_due_date: creditPaise > 0 ? creditDueDate : null,
      });
      if (error) throw error;
      const result = data as { sale_number: string; grand_total_paise: number };
      setReceipt({ saleNumber: result.sale_number, totalPaise: Number(result.grand_total_paise), creditPaise });
      posRequestRef.current = null;
      setCart({});
      setReceivedAmount("");
      setSplitTender(false);setTenderAmounts({cash:"",upi:"",card:"",bank_transfer:"",cheque:"",wallet:"",other:""});setPaymentReferences({upi:"",card:"",bank_transfer:"",cheque:""});
      toast.success(creditPaise > 0 ? "Bill saved and customer credit added to Khata." : "Bill " + result.sale_number + " saved successfully.");
      await Promise.all([loadCatalog(), loadCustomers()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The bill could not be saved.");
    } finally { setSaving(false); }
  };

  return <section className="mt-6">
    <SupabaseOrderBilling storeId={storeId} onBilled={() => void loadCatalog()} />
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Supabase live POS</p><h2 className="mt-2 text-3xl font-semibold tracking-[-.05em]">Counter billing</h2><p className="mt-1 text-sm text-[#68736a]">{storeName} · Store-scoped products, pricing and stock</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={online ? "rounded-full bg-[#e6f2e3] px-3 py-2 text-xs font-semibold text-[#315e45]" : "rounded-full bg-[#fff1e8] px-3 py-2 text-xs font-semibold text-[#a14a33]"}>{online ? "Connected" : "Offline · billing paused"}</span>
        <button type="button" onClick={() => void loadCatalog()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" />Refresh stock</button>
      </div>
    </div>
    {receipt ? <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#bcd5b9] bg-[#f0f7ed] p-4"><div><p className="text-xs font-semibold uppercase tracking-wide text-[#55725b]">Sale saved</p><p className="mt-1 text-lg font-semibold">{receipt.saleNumber}</p><p className="mt-1 text-sm text-[#55725b]">Total {money(receipt.totalPaise)}</p>{receipt.creditPaise > 0 ? <p className="mt-1 text-xs font-semibold text-[#9a6742]">Added to Khata: {money(receipt.creditPaise)}</p> : null}</div><button type="button" onClick={() => setReceipt(null)} className="rounded-full border border-[#bcd5b9] bg-white px-4 py-2 text-xs font-semibold text-[#315e45]">New bill</button></div> : null}
    <div className="mt-5 grid gap-5 xl:grid-cols-[1.25fr_.75fr]">
      <div className="rounded-[24px] border border-[#dbe0d7] bg-[#fbfcf8] p-4 sm:p-5">
        <label className="flex items-center gap-3 rounded-2xl border border-[#dbe0d7] bg-white px-4 py-3">
          <Search className="h-4 w-4 text-[#718176]" />
          <input value={search} onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && filtered[0]) { event.preventDefault(); const query = search.trim().toLowerCase(); const exact = products.find((item) => item.barcode === search.trim() || item.skuCode.toLowerCase() === query); addProduct(exact ?? filtered[0]); setSearch(""); } }}
            placeholder="Search product, SKU or scan barcode" className="w-full bg-transparent text-sm outline-none" aria-label="Search products or scan barcode" />
          <Barcode className="h-4 w-4 shrink-0 text-[#718176]" />
        </label>
        <div className="mt-4 space-y-2">
          {loading ? <p className="py-10 text-center text-sm text-[#718176]">Loading store catalogue…</p> :
            filtered.length ? filtered.map((product) => {
              const inCart = cart[product.skuId] ?? 0;
              const available = Math.max(0, product.availableQuantity - inCart);
              return <article key={product.skuId} className="flex flex-col justify-between gap-3 rounded-2xl border border-[#e4e9e1] bg-white p-3 sm:flex-row sm:items-center">
                <div className="min-w-0"><p className="truncate text-sm font-semibold">{product.title}</p><p className="mt-1 text-xs text-[#778077]">{[product.brand, product.packSize, product.skuCode].filter(Boolean).join(" · ")}</p>
                  {product.barcode ? <p className="mt-1 text-[10px] text-[#8a948a]">Barcode {product.barcode}</p> : null}
                  <p className="mt-1 text-xs text-[#55725b]">Available {available.toLocaleString("en-IN")} {product.unit} · GST {product.gstRate}% included</p></div>
                <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end"><p className="text-sm font-semibold">{money(product.pricePaise)} <span className="text-[10px] font-normal text-[#778077]">/ {product.unit}</span></p>
                  <button type="button" onClick={() => addProduct(product)} disabled={available < stepFor(product.unit)} className="inline-flex items-center gap-1 rounded-full bg-[#1d4837] px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"><Plus className="h-3.5 w-3.5" />Add</button></div>
              </article>;
            }) : <div className="py-10 text-center text-sm text-[#778077]">No active products are available in this store catalogue.</div>}
        </div>
      </div>
      <aside className="h-fit rounded-[24px] border border-[#dbe0d7] bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#6d836f]">Current bill</p><h3 className="mt-1 text-xl font-semibold">Cart</h3></div><ShoppingCart className="h-5 w-5 text-[#55725b]" /></div>
        <div className="mt-4 space-y-3">
          {cartLines.length ? cartLines.map(({ product, quantity }) => <article key={product.skuId} className="border-b border-[#edf0ea] pb-3">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold">{product.title}</p><p className="mt-1 text-xs text-[#778077]">{money(product.pricePaise)} × {quantity} {product.unit}</p></div>
              <button type="button" aria-label="Remove item" onClick={() => setCart((current) => { const next = { ...current }; delete next[product.skuId]; return next; })} className="rounded-full p-1 text-[#9a6658] hover:bg-[#fff1e8]"><X className="h-4 w-4" /></button></div>
            <div className="mt-2 flex items-center justify-between"><div className="inline-flex items-center gap-2 rounded-full border border-[#dbe0d7] px-2 py-1">
              <button type="button" aria-label="Decrease quantity" onClick={() => changeQuantity(product.skuId, -stepFor(product.unit))} className="rounded-full p-1"><Minus className="h-3 w-3" /></button>
              <input aria-label="Item quantity" type="number" min="0" max={product.availableQuantity} step={product.unit === "piece" || product.unit === "pack" || product.unit === "dozen" || product.unit === "g" || product.unit === "ml" ? 1 : 0.001} value={quantity} onChange={(event) => setExactQuantity(product.skuId, Number(event.target.value))} className="w-16 bg-transparent text-center text-xs font-semibold outline-none" />
              <button type="button" aria-label="Increase quantity" onClick={() => changeQuantity(product.skuId, stepFor(product.unit))} disabled={quantity + stepFor(product.unit) > product.availableQuantity} className="rounded-full p-1 disabled:opacity-30"><Plus className="h-3 w-3" /></button>
            </div><strong className="text-sm">{money(Math.round(product.pricePaise * quantity))}</strong></div>
          </article>) : <div className="rounded-xl bg-[#f6f8f3] px-3 py-8 text-center text-sm text-[#778077]">Add products to start a bill.</div>}
        </div>
        <div className="mt-4 border-t border-[#e6eae3] pt-4"><div className="flex justify-between text-sm"><span className="text-[#778077]">Items subtotal</span><strong>{money(totalPaise)}</strong></div>
          <p className="mt-1 text-[10px] text-[#8a948a]">Displayed prices include applicable GST. Any unpaid balance is recorded against the selected customer in Khata.</p>
          <label className="mt-4 block text-xs font-semibold text-[#526257]">Customer (required for credit)<select value={customerId} onChange={(event) => setCustomerId(event.target.value)} className="mt-2 w-full rounded-xl border border-[#dbe0d7] bg-white px-3 py-2.5 text-sm font-normal"><option value="">Walk-in / no customer</option>{customers.map((customer) => <option key={customer.customer_id} value={customer.customer_id}>{customer.customer_name}{customer.customer_phone ? " · "+customer.customer_phone : ""}</option>)}</select></label>
          <div className="mt-4 flex items-center justify-between gap-3"><p className="text-xs font-semibold text-[#526257]">Payment collection</p><button type="button" onClick={()=>setSplitTender(v=>!v)} className="rounded-full border border-[#dbe0d7] px-3 py-1.5 text-[11px] font-semibold text-[#315e45]">{splitTender?"Use single payment":"Split payment"}</button></div>
          {!splitTender ? <><div className="mt-2 grid grid-cols-3 gap-2">{(["cash","upi","card","bank_transfer","cheque","wallet","other"] as const).map(method=><button type="button" key={method} onClick={()=>setPaymentMethod(method)} className={paymentMethod===method?"rounded-xl bg-[#1d4837] px-2 py-2.5 text-xs font-semibold capitalize text-white":"rounded-xl border border-[#dbe0d7] bg-white px-2 py-2.5 text-xs font-semibold capitalize text-[#526257]"}>{method.replaceAll("_"," ")}</button>)}</div>
          <label className="mt-4 block text-xs font-semibold text-[#526257]">Amount received (₹)<input type="number" min="0" max={totalPaise/100} step="0.01" disabled={!canCreateCredit} value={receivedAmount} onChange={event=>setReceivedAmount(event.target.value)} placeholder={money(totalPaise)} className="mt-2 w-full rounded-xl border border-[#dbe0d7] bg-white px-3 py-2.5 text-sm font-normal"/><span className="mt-1 block text-[10px] font-normal text-[#8a948a]">{canCreateCredit?"Leave blank to collect the full bill amount.":"Credit billing is restricted to store owners, admins and managers."}</span></label>
          {["upi","card","bank_transfer","cheque"].includes(paymentMethod)?<label className="mt-3 block text-xs font-semibold text-[#526257]">Payment reference / UTR (optional)<input maxLength={100} value={paymentReferences[paymentMethod]||""} onChange={e=>setPaymentReferences(v=>({...v,[paymentMethod]:e.target.value}))} className="mt-2 w-full rounded-xl border border-[#dbe0d7] bg-white px-3 py-2.5 text-sm font-normal" placeholder="Enter bank / UPI reference"/></label>:null}</> :
          <div className="mt-3 space-y-3 rounded-xl bg-[#f6f8f3] p-3">{(["cash","upi","card","bank_transfer","cheque","wallet","other"] as const).map(method=><div key={method} className="grid grid-cols-[1fr_1.2fr] items-center gap-2"><label className="text-xs font-semibold capitalize text-[#526257]">{method.replaceAll("_"," ")} (₹)<input type="number" min="0" step="0.01" value={tenderAmounts[method]} onChange={e=>setTenderAmounts(v=>({...v,[method]:e.target.value}))} className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white px-2 py-2 text-sm font-normal"/></label>{["upi","card","bank_transfer","cheque"].includes(method)?<label className="text-[10px] font-semibold text-[#718176]">Reference<input maxLength={120} value={paymentReferences[method]||""} onChange={e=>setPaymentReferences(v=>({...v,[method]:e.target.value}))} placeholder="Optional UTR / ref" className="mt-1 w-full rounded-lg border border-[#dbe0d7] bg-white px-2 py-2 text-sm font-normal"/></label>:<span className="text-[10px] text-[#718176]"> </span>}</div>)}<p className="text-[10px] text-[#718176]">Enter the amount collected through each method. Total cannot exceed the bill.</p></div>}
          {(()=>{const paid=splitTender?Object.values(tenderAmounts).reduce((s,v)=>s+(v.trim()===""?0:Math.round(Number(v)*100)),0):(receivedAmount.trim()===""?totalPaise:Math.round(Number(receivedAmount)*100));return paid<totalPaise?<label className="mt-3 block text-xs font-semibold text-[#526257]">Khata due date<input type="date" min={(()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");})()} value={creditDueDate} onChange={e=>setCreditDueDate(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dbe0d7] bg-white px-3 py-2.5 text-sm font-normal"/></label>:null;})()}
          <div className="mt-5 flex items-center justify-between"><span className="text-sm font-semibold">Bill total</span><strong className="text-2xl">{money(totalPaise)}</strong></div>
          {(()=>{const paid=splitTender?Object.values(tenderAmounts).reduce((s,v)=>s+(v.trim()===""?0:Math.round(Number(v)*100)),0):(receivedAmount.trim()===""?totalPaise:Math.round(Number(receivedAmount)*100));return paid<totalPaise?<div className="mt-2 flex justify-between rounded-xl bg-[#fff7e9] px-3 py-2 text-xs"><span>Balance to Khata</span><strong>{money(totalPaise-paid)}</strong></div>:null;})()}
          <button type="button" onClick={()=>void completeSale()} disabled={!cartLines.length||saving||loading||!online||((splitTender?Object.values(tenderAmounts).reduce((s,v)=>s+(v.trim()===""?0:Math.round(Number(v)*100)),0):(receivedAmount.trim()===""?totalPaise:Math.round(Number(receivedAmount)*100)))<totalPaise&&!canCreateCredit)} className="mt-4 w-full rounded-full bg-[#1d4837] px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{saving?"Saving bill…":"Complete sale"}</button>
        </div>
      </aside>
    </div>
  </section>;
}
