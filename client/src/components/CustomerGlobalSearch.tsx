import { useEffect, useState, type FormEvent } from "react";
import { Search, Store, Package, X, ArrowUpRight, ScanLine } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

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

const money = (paise: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 2,
}).format(Number(paise) / 100);

export function CustomerGlobalSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const openSearch = () => setOpen(true);
    window.addEventListener("lokli:open-customer-search", openSearch);
    return () => window.removeEventListener("lokli:open-customer-search", openSearch);
  }, []);

  const search = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 2) {
      setError("Type at least 2 letters to search products or marts.");
      setResults([]);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const { data, error: searchError } = await getSupabaseClient()
        .rpc("search_lokli_customer_marketplace_v1", { p_query: term });
      if (searchError) throw searchError;
      setResults((data ?? []) as SearchResult[]);
      if (!data?.length) setError("No matching live products or active marts found. Try another name.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Search is temporarily unavailable. Please try again.");
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const openResult = (result: SearchResult) => {
    setOpen(false);
    const params = new URLSearchParams();
    if (result.result_type === "mart") params.set("mart", result.store_id);
    else if (result.title) params.set("search", result.title);
    const searchParams = params.toString();
    window.location.href = "/customer" + (searchParams ? "?" + searchParams : "") + "#shop-local";
  };

  return (
    <>
      <div className="w-full">
        <button type="button" onClick={() => setOpen(true)} aria-label="Search products and marts"
          className="flex w-full items-center gap-3 rounded-full border border-[#e6e1fb] bg-[#f5f2ff] px-4 py-3.5 text-left text-sm text-[#77748f] shadow-inner transition hover:border-[#b8a8f0] hover:bg-white">
          <Search className="h-5 w-5 shrink-0 text-[#4e1bb8]" />
          <span className="min-w-0 flex-1 truncate">Search atta, milk, snacks…</span>
          <ScanLine className="h-5 w-5 shrink-0 text-[#4e1bb8]" />
        </button>
      </div>
      {open ? (
        <div className="fixed inset-0 z-[100] flex items-start justify-center bg-[#2c153e]/65 px-3 py-8 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Search Lokli">
          <section className="w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b border-[#f1e5f4] px-5 py-4">
              <div><p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#b34d9c]">Lokli search</p><h2 className="mt-1 text-lg font-black text-[#3b2349]">Find products and marts</h2></div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close search" className="rounded-full border border-[#e6e9f0] p-2 text-[#68758e]"><X className="h-4 w-4" /></button>
            </header>
            <form onSubmit={search} className="flex gap-2 p-4">
              <label className="sr-only" htmlFor="lokli-customer-global-search">Search products, brands or marts</label>
              <input id="lokli-customer-global-search" autoFocus value={query} onChange={event => setQuery(event.target.value)}
                placeholder="Search milk, Aashirvaad atta, ABC Mart…"
                className="min-w-0 flex-1 rounded-2xl border border-[#ecdff2] bg-[#fffaff] px-4 py-3 text-sm text-[#202c46] outline-none focus:border-[#8b7be0] focus:bg-white" />
              <button type="submit" disabled={loading} className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#6726ba] to-[#d34f9b] px-4 py-3 text-xs font-extrabold text-white disabled:opacity-50"><Search className="h-4 w-4" />{loading ? "Searching" : "Search"}</button>
            </form>
            {error ? <p role="status" className="mx-4 mb-3 rounded-xl bg-[#f7f5ff] px-3 py-2 text-xs text-[#655b9f]">{error}</p> : null}
            <div className="max-h-[60vh] space-y-2 overflow-y-auto px-4 pb-4">
              {results.map((result,index) => (
                <button key={result.result_type + ":" + result.store_id + ":" + (result.sku_id ?? index)} type="button" onClick={() => openResult(result)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-[#f0e3f4] p-3 text-left transition hover:border-[#d5a7e2] hover:bg-[#fff8fc]">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f4e9ff] text-[#8b3cbd]">{result.result_type === "mart" ? <Store className="h-5 w-5" /> : <Package className="h-5 w-5" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[9px] font-extrabold uppercase tracking-[.12em] text-[#8b95a9]">{result.result_type === "mart" ? "Mart" : [result.brand,result.category].filter(Boolean).join(" · ") || "Product"}</span>
                    <span className="mt-0.5 block truncate text-sm font-extrabold text-[#202c46]">{result.result_type === "mart" ? result.store_name : result.title}</span>
                    <span className="mt-0.5 block truncate text-[10px] text-[#7b879c]">{result.result_type === "mart" ? [result.area,result.city,result.postal_code].filter(Boolean).join(", ") + " · " + (result.can_order ? "Open" : "Opening soon") : result.store_name + " · " + [result.area,result.city].filter(Boolean).join(", ") + (result.can_order ? "" : " · Coming soon")}</span>
                  </span>
                  <span className="shrink-0 text-right">{result.result_type === "product" && result.can_order && result.selling_price_paise != null ? <strong className="block text-xs text-[#202c46]">{money(result.selling_price_paise)}</strong> : result.result_type === "product" ? <span className="block text-[9px] font-bold text-[#9a7a36]">Coming soon</span> : null}<ArrowUpRight className="ml-auto mt-1 h-4 w-4 text-[#8277c5]" /></span>
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
