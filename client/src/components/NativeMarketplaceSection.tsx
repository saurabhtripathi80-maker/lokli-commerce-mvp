import React, { useEffect, useMemo, useState } from "react";
import { MapPin, Search, Store } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

type MarketplaceStore = {
  store_id: string;
  store_name: string;
  address: string | null;
  area: string | null;
  city: string | null;
  delivery_radius_km: number | null;
};
type MarketplaceProduct = {
  sku_id: string;
  title: string;
  brand: string | null;
  category: string | null;
  pack_size: string | null;
  sku_code: string;
  selling_price_paise: number;
  mrp_paise: number;
  available_quantity: number;
};
const money = (minor: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 2,
}).format(Number(minor) / 100);

export function NativeMarketplaceSection() {
  const [stores, setStores] = useState<MarketplaceStore[]>([]);
  const [storeId, setStoreId] = useState("");
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [search, setSearch] = useState("");
  const [storesLoading, setStoresLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadStores() {
      setStoresLoading(true);
      const { data, error: queryError } = await getSupabaseClient().rpc("get_lokli_marketplace_stores");
      if (!active) return;
      if (queryError) setError(queryError.message);
      else {
        const nextStores = (data ?? []) as MarketplaceStore[];
        setStores(nextStores);
        setStoreId(current => current && nextStores.some(store => store.store_id === current) ? current : nextStores[0]?.store_id ?? "");
      }
      setStoresLoading(false);
    }
    void loadStores();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadCatalog() {
      if (!storeId) { setProducts([]); return; }
      setCatalogLoading(true);
      setError("");
      const { data, error: queryError } = await getSupabaseClient().rpc("get_lokli_marketplace_store_catalog", { p_store_id: storeId });
      if (!active) return;
      if (queryError) { setError(queryError.message); setProducts([]); }
      else setProducts((data ?? []) as MarketplaceProduct[]);
      setCatalogLoading(false);
    }
    void loadCatalog();
    return () => { active = false; };
  }, [storeId]);

  const visibleProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter(product => !query || [
      product.title, product.brand, product.category, product.pack_size, product.sku_code,
    ].some(value => String(value ?? "").toLowerCase().includes(query)));
  }, [products, search]);
  const selectedStore = stores.find(store => store.store_id === storeId);

  return (
    <section className="mx-4 mt-6 rounded-3xl border border-[#dce6d7] bg-white p-4 shadow-sm sm:mx-7 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#6d816f]">Lokli live marketplace</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-[#243b30]">Products from local retailers</h2>
          <p className="mt-1 text-xs text-[#68756b]">Live store prices and available stock from Lokli's Supabase catalogue.</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-[#eaf4e7] px-3 py-1.5 text-[10px] font-bold text-[#315e45]"><Store className="h-3 w-3" /> Live catalogue</span>
      </div>

      {storesLoading ? <p className="py-8 text-sm text-[#68756b]">Loading active Lokli stores…</p> : null}
      {!storesLoading && error && !storeId ? <p className="py-6 text-sm text-[#9b5142]">{error}</p> : null}
      {!storesLoading && !error && stores.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-[#c8d7c4] bg-[#f7fbf3] p-4 text-sm text-[#637067]">
          No active Lokli retailer stores are publishing a catalogue yet. Retailers will appear here after onboarding and store activation.
        </div>
      ) : null}

      {stores.length > 0 ? <>
        <label className="mt-4 block text-xs font-semibold text-[#526b58]" htmlFor="lokli-marketplace-store">Choose a store</label>
        <select id="lokli-marketplace-store" value={storeId} onChange={event => setStoreId(event.target.value)} className="mt-2 w-full rounded-xl border border-[#dce6d7] bg-[#fbfdf9] px-3 py-3 text-sm text-[#243b30] outline-none focus:border-[#719477]">
          {stores.map(store => <option key={store.store_id} value={store.store_id}>{store.store_name} · {[store.area, store.city].filter(Boolean).join(", ")}</option>)}
        </select>
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#f5f8f2] px-3 py-2 text-[11px] text-[#617164]">
          <MapPin className="h-3.5 w-3.5 shrink-0" />
          {selectedStore?.address || [selectedStore?.area, selectedStore?.city].filter(Boolean).join(", ")}
        </div>
        <div className="relative mt-4">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#879489]" />
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search this store's products" className="w-full rounded-xl border border-[#e1e8dc] bg-white py-3 pl-9 pr-3 text-sm outline-none focus:border-[#719477]" />
        </div>
        {catalogLoading ? <p className="py-8 text-sm text-[#68756b]">Loading store catalogue…</p> : null}
        {error && storeId ? <p className="py-6 text-sm text-[#9b5142]">{error}</p> : null}
        {!catalogLoading && !error && visibleProducts.length === 0 ? (
          <p className="mt-4 rounded-xl bg-[#f7fbf3] p-4 text-sm text-[#68756b]">No published, in-stock products found for this store yet.</p>
        ) : null}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {visibleProducts.map(product => <article key={product.sku_id} className="rounded-2xl border border-[#e4eadf] bg-[#fffefa] p-3">
            <p className="text-[10px] font-medium text-[#718075]">{product.brand || product.category || "Local product"}</p>
            <h3 className="mt-1 min-h-10 text-sm font-semibold leading-5 text-[#243b30]">{product.title}</h3>
            <p className="mt-1 text-[10px] text-[#778176]">{product.pack_size || product.sku_code || "Standard pack"}</p>
            <div className="mt-3 flex items-end justify-between gap-2">
              <div><p className="text-sm font-bold text-[#315e45]">{money(product.selling_price_paise)}</p>{product.mrp_paise > product.selling_price_paise ? <p className="text-[10px] text-[#858178] line-through">{money(product.mrp_paise)}</p> : null}</div>
              <span className="rounded-full bg-[#eaf4e7] px-2 py-1 text-[9px] font-bold text-[#356248]">In stock</span>
            </div>
          </article>)}
        </div>
      </> : null}
    </section>
  );
}
