import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Boxes, RefreshCw, ShoppingCart, Tag } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { resolveRetailerWorkspaceAccess } from "@/lib/retailerWorkspaceAccess";
import { getSupabaseClient } from "@/lib/supabase";

type Tier = {
  minimum_quantity: number;
  unit_price_paise: number;
  discount_percent: number;
  retailer_specific: boolean;
  valid_from: string;
  created_at: string;
};
type Price = {
  sku_id: string;
  manufacturer_organization_id: string;
  manufacturer_name: string;
  wholesale_price_paise: number;
  minimum_order_quantity: number;
  price_tiers: Tier[];
};
type SKU = {
  id: string;
  product_id: string;
  sku_code: string;
  pack_size_label: string | null;
  mrp_paise: number;
  products?: { title?: string; brand_name?: string | null } | { title?: string; brand_name?: string | null }[] | null;
};
const money = (paise: number) => "₹" + (Number(paise || 0) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const productOf = (sku: SKU) => Array.isArray(sku.products) ? sku.products[0] : sku.products;

export default function RetailerManufacturerBulkOffers() {
  const { user, authorization, authorizationLoading } = useOptionalSupabaseAuth();
  const { operationalStore: membership } = resolveRetailerWorkspaceAccess(authorization);
  const [prices, setPrices] = useState<Price[]>([]);
  const [skus, setSkus] = useState<SKU[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    if (!user || !membership) { setPrices([]); setSkus([]); setLoading(false); return; }
    setLoading(true); setError("");
    try {
      const db = getSupabaseClient();
      const { data, error: priceError } = await db.rpc("get_lokli_retailer_manufacturer_assortment_pricing_v2", { p_store_id: membership.store_id });
      if (priceError) throw priceError;
      const rows = (data ?? []) as Price[];
      const ids = Array.from(new Set(rows.map(row => row.sku_id)));
      if (!ids.length) { setPrices([]); setSkus([]); return; }
      const { data: skuData, error: skuError } = await db.from("product_skus")
        .select("id,product_id,sku_code,pack_size_label,mrp_paise,products(title,brand_name)")
        .in("id", ids).eq("status", "active");
      if (skuError) throw skuError;
      setPrices(rows);
      setSkus((skuData ?? []) as SKU[]);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Manufacturer bulk offers could not be loaded.";
      setError(message); toast.error(message);
    } finally { setLoading(false); }
  }, [user, membership?.store_id]);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prices.filter(row => {
      const sku = skus.find(item => item.id === row.sku_id);
      const product = sku ? productOf(sku) : null;
      return !q || [row.manufacturer_name, product?.title ?? "", product?.brand_name ?? "", sku?.sku_code ?? ""].join(" ").toLowerCase().includes(q);
    });
  }, [prices, skus, search]);

  const addToBuyingList = async (row: Price) => {
    if (!membership || busy) return;
    const sku = skus.find(item => item.id === row.sku_id);
    if (!sku) return;
    setBusy(row.sku_id);
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("retailer_add_manufacturer_product_to_assortment", {
        p_store_id: membership.store_id,
        p_manufacturer_organization_id: row.manufacturer_organization_id,
        p_product_id: sku.product_id,
        p_sku_id: row.sku_id,
      });
      if (rpcError) throw rpcError;
      toast.success("Manufacturer SKU added to your buying list. Create its purchase order from Purchasing.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not add this manufacturer SKU.");
    } finally { setBusy(""); }
  };

  if (authorizationLoading) return <div className="grid min-h-40 place-items-center text-sm text-[#68756b]">Verifying retailer access…</div>;

  return <main className="min-h-screen bg-[#f4f6f1] p-5 text-[#20382c] sm:p-8">
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Retailer procurement · manufacturer network</p><h1 className="mt-2 text-3xl font-semibold">Manufacturer bulk offers</h1><p className="mt-1 text-sm text-[#68736a]">{membership?.store?.[0]?.name ?? "Your mart"} · Verified manufacturer wholesale rates and quantity tiers</p></div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button>
      </header>
      <nav className="mt-5 flex flex-wrap gap-2" aria-label="Bulk offer categories">
        <Link href="/retailer/supplier-offers" className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2 text-xs font-semibold text-[#52665a]">Supplier offers</Link>
        <span className="rounded-full bg-[#1d4837] px-4 py-2 text-xs font-semibold text-white">Manufacturer bulk offers</span>
        <Link href="/retailer/purchasing" className="inline-flex items-center gap-1 rounded-full border border-[#d8ddd3] bg-white px-4 py-2 text-xs font-semibold text-[#52665a]">Purchasing <ArrowRight className="h-3 w-3"/></Link>
      </nav>
      <section className="mt-5 grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-[#cce0c9] bg-[#eef6ec] p-4"><p className="text-xs text-[#6d786e]">Manufacturer price lines</p><p className="mt-2 text-2xl font-semibold">{prices.length}</p></article>
        <article className="rounded-2xl border border-[#d8e2f0] bg-[#f0f5fc] p-4"><p className="text-xs text-[#526987]">Manufacturers</p><p className="mt-2 text-2xl font-semibold">{new Set(prices.map(row => row.manufacturer_organization_id)).size}</p></article>
        <article className="rounded-2xl border border-[#efdcb1] bg-[#fff8e9] p-4"><p className="text-xs text-[#806d43]">Quantity-based rates</p><p className="mt-2 text-2xl font-semibold">{prices.filter(row => row.price_tiers?.length).length}</p></article>
      </section>
      <label className="mt-5 block max-w-xl"><span className="text-xs font-semibold text-[#52665a]">Search manufacturer, brand, product or SKU</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search bulk offers…" className="mt-1 w-full rounded-xl border border-[#d9e1d7] bg-white px-3 py-3 text-sm outline-none focus:border-[#7fa184]"/></label>
      {error ? <p role="alert" className="mt-4 rounded-xl bg-[#fff1e8] p-3 text-sm text-[#9a4934]">{error}</p> : null}
      {loading ? <p className="mt-5 rounded-2xl bg-white p-8 text-sm text-[#718176]">Loading manufacturer rates…</p> : visible.length ? <div className="mt-5 grid gap-4 lg:grid-cols-2">{visible.map(row => {
        const sku = skus.find(item => item.id === row.sku_id);
        const product = sku ? productOf(sku) : null;
        const tiers = [...(row.price_tiers ?? [])].sort((a, b) => Number(a.minimum_quantity) - Number(b.minimum_quantity));
        return <article key={row.sku_id + row.manufacturer_organization_id} className="rounded-2xl border border-[#dbe0d7] bg-white p-5">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d836f]">{row.manufacturer_name}</p><h2 className="mt-1 text-lg font-semibold">{product?.title ?? "Manufacturer product"}</h2><p className="mt-1 text-xs text-[#68756b]">{product?.brand_name ?? "Unbranded"} · {sku?.pack_size_label ?? sku?.sku_code ?? "SKU"} · MRP {money(Number(sku?.mrp_paise ?? 0))}</p></div><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e8eef8] text-[#3c5e8a]"><Boxes className="h-5 w-5"/></span></div>
          <div className="mt-4 rounded-xl bg-[#f5f8f2] p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#718176]">Base wholesale price · MOQ {row.minimum_order_quantity}</p><p className="mt-1 text-2xl font-semibold">{money(Number(row.wholesale_price_paise))}<span className="ml-1 text-xs font-normal text-[#718176]">/ unit</span></p></div>
          {tiers.length ? <div className="mt-3"><p className="mb-2 flex items-center gap-1 text-xs font-semibold"><Tag className="h-3.5 w-3.5"/>Bulk price tiers</p><div className="space-y-2">{tiers.map((tier,index)=><div key={index} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e8ece5] px-3 py-2 text-xs"><span>Buy {tier.minimum_quantity}+ units {tier.retailer_specific ? "· Store-specific" : ""}</span><strong>{money(Number(tier.unit_price_paise))} / unit {Number(tier.discount_percent)>0 ? "· "+Number(tier.discount_percent)+"% off" : ""}</strong></div>)}</div></div> : <p className="mt-3 text-xs text-[#718176]">No additional volume tier. Base wholesale price applies at the stated MOQ.</p>}
          <button type="button" disabled={!membership || busy === row.sku_id} onClick={() => void addToBuyingList(row)} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"><ShoppingCart className="h-3.5 w-3.5"/>{busy === row.sku_id ? "Adding…" : "Add to buying list"}</button>
        </article>;
      })}</div> : <div className="mt-5 rounded-2xl border border-dashed border-[#dbe0d7] bg-white p-8 text-center"><Boxes className="mx-auto h-8 w-8 text-[#9aaa9b]"/><p className="mt-3 text-sm font-semibold">No manufacturer bulk offers available</p><p className="mt-1 text-xs text-[#718176]">Manufacturer wholesale pricing and quantity tiers will appear here when available for your store.</p></div>}
      <p className="mt-6 rounded-xl border border-[#dbe0d7] bg-white p-4 text-xs leading-5 text-[#68756b]">Manufacturer bulk offers are manufacturer-owned wholesale prices. Add a SKU to your buying list, then create a purchase order in Purchasing. Supplier group offers remain separate under Supplier Offers. Customer-facing retail selling prices are managed in Offers.</p>
    </div>
  </main>;
}
