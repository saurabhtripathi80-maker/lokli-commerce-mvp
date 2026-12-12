import React, { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowUpRight, MapPin, Package, Search, ShoppingBag, Sparkles, Store } from "lucide-react";
import { toast } from "sonner";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type MarketplaceStore = {
  store_id: string; store_name: string; address: string | null;
  area: string | null; city: string | null; postal_code: string | null; delivery_radius_km: number | null;
};
type MarketplaceProduct = {
  sku_id: string; title: string; brand: string | null; category: string | null;
  pack_size: string | null; sku_code: string; selling_price_paise: number;
  mrp_paise: number; available_quantity: number; image_path: string | null;
};
const productImageUrl = (path: string | null) => path ? getSupabaseClient().storage.from("product-media").getPublicUrl(path).data.publicUrl : null;
const money = (minor: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 2,
}).format(Number(minor) / 100);

export function NativeMarketplaceSection({ preferredLocation = null }: { preferredLocation?: { locality: string; city: string; postalCode: string } | null }) {
  const { user } = useOptionalSupabaseAuth();
  const [stores, setStores] = useState<MarketplaceStore[]>([]);
  const [storeId, setStoreId] = useState("");
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [search, setSearch] = useState("");
  const [storesLoading, setStoresLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [error, setError] = useState("");
  const [addingSku, setAddingSku] = useState<string | null>(null);
  const [cartCount, setCartCount] = useState(0);
  const [addedQuantities, setAddedQuantities] = useState<Record<string, number>>({});

  useEffect(() => {
    let active = true;
    async function loadStores() {
      setStoresLoading(true);
      setError("");
      try {
        const { data, error: queryError } = await getSupabaseClient().rpc("get_lokli_marketplace_stores_v2");
        if (!active) return;
        if (queryError) throw queryError;
        const nextStores = (data ?? []) as MarketplaceStore[];
        setStores(nextStores);
        setStoreId(current => current && nextStores.some(store => store.store_id === current) ? current : nextStores[0]?.store_id ?? "");
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Local stores could not be loaded. Please try again.");
      } finally {
        if (active) setStoresLoading(false);
      }
    }
    void loadStores();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadCatalog() {
      if (!storeId) { setProducts([]); return; }
      setCatalogLoading(true); setError("");
      try {
        const { data, error: queryError } = await getSupabaseClient().rpc("get_lokli_marketplace_store_catalog_v2", { p_store_id: storeId });
        if (!active) return;
        if (queryError) throw queryError;
        setProducts((data ?? []) as MarketplaceProduct[]);
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Products could not be loaded. Please try again.");
          setProducts([]);
        }
      } finally {
        if (active) setCatalogLoading(false);
      }
    }
    void loadCatalog();
    return () => { active = false; };
  }, [storeId]);

  useEffect(() => {
    let active = true;
    async function loadCartCount() {
      if (!user) { setCartCount(0); setAddedQuantities({}); return; }
      try {
        const supabase = getSupabaseClient();
        const { data: cart, error: cartError } = await supabase.from("carts")
          .select("id").eq("customer_id", user.id).eq("status", "active").maybeSingle();
        if (!active) return;
        if (cartError) throw cartError;
        if (!cart) { setCartCount(0); setAddedQuantities({}); return; }
        const { data, error: itemsError } = await supabase.from("cart_items")
          .select("sku_id, store_id, quantity").eq("cart_id", cart.id);
        if (!active) return;
        if (itemsError) throw itemsError;
        const items = data ?? [];
        setCartCount(items.reduce((sum, item) => sum + Number(item.quantity), 0));
        setAddedQuantities(Object.fromEntries(items
          .filter(item => item.store_id === storeId)
          .map(item => [item.sku_id, Number(item.quantity)])));
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Your cart could not be loaded.");
      }
    }
    void loadCartCount();
    return () => { active = false; };
  }, [user, storeId]);

  const visibleProducts = useMemo(() => {
    const aliases: Record<string, string[]> = {
      atta: ["aata", "flour"], aata: ["atta", "flour"], flour: ["atta", "aata"],
      milk: ["doodh"], doodh: ["milk"], bread: ["pav", "bun"],
      eggs: ["egg", "anda", "ande"], egg: ["eggs", "anda", "ande"],
      salt: ["namak"], namak: ["salt"], oil: ["tel"], tel: ["oil"],
      tea: ["chai"], chai: ["tea"], biscuits: ["biscuit"],
      biscuit: ["biscuits"], noodles: ["noodle"],
    };
    const tokens = search.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter(Boolean);
    return products.filter(product => {
      if (!tokens.length) return true;
      const searchable = [product.title, product.brand, product.category, product.pack_size, product.sku_code]
        .filter(Boolean).join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " ");
      return tokens.every(token => searchable.includes(token) ||
        (aliases[token] ?? []).some(alias => searchable.includes(alias)));
    });
  }, [products, search]);
  const selectedStore = stores.find(store => store.store_id === storeId);
  const orderedStores = useMemo(() => {
    if (!preferredLocation) return stores;
    const locality = preferredLocation.locality.trim().toLowerCase();
    const city = preferredLocation.city.trim().toLowerCase();
    const postalCode = preferredLocation.postalCode.replace(/\D/g, "");
    const score = (store: MarketplaceStore) => {
      const storeLocality = (store.area ?? "").trim().toLowerCase();
      const storeCity = (store.city ?? "").trim().toLowerCase();
      const storePostalCode = (store.postal_code ?? "").replace(/\D/g, "");
      if (postalCode && storePostalCode && storePostalCode === postalCode) return 0;
      if (locality && storeLocality === locality) return 1;
      if (locality && storeLocality && (storeLocality.includes(locality) || locality.includes(storeLocality))) return 2;
      if (city && storeCity === city) return 3;
      if (city && storeCity && (storeCity.includes(city) || city.includes(storeCity))) return 4;
      return 5;
    };
    return [...stores].sort((a, b) => score(a) - score(b));
  }, [stores, preferredLocation]);
  useEffect(() => {
    if (!preferredLocation || !orderedStores.length) return;
    const locality = preferredLocation.locality.trim().toLowerCase();
    const city = preferredLocation.city.trim().toLowerCase();
    const postalCode = preferredLocation.postalCode.replace(/\D/g, "");
    const matchingStore = orderedStores.find(store => {
      const area = (store.area ?? "").trim().toLowerCase();
      const storeCity = (store.city ?? "").trim().toLowerCase();
      const storePostalCode = (store.postal_code ?? "").replace(/\D/g, "");
      return (postalCode && storePostalCode === postalCode) ||
        (locality && area === locality) || (city && storeCity === city);
    });
    if (matchingStore) setStoreId(current => current === matchingStore.store_id ? current : matchingStore.store_id);
  }, [preferredLocation, orderedStores]);
  const categories = useMemo(() => Array.from(new Set(products.map(product => product.category).filter((value): value is string => Boolean(value)))).slice(0, 8), [products]);

  const addToCart = async (product: MarketplaceProduct) => {
    if (!user) { toast.error("Sign in to add products to your live cart."); return; }
    if (addingSku) return;
    setAddingSku(product.sku_id); setError("");
    try {
      const { data, error: addError } = await getSupabaseClient().rpc("add_lokli_cart_item", {
        p_store_id: storeId, p_sku_id: product.sku_id, p_quantity: 1,
      });
      if (addError) throw addError;
      const result = data as { item_quantity_total?: number } | null;
      setCartCount(Number(result?.item_quantity_total ?? cartCount + 1));
      setAddedQuantities(current => ({ ...current, [product.sku_id]: (current[product.sku_id] ?? 0) + 1 }));
      toast.success(product.title + " added to your live cart.");
    } catch (addError) {
      const message = addError instanceof Error ? addError.message : "This product could not be added to your cart. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setAddingSku(null);
    }
  };

  return (
    <section id="shop-local" className="mt-6 scroll-mt-5 overflow-hidden rounded-[30px] border border-[#e3e8f1] bg-white shadow-[0_16px_50px_rgba(27,42,72,.06)] sm:rounded-[34px]">
      <div className="relative overflow-hidden bg-[#edf3ff] px-5 py-5 sm:px-7 sm:py-6">
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-20 h-48 w-48 rounded-full bg-[#b8a8ff]/35 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl"><span className="inline-flex items-center gap-1.5 rounded-full border border-[#d9e0f1] bg-white/80 px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-[.17em] text-[#596b91]"><Sparkles className="h-3 w-3 text-[#8267db]" /> The neighbourhood edit</span>
            <h2 className="mt-3 text-2xl font-black tracking-[-.045em] text-[#18233d] sm:text-3xl">Shop local. <span className="text-[#7160d7]">Feel good.</span></h2><p className="mt-1.5 text-xs leading-5 text-[#697895]">Browse real products and prices published by participating local marts.</p></div>
          <div className="flex items-center gap-2"><span className="inline-flex items-center gap-1.5 rounded-full border border-[#d7e4d5] bg-white/85 px-3 py-2 text-[9px] font-extrabold text-[#39724c]"><span className="h-1.5 w-1.5 rounded-full bg-[#4ba66a]" /> LIVE OFFERS</span>
            {user ? <Link href="/customer/checkout" className="inline-flex items-center gap-1.5 rounded-full bg-[#17223a] px-4 py-2.5 text-[10px] font-extrabold text-white shadow-lg transition hover:-translate-y-0.5"><ShoppingBag className="h-3.5 w-3.5" /> Cart · {cartCount}</Link> : <Link href="/auth" className="rounded-full bg-[#17223a] px-4 py-2.5 text-[10px] font-extrabold text-white">Sign in to shop</Link>}</div>
        </div>
      </div>
      <div className="p-4 sm:p-6">
        {storesLoading ? <div className="animate-pulse rounded-2xl bg-[#f2f4f8] p-8 text-sm text-[#73809a]">Finding local stores…</div> : null}
        {!storesLoading && error && !storeId ? <p role="alert" className="rounded-xl bg-[#fff1ee] p-4 text-sm text-[#a34d45]">{error}</p> : null}
        {!storesLoading && !error && stores.length === 0 ? <div className="rounded-2xl border border-dashed border-[#d8deeb] bg-[#f8f9fc] p-7 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white text-[#7c70d4] shadow-sm"><Store className="h-5 w-5" /></span><h3 className="mt-3 text-sm font-extrabold text-[#27334e]">Your local shelves are getting ready</h3><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-[#7c879b]">Participating marts will appear here once their stores are active and products are published.</p></div> : null}
        {stores.length > 0 ? <>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"><label className="block text-[10px] font-extrabold uppercase tracking-[.13em] text-[#76829a]" htmlFor="lokli-marketplace-store">Choose your local mart
            <select id="lokli-marketplace-store" value={storeId} onChange={event => { setStoreId(event.target.value); setAddedQuantities({}); }} className="mt-2 w-full rounded-2xl border border-[#e2e7f0] bg-[#f9faff] px-4 py-3.5 text-sm font-bold normal-case tracking-normal text-[#202c46] outline-none transition focus:border-[#8b7be0] focus:ring-4 focus:ring-[#8b7be0]/10 sm:min-w-[300px]">{orderedStores.map(store => <option key={store.store_id} value={store.store_id}>{store.store_name} · {[store.area, store.city].filter(Boolean).join(", ")}</option>)}</select></label>
            <div className="inline-flex items-center gap-2 rounded-2xl bg-[#f6f7fb] px-3 py-3 text-[10px] font-semibold text-[#77839a]"><MapPin className="h-3.5 w-3.5 shrink-0 text-[#7c70d4]" /><span>{selectedStore?.address || [selectedStore?.area, selectedStore?.city].filter(Boolean).join(", ") || "Store location not provided"}{preferredLocation ? <span className="ml-1 text-[#6253c1]">· Delivery area saved</span> : null}</span></div></div>
          <div className="relative mt-4"><Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8994a9]" /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search milk, atta, doodh, snacks…" aria-label="Search products in selected local mart" className="w-full rounded-2xl border border-[#e2e7f0] bg-[#f9faff] py-3.5 pl-11 pr-4 text-sm text-[#202c46] outline-none transition placeholder:text-[#9aa4b6] focus:border-[#8b7be0] focus:bg-white focus:ring-4 focus:ring-[#8b7be0]/10" /></div>
          {!search.trim() ? <div className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label="Popular searches">{["Milk", "Atta", "Doodh", "Bread", "Eggs", "Biscuits"].map(term => <button key={term} type="button" onClick={() => setSearch(term)} className="shrink-0 rounded-full border border-[#e5e8f0] bg-[#fafbfe] px-3 py-2 text-[10px] font-bold text-[#68758e] transition hover:border-[#aaa0e8] hover:bg-[#f3f0ff] hover:text-[#6253c1]">{term}</button>)}</div> : null}
          {categories.length ? <div className="mt-3 flex gap-2 overflow-x-auto pb-1">{["All products", ...categories].map(category => <button key={category} type="button" onClick={() => setSearch(category === "All products" ? "" : category)} className={`shrink-0 rounded-full border px-3.5 py-2 text-[10px] font-bold transition ${(category === "All products" ? !search : search === category) ? "border-[#202c46] bg-[#202c46] text-white" : "border-[#e5e8f0] bg-white text-[#68758e] hover:border-[#aaa0e8] hover:text-[#6253c1]"}`}>{category}</button>)}</div> : null}
          <div className="mt-5 flex items-end justify-between gap-3"><div><p className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#929bb0]">Fresh from your mart</p><h3 className="mt-1 text-lg font-black tracking-tight text-[#202c46]">The everyday edit</h3></div><span className="text-[10px] font-semibold text-[#8b95a9]">{catalogLoading ? "Updating…" : visibleProducts.length + " products"}</span></div>
          {catalogLoading ? <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{Array.from({length:4}).map((_,i)=><div key={i} className="h-56 animate-pulse rounded-[22px] bg-[#f1f3f8]" />)}</div> : null}
          {error && storeId ? <p role="alert" className="mt-3 rounded-xl bg-[#fff1ee] p-3 text-xs text-[#a34d45]">{error}</p> : null}
          {!catalogLoading && !error && visibleProducts.length === 0 ? <div className="mt-4 rounded-2xl bg-[#f7f8fc] p-6 text-center text-xs text-[#77839a]">No published products match this search. Try another name or category.</div> : null}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{visibleProducts.map((product,index) => { const saving=Math.max(0,Number(product.mrp_paise)-Number(product.selling_price_paise)); const discount=Number(product.mrp_paise)>0?Math.round(saving/Number(product.mrp_paise)*100):0; const imageUrl=productImageUrl(product.image_path); return <article key={product.sku_id} className="group flex min-w-0 flex-col overflow-hidden rounded-[22px] border border-[#e8ebf2] bg-white transition duration-200 hover:-translate-y-1 hover:border-[#d3cff0] hover:shadow-[0_15px_35px_rgba(30,42,70,.09)]">
            <div className={`relative grid h-28 place-items-center overflow-hidden sm:h-32 ${["bg-[#edf5e8]","bg-[#f1edff]","bg-[#eaf4fb]","bg-[#fff1e8]"][index%4]}`}><div aria-hidden="true" className="absolute -right-5 -top-7 h-24 w-24 rounded-full bg-white/55 blur-xl" /><Package className="relative h-10 w-10 text-[#647c83] transition duration-300 group-hover:scale-110" strokeWidth={1.25} />{imageUrl?<img src={imageUrl} alt={product.title} loading="lazy" className="absolute inset-0 h-full w-full object-contain p-3 mix-blend-multiply transition duration-300 group-hover:scale-105" onError={event=>{event.currentTarget.style.display="none";}} />:null}{discount>0?<span className="absolute left-2.5 top-2.5 rounded-full bg-[#17223a] px-2 py-1 text-[8px] font-extrabold text-[#d7ff9c]">{discount}% OFF</span>:null}<span className="absolute bottom-2 right-2 rounded-full bg-white/75 px-2 py-1 text-[8px] font-bold text-[#69758c] backdrop-blur">{Number(product.available_quantity)} available</span></div>
            <div className="flex flex-1 flex-col p-3"><p className="truncate text-[9px] font-bold uppercase tracking-[.12em] text-[#8b95a9]">{product.brand||product.category||"Local pick"}</p><h4 className="mt-1 line-clamp-2 min-h-10 text-[12px] font-extrabold leading-5 text-[#202c46] sm:text-[13px]">{product.title}</h4><p className="mt-0.5 truncate text-[9px] text-[#929bb0]">{product.pack_size||product.sku_code||"Standard pack"}</p>
              <div className="mt-auto flex items-end justify-between gap-1 pt-3"><div className="min-w-0"><p className="text-sm font-black tracking-tight text-[#26324c]">{money(product.selling_price_paise)}</p>{product.mrp_paise>product.selling_price_paise?<p className="text-[9px] text-[#9ba3b1] line-through">{money(product.mrp_paise)}</p>:null}</div><span className="text-[8px] font-bold text-[#6d8e55]">In store</span></div>
              <button type="button" onClick={()=>void addToCart(product)} disabled={!user||addingSku===product.sku_id||Number(product.available_quantity)<1||(addedQuantities[product.sku_id]??0)>=Number(product.available_quantity)} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#202c46] px-2 py-2.5 text-[10px] font-extrabold text-white transition hover:bg-[#4c4d85] active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-45">{!user?"Sign in to add":addingSku===product.sku_id?"Adding…":(addedQuantities[product.sku_id]??0)>=Number(product.available_quantity)?"Stock limit reached":addedQuantities[product.sku_id]?"Add another · "+addedQuantities[product.sku_id]+" in cart":"Add to cart"} <ArrowUpRight className="h-3 w-3" /></button></div>
          </article>;})}</div>
        </> : null}
      </div>
    </section>
  );}
