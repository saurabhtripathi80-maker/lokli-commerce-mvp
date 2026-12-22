import React, { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowUpRight, MapPin, Package, Search, ShoppingBag, Sparkles, Store } from "lucide-react";
import { toast } from "sonner";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type MarketplaceStore = {
  store_id: string; store_name: string; address: string | null;
  area: string | null; city: string | null; postal_code: string | null; delivery_radius_km: number | null;
  listing_status: "open" | "opening_soon"; can_order: boolean; distance_km: number | null;
  average_delivery_minutes: number | null; has_delivery_history: boolean;
};
type MarketplaceProduct = {
  store_id: string; store_name: string; area: string | null; city: string | null; postal_code: string | null; listing_status: "open" | "opening_soon"; can_order: boolean;
  sku_id: string; title: string; brand: string | null; category: string | null;
  pack_size: string | null; quantity_unit:string; sku_code: string; selling_price_paise: number | null;
  mrp_paise: number | null; image_path: string | null;
};
const productImageUrl = (path: string | null) => path ? getSupabaseClient().storage.from("product-media").getPublicUrl(path).data.publicUrl : null;
const money = (minor: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 2,
}).format(Number(minor) / 100);

export function NativeMarketplaceSection({ preferredLocation = null }: { preferredLocation?: { locality: string; city: string; postalCode: string; latitude?: number | null; longitude?: number | null } | null }) {
  const { user } = useOptionalSupabaseAuth();
  const [stores, setStores] = useState<MarketplaceStore[]>([]);
  const [storeId, setStoreId] = useState(() => new URLSearchParams(window.location.search).get("mart") ?? "");
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get("search") ?? "");
  const [selectedCategory, setSelectedCategory] = useState(() => new URLSearchParams(window.location.search).get("category") ?? "All");
  const [selectedStoreOnly, setSelectedStoreOnly] = useState(() => Boolean(new URLSearchParams(window.location.search).get("mart")));
  const [storesLoading, setStoresLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [error, setError] = useState("");
  const [addingSku, setAddingSku] = useState<string | null>(null);
  const [quantityProduct, setQuantityProduct] = useState<MarketplaceProduct | null>(null);
  const [selectedQuantity, setSelectedQuantity] = useState("1");
  const [cartCount, setCartCount] = useState(0);
  const [addedQuantities, setAddedQuantities] = useState<Record<string, number>>({});
  const [cartLineIds, setCartLineIds] = useState<Record<string, string>>({});
  const [updatingCartKey, setUpdatingCartKey] = useState<string | null>(null);
  const [showAllStores, setShowAllStores] = useState(false);
  const [storeSearch, setStoreSearch] = useState("");

  useEffect(() => {
    let active = true;
    async function loadStores() {
      setStoresLoading(true);
      setError("");
      try {
        const { data, error: queryError } = await getSupabaseClient().rpc("get_lokli_customer_nearby_retailers_v1", {
          p_customer_latitude: preferredLocation?.latitude ?? null,
          p_customer_longitude: preferredLocation?.longitude ?? null,
          p_locality: preferredLocation?.locality ?? null,
          p_city: preferredLocation?.city ?? null,
          p_postal_code: preferredLocation?.postalCode ?? null,
        });
        if (!active) return;
        if (queryError) throw queryError;
        const nextStores = (data ?? []) as MarketplaceStore[];
        setStores(nextStores);
        setStoreId(current => current && nextStores.some(store => store.store_id === current)
          ? current : nextStores.find(store => store.can_order)?.store_id ?? nextStores[0]?.store_id ?? "");
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Local stores could not be loaded. Please try again.");
      } finally {
        if (active) setStoresLoading(false);
      }
    }
    void loadStores();
    return () => { active = false; };
  }, [preferredLocation?.latitude, preferredLocation?.longitude, preferredLocation?.locality, preferredLocation?.city, preferredLocation?.postalCode]);

  useEffect(() => {
    let active = true;
    async function loadCatalog() {
      setCatalogLoading(true);
      setError("");
      try {
        const { data, error: queryError } = await getSupabaseClient().rpc("get_lokli_customer_all_retailer_products_v1");
        if (!active) return;
        if (queryError) throw queryError;
        setProducts((data ?? []) as MarketplaceProduct[]);
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Products from local marts could not be loaded. Please try again.");
          setProducts([]);
        }
      } finally {
        if (active) setCatalogLoading(false);
      }
    }
    void loadCatalog();
    return () => { active = false; };
  }, [stores]);

  useEffect(() => {
    let active = true;
    async function loadCartCount() {
      if (!user) { setCartCount(0); setAddedQuantities({}); setCartLineIds({}); return; }
      try {
        const supabase = getSupabaseClient();
        const { data: cart, error: cartError } = await supabase.from("carts")
          .select("id").eq("customer_id", user.id).eq("status", "active").maybeSingle();
        if (!active) return;
        if (cartError) throw cartError;
        if (!cart) { setCartCount(0); setAddedQuantities({}); setCartLineIds({}); return; }
        const { data, error: itemsError } = await supabase.from("cart_items")
          .select("id, sku_id, store_id, quantity").eq("cart_id", cart.id);
        if (!active) return;
        if (itemsError) throw itemsError;
        const items = data ?? [];
        setCartCount(items.reduce((sum, item) => sum + Number(item.quantity), 0));
        setAddedQuantities(Object.fromEntries(items.map(item => [`${item.store_id}:${item.sku_id}`, Number(item.quantity)])));
        setCartLineIds(Object.fromEntries(items.map(item => [`${item.store_id}:${item.sku_id}`, item.id])));
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Your cart could not be loaded.");
      }
    }
    void loadCartCount();
    const onCartUpdated = () => { void loadCartCount(); };
    window.addEventListener("lokli:cart-updated", onCartUpdated);
    return () => { active = false; window.removeEventListener("lokli:cart-updated", onCartUpdated); };
  }, [user, storeId]);

  const visibleProducts = useMemo(() => {
    const aliases: Record<string, string[]> = {
      atta: ["aata", "flour"], aata: ["atta", "flour"], flour: ["atta", "aata"],
      milk: ["doodh"], doodh: ["milk"], bread: ["pav", "bun"],
      eggs: ["egg", "anda", "ande"], egg: ["eggs", "anda", "ande"],
      salt: ["namak"], namak: ["salt"], oil: ["tel"], tel: ["oil"],
      tea: ["chai"], chai: ["tea"], biscuits: ["biscuit"], biscuit: ["biscuits"], noodles: ["noodle"],
    };
    const tokens = search.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter(Boolean);
    return products.filter(product => {
      if (selectedStoreOnly && storeId && product.store_id !== storeId) return false;
      if (selectedCategory !== "All" && product.category !== selectedCategory) return false;
      if (!tokens.length) return true;
      const searchable = [product.title, product.brand, product.category, product.pack_size, product.sku_code, product.store_name]
        .filter(Boolean).join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " ");
      return tokens.every(token => searchable.includes(token) ||
        (aliases[token] ?? []).some(alias => searchable.includes(alias)));
    });
  }, [products, search, selectedCategory, selectedStoreOnly, storeId]);
  const selectedStore = stores.find(store => store.store_id === storeId);
  const orderedStores = [...stores].sort((a,b) => (a.distance_km ?? Number.POSITIVE_INFINITY) - (b.distance_km ?? Number.POSITIVE_INFINITY));
  const visibleStores = orderedStores.filter(store => !storeSearch.trim() || `${store.store_name} ${store.area ?? ""} ${store.city ?? ""}`.toLowerCase().includes(storeSearch.trim().toLowerCase()));
  const categories = useMemo(() => Array.from(new Set(products.map(product => product.category).filter((value): value is string => Boolean(value)))).sort((a,b)=>a.localeCompare(b)), [products]);

  const quantityStepFor = (unit: string) => {
    const normalized = unit.trim().toLowerCase();
    if (/^(kg|l|lt|litre|liter|liters|litres)$/.test(normalized)) return 0.1;
    if (/^(g|gm|gram|grams|ml|milliliter|millilitre)$/.test(normalized)) return 100;
    return 1;
  };

  const updateProductCartQuantity = async (product: MarketplaceProduct, nextQuantity: number) => {
    if (!user || updatingCartKey) return;
    const key = `${product.store_id}:${product.sku_id}`;
    const lineId = cartLineIds[key];
    if (!lineId) { if (nextQuantity > 0) await addToCart(product, nextQuantity); return; }
    setUpdatingCartKey(key);
    try {
      const { error: updateError } = await getSupabaseClient().rpc("update_lokli_cart_item", {
        p_cart_item_id: lineId, p_quantity: Math.max(0, Math.round(nextQuantity * 1000) / 1000),
      });
      if (updateError) throw updateError;
      window.dispatchEvent(new Event("lokli:cart-updated"));
      const safeNext = Math.max(0, Math.round(nextQuantity * 1000) / 1000);
      setAddedQuantities(current => { const next = { ...current }; if (safeNext <= 0) delete next[key]; else next[key] = safeNext; return next; });
      if (safeNext <= 0) setCartLineIds(current => { const next = { ...current }; delete next[key]; return next; });
      setCartCount(current => Math.max(0, current - (addedQuantities[key] ?? 0) + safeNext));
      toast.success(safeNext > 0 ? "Cart quantity updated." : "Product removed from cart.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Cart quantity could not be updated.";
      setError(message); toast.error(message);
    } finally { setUpdatingCartKey(null); }
  };

  const addToCart = async (product: MarketplaceProduct, quantity: number) => {
    if (!user) { toast.error("Sign in to add products to your live cart."); return; }
    if (!product.can_order) { toast.info("This product will be available when the mart is ready."); return; }
    if (addingSku) return;
    setAddingSku(product.sku_id); setError("");
    try {
      const { data, error: addError } = await getSupabaseClient().rpc("add_lokli_cart_item", {
        p_store_id: product.store_id, p_sku_id: product.sku_id, p_quantity: quantity,
      });
      if (addError) throw addError;
      const result = data as { item_quantity_total?: number } | null;
      setCartCount(Number(result?.item_quantity_total ?? cartCount + quantity));
      setAddedQuantities(current => ({ ...current, [`${product.store_id}:${product.sku_id}`]: (current[`${product.store_id}:${product.sku_id}`] ?? 0) + quantity }));
      window.dispatchEvent(new Event("lokli:cart-updated"));
      setQuantityProduct(null);
      toast.success(`${quantity} × ${product.title} added to your live cart.`);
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
      <div className="relative overflow-hidden bg-gradient-to-br from-[#fff0d9] via-[#ffe8ef] to-[#eee7ff] px-5 py-5 sm:px-7 sm:py-6">
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-20 h-48 w-48 rounded-full bg-[#b8a8ff]/35 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl"><span className="inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/75 px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-[.17em] text-[#8a4d73]"><Sparkles className="h-3 w-3 text-[#8267db]" /> The neighbourhood edit</span>
            <h2 className="mt-3 text-2xl font-black tracking-[-.045em] text-[#3d2149] sm:text-3xl">Shop local. <span className="text-[#a23e8c]">Feel good.</span></h2><p className="mt-1.5 text-xs leading-5 text-[#765e79]">Browse real products and prices published by participating local marts.</p></div>
          <div className="flex items-center gap-2"><span className="inline-flex items-center gap-1.5 rounded-full border border-[#bfe6cc] bg-white/90 px-3 py-2 text-[9px] font-extrabold text-[#39724c]"><span className="h-1.5 w-1.5 rounded-full bg-[#4ba66a]" /> LIVE OFFERS</span>
            {user ? <Link href="/customer/cart" className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#6726ba] to-[#a13ec0] px-4 py-2.5 text-[10px] font-extrabold text-white shadow-lg transition hover:-translate-y-0.5"><ShoppingBag className="h-3.5 w-3.5" /> Cart · {cartCount}</Link> : <Link href="/auth" className="rounded-full bg-[#17223a] px-4 py-2.5 text-[10px] font-extrabold text-white">Sign in to shop</Link>}</div>
        </div>
      </div>
      <div className="p-4 sm:p-6">
        {storesLoading ? <div className="animate-pulse rounded-2xl bg-[#f2f4f8] p-8 text-sm text-[#73809a]">Finding local stores…</div> : null}
        {!storesLoading && error && !storeId ? <p role="alert" className="rounded-xl bg-[#fff1ee] p-4 text-sm text-[#a34d45]">{error}</p> : null}
        {!storesLoading && !error && stores.length === 0 ? <div className="rounded-2xl border border-dashed border-[#d8deeb] bg-[#f8f9fc] p-7 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white text-[#7c70d4] shadow-sm"><Store className="h-5 w-5" /></span><h3 className="mt-3 text-sm font-extrabold text-[#27334e]">Your local shelves are getting ready</h3><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-[#7c879b]">Participating marts will appear here once their stores are active and products are published.</p></div> : null}
        {stores.length > 0 ? <>
          <section aria-label="Nearby retailers" className="mb-5">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div><p className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#8a95aa]">Local retailer network</p><h3 className="mt-1 text-lg font-black text-[#202c46]">Stores nearby</h3><p className="mt-1 text-[10px] text-[#7b879d]">All onboarded marts, ordered nearest to farthest.</p></div>
              {stores.length > 4 ? <button type="button" aria-label="See all retailers" onClick={() => setShowAllStores(value => !value)} className="shrink-0 rounded-full border border-[#e0e5ef] px-3 py-2 text-[10px] font-extrabold text-[#5e58a4]">{showAllStores ? "Show nearby" : "See all stores"}</button> : null}
            </div>
            <div className="relative mb-3"><Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8994a9]"/><input value={storeSearch} onChange={event=>{setStoreSearch(event.target.value);setShowAllStores(true);}} placeholder="Search any store by name or area…" aria-label="Search all onboarded stores" className="w-full rounded-2xl border border-[#e2e7f0] bg-[#f9faff] py-3 pl-11 pr-4 text-sm outline-none focus:border-[#8b7be0] focus:ring-4 focus:ring-[#8b7be0]/10"/></div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {(showAllStores || storeSearch.trim() ? visibleStores : visibleStores.slice(0,4)).map(store => (
                <button key={store.store_id} type="button" onClick={() => { setStoreId(store.store_id); setSelectedStoreOnly(true); setAddedQuantities({}); }} className={`rounded-2xl border p-3 text-left transition hover:border-[#aaa0e8] hover:shadow-sm ${storeId===store.store_id ? "border-[#8475d7] bg-[#f7f5ff]" : "border-[#e6eaf1] bg-white"}`}>
                  <div className="flex items-start justify-between gap-2"><span className="min-w-0 text-sm font-extrabold text-[#202c46]">{store.store_name}</span><span className={`shrink-0 rounded-full px-2 py-1 text-[8px] font-extrabold ${store.can_order ? "bg-[#eaf6eb] text-[#39724c]" : "bg-[#fff4df] text-[#94651a]"}`}>{store.can_order ? "Open" : "Opening soon"}</span></div>
                  <p className="mt-1 truncate text-[10px] text-[#77839a]">{[store.area,store.city].filter(Boolean).join(", ") || "Location details being updated"}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] font-semibold text-[#64718a]">
                    <span>{store.distance_km != null ? `${Number(store.distance_km).toFixed(1)} km away` : "Distance pending"}</span>
                    <span>{store.has_delivery_history && store.average_delivery_minutes != null ? `Avg. delivery ${store.average_delivery_minutes} min` : "Delivery time coming soon"}</span>
                  </div>
                  <p className="mt-2 text-[9px] font-extrabold text-[#6253c1]">{store.can_order ? "View mart products →" : "Store listing visible · ordering not active"}</p>
                </button>
              ))}
            </div>
          </section>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"><label className="block text-[10px] font-extrabold uppercase tracking-[.13em] text-[#76829a]" htmlFor="lokli-marketplace-store">Choose your local mart
            <select id="lokli-marketplace-store" value={storeId} onChange={event => { setStoreId(event.target.value); setSelectedStoreOnly(true); setAddedQuantities({}); }} className="mt-2 w-full rounded-2xl border border-[#e2e7f0] bg-[#f9faff] px-4 py-3.5 text-sm font-bold normal-case tracking-normal text-[#202c46] outline-none transition focus:border-[#8b7be0] focus:ring-4 focus:ring-[#8b7be0]/10 sm:min-w-[300px]">{orderedStores.map(store => <option key={store.store_id} value={store.store_id}>{store.store_name} · {store.listing_status === "open" ? "Open" : "Opening soon"} · {[store.area, store.city].filter(Boolean).join(", ")}</option>)}</select></label>
            <div className="inline-flex items-center gap-2 rounded-2xl bg-[#f6f7fb] px-3 py-3 text-[10px] font-semibold text-[#77839a]"><MapPin className="h-3.5 w-3.5 shrink-0 text-[#7c70d4]" /><span>{selectedStore?.address || [selectedStore?.area, selectedStore?.city].filter(Boolean).join(", ") || "Store location not provided"}{preferredLocation ? <span className="ml-1 text-[#6253c1]">· Delivery area saved</span> : null}</span></div></div>
          <div className="mt-3 flex justify-end"><button type="button" onClick={() => setSelectedStoreOnly(false)} className={`rounded-full border px-3 py-2 text-[10px] font-extrabold ${selectedStoreOnly ? "border-[#e0e5ef] bg-white text-[#5e58a4]" : "border-[#202c46] bg-[#202c46] text-white"}`}>Show products from all retailers</button></div>
          <div className="relative mt-4"><Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8994a9]" /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search milk, atta, doodh, snacks…" aria-label="Search products across all active local marts" className="w-full rounded-2xl border border-[#e2e7f0] bg-[#f9faff] py-3.5 pl-11 pr-4 text-sm text-[#202c46] outline-none transition placeholder:text-[#9aa4b6] focus:border-[#8b7be0] focus:bg-white focus:ring-4 focus:ring-[#8b7be0]/10" /></div>
          {!search.trim() ? <div className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label="Popular searches">{["Milk", "Atta", "Doodh", "Bread", "Eggs", "Biscuits"].map(term => <button key={term} type="button" onClick={() => setSearch(term)} className="shrink-0 rounded-full border border-[#e5e8f0] bg-[#fafbfe] px-3 py-2 text-[10px] font-bold text-[#68758e] transition hover:border-[#aaa0e8] hover:bg-[#f3f0ff] hover:text-[#6253c1]">{term}</button>)}</div> : null}
          {categories.length ? <div className="mt-3 flex gap-2 overflow-x-auto pb-1">{["All products", ...categories].map(category => <button key={category} type="button" onClick={() => setSelectedCategory(category === "All products" ? "All" : category)} className={`shrink-0 rounded-full border px-3.5 py-2 text-[10px] font-bold transition ${(category === "All products" ? selectedCategory === "All" : selectedCategory === category) ? "border-[#202c46] bg-[#202c46] text-white" : "border-[#e5e8f0] bg-white text-[#68758e] hover:border-[#aaa0e8] hover:text-[#6253c1]"}`}>{category}</button>)}</div> : null}
          <div className="mt-5 flex items-end justify-between gap-3"><div><p className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#929bb0]">Products from all active marts</p><h3 className="mt-1 text-lg font-black tracking-tight text-[#202c46]">All products</h3></div><span className="text-[10px] font-semibold text-[#8b95a9]">{catalogLoading ? "Updating…" : visibleProducts.length + " products"}</span></div>
          {catalogLoading ? <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{Array.from({length:4}).map((_,i)=><div key={i} className="h-56 animate-pulse rounded-[22px] bg-[#f1f3f8]" />)}</div> : null}
          {error && storeId ? <p role="alert" className="mt-3 rounded-xl bg-[#fff1ee] p-3 text-xs text-[#a34d45]">{error}</p> : null}
          {!catalogLoading && !error && visibleProducts.length === 0 ? <div className="mt-4 rounded-2xl bg-[#f7f8fc] p-6 text-center text-xs text-[#77839a]">{selectedStore && !selectedStore.can_order ? "This mart is listed and visible. It will accept customer orders after its setup is complete." : "No published products match this search. Try another name or category."}</div> : null}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{visibleProducts.map((product,index) => { const saving=Math.max(0,Number(product.mrp_paise)-Number(product.selling_price_paise)); const discount=Number(product.mrp_paise)>0?Math.round(saving/Number(product.mrp_paise)*100):0; const imageUrl=productImageUrl(product.image_path); return <article key={`${product.store_id}:${product.sku_id}`} className="group flex min-w-0 flex-col overflow-hidden rounded-[22px] border border-[#e8ebf2] bg-white transition duration-200 hover:-translate-y-1 hover:border-[#d3cff0] hover:shadow-[0_15px_35px_rgba(30,42,70,.09)]">
            <div role="button" tabIndex={0} aria-label={`Preview ${product.title}`} onClick={()=>{setQuantityProduct(product);setSelectedQuantity(String(quantityStepFor(product.quantity_unit)));}} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setQuantityProduct(product);setSelectedQuantity(String(quantityStepFor(product.quantity_unit)));}}} className={`relative grid h-28 cursor-pointer place-items-center overflow-hidden sm:h-32 ${["bg-[#edf5e8]","bg-[#f1edff]","bg-[#eaf4fb]","bg-[#fff1e8]"][index%4]}`}><div aria-hidden="true" className="absolute -right-5 -top-7 h-24 w-24 rounded-full bg-white/55 blur-xl" /><Package className="relative h-10 w-10 text-[#647c83] transition duration-300 group-hover:scale-110" strokeWidth={1.25} />{imageUrl?<img src={imageUrl} alt={product.title} loading="lazy" className="absolute inset-0 h-full w-full object-contain p-3 mix-blend-multiply transition duration-300 group-hover:scale-105" onError={event=>{event.currentTarget.style.display="none";}} />:null}{product.can_order&&discount>0?<span className="absolute left-2.5 top-2.5 rounded-full bg-[#17223a] px-2 py-1 text-[8px] font-extrabold text-[#d7ff9c]">{discount}% OFF</span>:null}<span className="absolute bottom-2 right-2 rounded-full bg-white/75 px-2 py-1 text-[8px] font-bold text-[#69758c] backdrop-blur">{product.can_order?"In stock":"Coming soon"}</span></div>
            <div className="flex flex-1 flex-col p-3"><p className="truncate text-[9px] font-bold uppercase tracking-[.12em] text-[#8b95a9]">{product.brand||product.category||"Local pick"}</p><button type="button" onClick={()=>{setQuantityProduct(product);setSelectedQuantity(String(quantityStepFor(product.quantity_unit)));}} className="mt-1 min-h-10 text-left text-[12px] font-extrabold leading-5 text-[#202c46] hover:text-[#7a2fba] sm:text-[13px]">{product.title}</button><p className="mt-0.5 truncate text-[9px] text-[#929bb0]">{product.pack_size||product.sku_code||"Standard pack"} · {product.quantity_unit}</p><p className="mt-1 truncate text-[9px] font-semibold text-[#7160d7]">{product.store_name} · {[product.area,product.city].filter(Boolean).join(", ")}</p>
              <div className="mt-auto flex items-end justify-between gap-1 pt-3"><div className="min-w-0">{product.can_order&&product.selling_price_paise!=null?<><p className="text-sm font-black tracking-tight text-[#26324c]">{money(product.selling_price_paise)}</p>{product.mrp_paise!=null&&product.mrp_paise>product.selling_price_paise?<p className="text-[9px] text-[#9ba3b1] line-through">{money(product.mrp_paise)}</p>:null}</>:<p className="text-[10px] font-bold text-[#9a7a36]">Price coming soon</p>}</div><span className="text-[8px] font-bold text-[#6d8e55]">{product.can_order?"In store":"Opening soon"}</span></div>
              {addedQuantities[`${product.store_id}:${product.sku_id}`] ? <div className="mt-3 flex items-center justify-between rounded-xl bg-[#f0e8ff] p-1.5">
                <button type="button" aria-label={`Decrease ${product.title} quantity`} disabled={updatingCartKey===`${product.store_id}:${product.sku_id}`} onClick={()=>void updateProductCartQuantity(product,Math.max(0,Math.round((addedQuantities[`${product.store_id}:${product.sku_id}`]-quantityStepFor(product.quantity_unit))*1000)/1000))} className="grid h-8 w-9 place-items-center rounded-lg bg-white text-lg font-black text-[#6428a8] shadow-sm disabled:opacity-40">−</button>
                <span className="text-center text-[10px] font-black text-[#572294]">{addedQuantities[`${product.store_id}:${product.sku_id}`]} <span className="font-semibold">{product.quantity_unit}</span></span>
                <button type="button" aria-label={`Increase ${product.title} quantity`} disabled={updatingCartKey===`${product.store_id}:${product.sku_id}`} onClick={()=>void updateProductCartQuantity(product,Math.round((addedQuantities[`${product.store_id}:${product.sku_id}`]+quantityStepFor(product.quantity_unit))*1000)/1000)} className="grid h-8 w-9 place-items-center rounded-lg bg-[#742bc0] text-lg font-black text-white shadow-sm disabled:opacity-40">+</button>
              </div> : <button type="button" onClick={()=>{if(!user){toast.error("Sign in to add products to your live cart.");return;}setQuantityProduct(product);setSelectedQuantity(String(quantityStepFor(product.quantity_unit)));}} disabled={!user||!product.can_order||addingSku===product.sku_id} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#6324b7] to-[#d34f9b] px-2 py-2.5 text-[10px] font-extrabold text-white shadow-sm transition hover:from-[#4d1697] hover:to-[#9d3ec0] active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-45">{!user?"Sign in to add":!product.can_order?"Coming soon":"ADD"} <ArrowUpRight className="h-3 w-3" /></button>}</div>
          </article>;})}</div>
        </> : null}
      </div>
      {user ? <Link href="/customer/cart" aria-label={`Open cart with ${cartCount} items`} className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#17223a] px-4 py-3 text-sm font-extrabold text-white shadow-[0_12px_35px_rgba(23,34,58,.28)] transition hover:-translate-y-0.5"><ShoppingBag className="h-5 w-5" /><span>Cart</span><span className="grid min-w-6 h-6 place-items-center rounded-full bg-white px-1 text-[11px] text-[#17223a]">{cartCount}</span></Link> : null}
      {quantityProduct ? <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#10182b]/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setQuantityProduct(null);}}>
        <section role="dialog" aria-modal="true" aria-labelledby="lokli-quantity-title" className="w-full max-w-md overflow-hidden rounded-t-[28px] bg-white shadow-2xl sm:rounded-[28px]">
          <div className="relative grid h-48 place-items-center bg-gradient-to-br from-[#fff0d9] via-[#f7eaff] to-[#ffe8ef] sm:h-56">
            {productImageUrl(quantityProduct.image_path) ? <img src={productImageUrl(quantityProduct.image_path)!} alt={quantityProduct.title} className="h-full w-full object-contain p-5" /> : <Package className="h-20 w-20 text-[#9a72c8]" strokeWidth={1.1}/>}
            {Number(quantityProduct.mrp_paise)>Number(quantityProduct.selling_price_paise) ? <span className="absolute left-4 top-4 rounded-full bg-[#df4d83] px-3 py-1.5 text-[10px] font-black text-white">{Math.round((Number(quantityProduct.mrp_paise)-Number(quantityProduct.selling_price_paise))/Number(quantityProduct.mrp_paise)*100)}% OFF</span> : null}
            <button type="button" onClick={()=>setQuantityProduct(null)} aria-label="Close product preview" className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full bg-white/90 text-lg font-bold text-[#4b315d] shadow">×</button>
          </div>
          <div className="p-5">
            <p className="text-[10px] font-extrabold uppercase tracking-[.14em] text-[#9b5594]">{quantityProduct.brand || quantityProduct.category || "Local mart pick"}</p>
            <h3 id="lokli-quantity-title" className="mt-1 text-xl font-black leading-tight text-[#2d1d3c]">{quantityProduct.title}</h3>
            <p className="mt-1 text-xs text-[#7b6b83]">{quantityProduct.pack_size || quantityProduct.sku_code} · {quantityProduct.quantity_unit}</p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#fbf7ff] p-3">
              <div><p className="text-xl font-black text-[#5c239c]">{money(Number(quantityProduct.selling_price_paise||0))}</p>{quantityProduct.mrp_paise!=null&&quantityProduct.mrp_paise>Number(quantityProduct.selling_price_paise)?<p className="text-[10px] text-[#9a8c9e] line-through">{money(Number(quantityProduct.mrp_paise))}</p>:null}</div>
              <div className="text-right"><p className="text-[10px] font-extrabold text-[#4b8b5c]">Available at</p><p className="text-xs font-bold text-[#3d2a4a]">{quantityProduct.store_name}</p><p className="text-[10px] text-[#8a7d91]">{[quantityProduct.area,quantityProduct.city].filter(Boolean).join(", ")}</p></div>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3"><div><p className="text-xs font-extrabold text-[#3d2a4a]">Choose quantity</p><p className="text-[10px] text-[#8b7d92]">Adjust before adding to cart</p></div>
              <div className="flex items-center gap-2 rounded-xl border border-[#e7d9f1] bg-white p-1">
                <button type="button" aria-label="Decrease quantity" onClick={()=>setSelectedQuantity(value=>String(Math.max(quantityStepFor(quantityProduct.quantity_unit),Math.round((Number(value||0)-quantityStepFor(quantityProduct.quantity_unit))*1000)/1000)))} className="grid h-9 w-9 place-items-center rounded-lg bg-[#f3eaff] text-lg font-black text-[#6428a8]">−</button>
                <input id="lokli-selected-quantity" type="number" min="0.001" max="9999" step="0.001" value={selectedQuantity} onChange={event=>setSelectedQuantity(event.target.value)} className="h-9 w-16 text-center text-sm font-black text-[#3d2a4a] outline-none"/>
                <button type="button" aria-label="Increase quantity" onClick={()=>setSelectedQuantity(value=>String(Math.min(9999,Math.round((Number(value||0)+quantityStepFor(quantityProduct.quantity_unit))*1000)/1000)))} className="grid h-9 w-9 place-items-center rounded-lg bg-[#742bc0] text-lg font-black text-white">+</button>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-[#f0e8f3] pt-3"><span className="text-xs font-semibold text-[#776a80]">Estimated total</span><strong className="text-lg font-black text-[#3d2149]">{money(Math.round(Number(quantityProduct.selling_price_paise||0)*Number(selectedQuantity||0)))}</strong></div>
            <button type="button" disabled={addingSku===quantityProduct.sku_id||!Number.isFinite(Number(selectedQuantity))||Number(selectedQuantity)<=0||Number(selectedQuantity)>9999||Math.round(Number(selectedQuantity)*1000)!==Number(selectedQuantity)*1000} onClick={()=>void addToCart(quantityProduct,Number(selectedQuantity))} className="mt-4 w-full rounded-xl bg-gradient-to-r from-[#6726ba] via-[#8d35bd] to-[#df4e91] px-4 py-3.5 text-sm font-extrabold text-white shadow-lg disabled:opacity-45">{addingSku===quantityProduct.sku_id?"Adding selected quantity…":"Add selected quantity to cart"}</button>
          </div>
        </section></div>: null}
    </section>
  );}
