import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Search, Store, Package, X, ArrowUpRight, ScanLine, Truck } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import type { CustomerDeliveryLocationValue } from "@/components/CustomerDeliveryLocation";

type SearchResult = {
  result_type: "mart" | "product";
  store_id: string;
  store_name: string;
  area: string | null;
  city: string | null;
  postal_code: string | null;
  listing_status: "open" | "opening_soon";
  can_order: boolean;
  sku_id: string | null;
  title: string | null;
  brand: string | null;
  category: string | null;
  pack_size: string | null;
  selling_price_paise: number | null;
  mrp_paise: number | null;
  image_path: string | null;
};
type NearbyStore = {
  store_id: string;
  distance_km: number | null;
  average_delivery_minutes: number | null;
  can_order: boolean;
};
type SortMode = "cheapest" | "nearest" | "fastest";
type FulfilmentMode = "delivery" | "pickup";
type ProductGroup = { key: string; title: string; brand: string; packSize: string; rows: SearchResult[] };

const money = (paise: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 2,
}).format(Number(paise) / 100);
const deliveryFeePaise = (distanceKm: number | null | undefined) => {
  if (distanceKm == null || !Number.isFinite(Number(distanceKm)) || Number(distanceKm) < 0 || Number(distanceKm) > 5) return null;
  return Number(distanceKm) <= 2 ? 2000 : 3500;
};
const normalise = (value: string | null | undefined) => (value ?? "").trim().toLocaleLowerCase("en-IN").replace(/\\s+/g, " ");

