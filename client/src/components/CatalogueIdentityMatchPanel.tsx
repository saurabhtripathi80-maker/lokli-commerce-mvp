import React, { useState } from "react";
import { ChevronDown, ChevronUp, Loader2, SearchCheck, ShieldAlert } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import { rankCatalogueCandidates, suggestCatalogueCategoryNames } from "@/lib/catalogue-identity";

type MasterRow = {
  product_id: string;
  title: string;
  brand_name: string | null;
  pack_size_label: string | null;
  barcode: string | null;
  sku_id: string;
  mrp_paise: number | null;
};

type Props = {
  title: string;
  brand: string;
  pack: string;
  barcode: string;
  categoryNames: string[];
};

export function CatalogueIdentityMatchPanel({ title, brand, pack, barcode, categoryNames }: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState(false);
  const [matches, setMatches] = useState<Array<MasterRow & { score: number; reasons: string[] }>>([]);
  const [error, setError] = useState("");

  const categoryHints = suggestCatalogueCategoryNames(title, categoryNames);
  const findMatches = async () => {
    setOpen(true);
    if (checked || loading) return;
    setLoading(true);
    setError("");
    try {
      const db = getSupabaseClient();
      const queries = Array.from(new Set([title.trim(), brand.trim(), barcode.trim()].filter(Boolean))).slice(0, 3);
      const responses = await Promise.all(queries.map((query) => db.rpc("search_lokli_master_catalogue", {
        p_query: query,
        p_limit: 100,
        p_offset: 0,
      })));
      const failed = responses.find((response) => response.error);
      if (failed?.error) throw failed.error;
      const bySku = new Map<string, MasterRow>();
      for (const response of responses) {
        for (const row of (response.data ?? []) as MasterRow[]) bySku.set(row.sku_id, row);
      }
      const ranked = rankCatalogueCandidates(
        { title, brand, pack, barcode },
        Array.from(bySku.values()).map((row) => ({
          ...row,
          brand: row.brand_name ?? "",
          pack: row.pack_size_label ?? "",
        })),
        6,
      );
      setMatches(ranked);
      setChecked(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not search the master catalogue.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="mt-4 rounded-xl border border-[#e5e0ef] bg-[#faf9fd] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#4f4873]">
          <SearchCheck className="h-4 w-4" /> Identity & category checks
        </div>
        <button type="button" onClick={() => open ? setOpen(false) : void findMatches()} className="inline-flex items-center gap-1 rounded-full border bg-white px-3 py-1.5 text-[11px] font-semibold">
          {open ? "Hide checks" : checked ? "Show checks" : "Find possible matches"}
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>
      {open ? <div className="mt-3 space-y-3">
        <div className="rounded-lg bg-white p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#777281]">Category suggestions · advisory only</p>
          {categoryHints.length ? <p className="mt-1 text-xs text-[#37324d]">{categoryHints.join(" · ")}</p> : <p className="mt-1 text-xs text-[#777281]">No confident category hint. Select the category manually.</p>}
        </div>
        {loading ? <p className="flex items-center gap-2 text-xs text-[#6253a5]"><Loader2 className="h-4 w-4 animate-spin" />Searching active master products…</p> : null}
        {error ? <p className="text-xs text-red-600">{error}</p> : null}
        {!loading && checked && matches.length === 0 ? <p className="text-xs text-[#777281]">No likely matches found in the currently searchable master catalogue.</p> : null}
        {matches.map((match) => <div key={match.sku_id} className="rounded-lg border border-[#e5e0ef] bg-white p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><p className="text-xs font-semibold text-[#292442]">{match.title}</p><p className="mt-0.5 text-[11px] text-[#777281]">{match.brand_name || "Brand not set"} · {match.pack_size_label || "Pack not set"}</p></div>
            <span className="rounded-full bg-[#f0eef7] px-2 py-1 text-[10px] font-semibold text-[#4f4873]">{match.score}/100 match</span>
          </div>
          <p className="mt-2 text-[10px] text-[#777281]">{match.reasons.join(" · ")}</p>
          <p className="mt-1 text-[10px] text-amber-700">Review manually. A suggested match is never merged or approved automatically.</p>
        </div>)}
        <p className="flex items-start gap-2 text-[10px] text-[#777281]"><ShieldAlert className="h-3.5 w-3.5 shrink-0" />Different flavours, pack sizes and formulations may be separate SKUs. Confirm the physical pack and GTIN before approval.</p>
      </div> : null}
    </section>
  );
}