export function CustomerGlobalSearch({ preferredLocation = null }: { preferredLocation?: CustomerDeliveryLocationValue | null }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [nearbyStores, setNearbyStores] = useState<NearbyStore[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("cheapest");
  const [fulfilmentMode, setFulfilmentMode] = useState<FulfilmentMode>("delivery");

  useEffect(() => {
    const openSearch = () => setOpen(true);
    window.addEventListener("lokli:open-customer-search", openSearch);
    return () => window.removeEventListener("lokli:open-customer-search", openSearch);
  }, []);

  const storeInfo = useMemo(() => new Map(nearbyStores.map(store => [store.store_id, store])), [nearbyStores]);
  const productGroups = useMemo<ProductGroup[]>(() => {
    const products = results.filter(result => result.result_type === "product" && result.title);
    const grouped = new Map<string, ProductGroup>();
    for (const product of products) {
      const brand = product.brand?.trim() || "Unbranded";
      const packSize = product.pack_size?.trim() || "Pack size not listed";
      const key = normalise(product.title) + "|" + normalise(brand) + "|" + normalise(packSize);
      const group = grouped.get(key) ?? { key, title: product.title ?? "Product", brand, packSize, rows: [] };
      group.rows.push(product);
      grouped.set(key, group);
    }
    return Array.from(grouped.values()).map(group => {
      const sorted = [...group.rows].sort((a, b) => {
        const aStore = storeInfo.get(a.store_id);
        const bStore = storeInfo.get(b.store_id);
        const aFee = fulfilmentMode === "pickup" ? 0 : deliveryFeePaise(aStore?.distance_km);
        const bFee = fulfilmentMode === "pickup" ? 0 : deliveryFeePaise(bStore?.distance_km);
        if (sortMode === "nearest") return (aStore?.distance_km ?? Infinity) - (bStore?.distance_km ?? Infinity);
        if (sortMode === "fastest") return (aStore?.average_delivery_minutes ?? Infinity) - (bStore?.average_delivery_minutes ?? Infinity);
        const aTotal = a.selling_price_paise == null || aFee == null ? Infinity : Number(a.selling_price_paise) + aFee;
        const bTotal = b.selling_price_paise == null || bFee == null ? Infinity : Number(b.selling_price_paise) + bFee;
        return aTotal - bTotal;
      });
      return { ...group, rows: sorted };
    });
  }, [results, storeInfo, fulfilmentMode, sortMode]);

  const search = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 2) {
      setError("Search ke liye kam se kam 2 letters likhein.");
      setResults([]);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const db = getSupabaseClient();
      const [searchResponse, nearbyResponse] = await Promise.all([
        db.rpc("search_lokli_customer_marketplace_v1", { p_query: term }),
        db.rpc("get_lokli_customer_nearby_retailers_v1", {
          p_customer_latitude: preferredLocation?.latitude ?? null,
          p_customer_longitude: preferredLocation?.longitude ?? null,
          p_locality: preferredLocation?.locality ?? null,
          p_city: preferredLocation?.city ?? null,
          p_postal_code: preferredLocation?.postalCode ?? null,
        }),
      ]);
      if (searchResponse.error) throw searchResponse.error;
      setResults((searchResponse.data ?? []) as SearchResult[]);
      setNearbyStores(nearbyResponse.error ? [] : (nearbyResponse.data ?? []) as NearbyStore[]);
      if (!searchResponse.data?.length) setError("Is naam ka live product ya mart nahi mila. Doosra naam try karein.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Search abhi available nahi hai. Thodi der baad try karein.");
      setResults([]);
      setNearbyStores([]);
    } finally {
      setLoading(false);
    }
  };

  const openMart = (result: SearchResult) => {
    setOpen(false);
    window.location.href = "/customer?mart=" + encodeURIComponent(result.store_id) + "#shop-local";
  };

  const bestPriceKey = (group: ProductGroup) => {
    if (fulfilmentMode === "pickup") return group.rows.find(row => row.can_order && row.selling_price_paise != null)?.store_id;
    return group.rows.find(row => {
      const fee = deliveryFeePaise(storeInfo.get(row.store_id)?.distance_km);
      return row.can_order && row.selling_price_paise != null && fee != null;
    })?.store_id;
  };
  const fastestKey = (group: ProductGroup) => group.rows.find(row => row.can_order && storeInfo.get(row.store_id)?.average_delivery_minutes != null)?.store_id;

  return (
    <>
      <div className="w-full">
        <button type="button" onClick={() => setOpen(true)} aria-label="Search products and marts"
          className="flex w-full items-center gap-3 rounded-full border border-[#e6e1fb] bg-[#f5f2ff] px-4 py-3.5 text-left text-sm text-[#77748f] shadow-inner transition hover:border-[#b8a8f0] hover:bg-white">
          <Search className="h-5 w-5 shrink-0 text-[#4e1bb8]" />
          <span className="min-w-0 flex-1 truncate">Atta, doodh, snacks ya mart search karein…</span>
          <ScanLine className="h-5 w-5 shrink-0 text-[#4e1bb8]" />
        </button>
      </div>
      {open ? (
        <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-[#2c153e]/65 px-3 py-5 backdrop-blur-sm sm:py-8" role="dialog" aria-modal="true" aria-label="Search and compare Lokli prices">
          <section className="w-full max-w-3xl overflow-hidden rounded-3xl bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b border-[#f1e5f4] px-5 py-4">
              <div><p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#b34d9c]">Lokli price compare</p><h2 className="mt-1 text-lg font-black text-[#3b2349]">Ek product, alag-alag dukaan ke rates</h2></div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close search" className="rounded-full border border-[#e6e9f0] p-2 text-[#68758e]"><X className="h-4 w-4" /></button>
            </header>
            <form onSubmit={search} className="flex gap-2 p-4">
              <label className="sr-only" htmlFor="lokli-customer-global-search">Search products, brands or marts</label>
              <input id="lokli-customer-global-search" autoFocus value={query} onChange={event => setQuery(event.target.value)}
                placeholder="Jaise Aashirvaad Atta 5kg, Amul Taaza 1L…"
                className="min-w-0 flex-1 rounded-2xl border border-[#ecdff2] bg-[#fffaff] px-4 py-3 text-sm text-[#202c46] outline-none focus:border-[#8b7be0] focus:bg-white" />
              <button type="submit" disabled={loading} className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#6726ba] to-[#d34f9b] px-4 py-3 text-xs font-extrabold text-white disabled:opacity-50"><Search className="h-4 w-4" />{loading ? "Dhoondh rahe…" : "Search"}</button>
            </form>
            {results.some(result => result.result_type === "product") ? <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[#f0eaf5] bg-[#fcfaff] px-4 py-3">
              <div className="flex flex-wrap gap-2" aria-label="Fulfilment method">
                <button type="button" onClick={() => setFulfilmentMode("delivery")} className={`rounded-full px-3 py-2 text-[10px] font-extrabold ${fulfilmentMode === "delivery" ? "bg-[#5420b5] text-white" : "border border-[#e7dff1] bg-white text-[#65577c]"}`}><Truck className="mr-1 inline h-3 w-3"/> Delivery</button>
                <button type="button" onClick={() => setFulfilmentMode("pickup")} className={`rounded-full px-3 py-2 text-[10px] font-extrabold ${fulfilmentMode === "pickup" ? "bg-[#5420b5] text-white" : "border border-[#e7dff1] bg-white text-[#65577c]"}`}><Store className="mr-1 inline h-3 w-3"/> Store se pickup · ₹0 delivery</button>
              </div>
              <div className="flex flex-wrap gap-1.5" aria-label="Sort comparison">
                {([{key:"cheapest",label:"Lowest total"},{key:"nearest",label:"Nearest"},{key:"fastest",label:"Fastest"}] as const).map(option=><button key={option.key} type="button" onClick={()=>setSortMode(option.key)} className={`rounded-full px-3 py-2 text-[9px] font-extrabold ${sortMode === option.key ? "bg-[#eaffcb] text-[#456d1d]" : "border border-[#e7dff1] bg-white text-[#65577c]"}`}>{option.label}</button>)}
              </div>
            </div> : null}
            {error ? <p role="status" className="mx-4 mt-3 rounded-xl bg-[#f7f5ff] px-3 py-2 text-xs text-[#655b9f]">{error}</p> : null}
            <div className="max-h-[65vh] space-y-3 overflow-y-auto p-4">
              {results.filter(result => result.result_type === "mart").map((result,index) => (
                <button key={"mart:"+result.store_id+index} type="button" onClick={() => openMart(result)} className="flex w-full items-center gap-3 rounded-2xl border border-[#f0e3f4] p-3 text-left transition hover:border-[#d5a7e2] hover:bg-[#fff8fc]">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f4e9ff] text-[#8b3cbd]"><Store className="h-5 w-5"/></span>
                  <span className="min-w-0 flex-1"><span className="block text-[9px] font-extrabold uppercase tracking-[.12em] text-[#8b95a9]">Local mart</span><span className="mt-0.5 block truncate text-sm font-extrabold text-[#202c46]">{result.store_name}</span><span className="block truncate text-[10px] text-[#7b879c]">{[result.area,result.city,result.postal_code].filter(Boolean).join(", ")}</span></span><ArrowUpRight className="h-4 w-4 text-[#8277c5]"/>
                </button>
              ))}
              {productGroups.map(group => {
                const cheapest = bestPriceKey(group);
                const fastest = fastestKey(group);
                return <section key={group.key} className="overflow-hidden rounded-2xl border border-[#e8e0f3]">
                  <div className="bg-gradient-to-r from-[#f4edff] to-[#fff5eb] px-4 py-3"><p className="text-[9px] font-extrabold uppercase tracking-[.12em] text-[#8b58b7]">{group.brand} · {group.packSize}</p><h3 className="mt-0.5 text-sm font-black text-[#302044]">{group.title}</h3><p className="mt-1 text-[9px] text-[#80728e]">Same brand aur pack size ke live store listings</p></div>
                  <div className="divide-y divide-[#f0eaf5]">
                    {group.rows.map((result,index) => {
                      const nearby = storeInfo.get(result.store_id);
                      const fee = fulfilmentMode === "pickup" ? 0 : deliveryFeePaise(nearby?.distance_km);
                      const total = result.selling_price_paise == null || fee == null ? null : Number(result.selling_price_paise) + fee;
                      const isCheapest = result.store_id === cheapest && result.can_order;
                      const isFastest = result.store_id === fastest && result.can_order;
                      return <article key={result.store_id+":"+(result.sku_id??index)} className="p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="text-xs font-extrabold text-[#302044]">{result.store_name}</p><p className="mt-0.5 text-[9px] text-[#84788f]">{[result.area,result.city].filter(Boolean).join(", ") || "Area details unavailable"}</p></div><div className="flex flex-wrap gap-1">{isCheapest?<span className="rounded-full bg-[#eaffcb] px-2 py-1 text-[8px] font-black text-[#456d1d]">Sabse Sasta</span>:null}{isFastest?<span className="rounded-full bg-[#fff0dc] px-2 py-1 text-[8px] font-black text-[#a45c13]">Sabse Tez</span>:null}</div></div>
                        <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-4">
                          <div><p className="text-[#92869d]">Item price</p><strong className="text-xs text-[#302044]">{result.selling_price_paise == null ? "Price unavailable" : money(result.selling_price_paise)}</strong></div>
                          <div><p className="text-[#92869d]">{fulfilmentMode === "pickup" ? "Delivery charge" : "Delivery charge"}</p><strong className="text-xs text-[#302044]">{fee == null ? "Not available" : money(fee)}</strong></div>
                          <div><p className="text-[#92869d]">Total payable</p><strong className="text-xs text-[#5420b5]">{total == null ? "Confirm with store" : money(total)}</strong></div>
                          <div><p className="text-[#92869d]">Distance · time</p><strong className="text-xs text-[#302044]">{nearby?.distance_km == null ? "Distance pending" : Number(nearby.distance_km).toFixed(1)+" km"} · {nearby?.average_delivery_minutes == null ? "Time pending" : nearby.average_delivery_minutes+" min"}</strong></div>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className={`text-[9px] font-bold ${result.can_order ? "text-[#43804f]" : "text-[#a06b27]"}`}>{result.can_order ? "Orderable · exact stock quantity shared nahi hai" : "Abhi orderable nahi"}</span><button type="button" onClick={() => openMart(result)} className="inline-flex items-center gap-1 rounded-full bg-[#f1eaff] px-3 py-1.5 text-[9px] font-extrabold text-[#5b2aaa]">View store <ArrowUpRight className="h-3 w-3"/></button></div>
                      </article>;
                    })}
                  </div>
                </section>;
              })}
              {!loading && !error && results.length > 0 && productGroups.length === 0 && !results.some(result => result.result_type === "mart") ? <p className="rounded-xl bg-[#f7f5ff] p-4 text-xs text-[#655b9f]">Is search ke liye comparable product listings nahi mili.</p> : null}
            </div>
            {results.some(result => result.result_type === "product") ? <p className="border-t border-[#f0eaf5] px-4 py-3 text-[9px] leading-4 text-[#877b91]">Delivery fee rule: 2 km tak ₹20, 5 km tak ₹35. 5 km se aage fee is comparison mein confirm nahi hai. Stock quantity store API se expose nahi hoti, isliye sirf orderability dikhayi ja rahi hai.</p> : null}
          </section>
        </div>
      ) : null}
    </>
  );
}
