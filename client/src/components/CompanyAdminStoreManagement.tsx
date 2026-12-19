import React, { useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import CompanyAdminStoreOnboarding from "@/components/CompanyAdminStoreOnboarding";

type StoreRow = {
  id: string;
  name: string;
  store_code: string | null;
  organization_id: string;
  organization_name: string | null;
  legal_name: string | null;
  gstin: string | null;
  organization_status: string | null;
  address_line1: string | null;
  address_line2: string | null;
  locality: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  latitude: number | null;
  longitude: number | null;
  delivery_radius_km: number | null;
  status: string;
  created_at: string;
  updated_at: string;
  owner_name: string | null;
  owner_phone: string | null;
  owner_email: string | null;
  active_team_members: number;
  pending_team_members: number;
  orders_30d: number;
  gmv_30d_paise: number;
  all_orders: number;
  total_products: number;
  active_products: number;
};
type StoreDirectory = {
  summary: {
    total_stores: number;
    active_stores: number;
    draft_stores: number;
    suspended_stores: number;
    retailer_organizations: number;
    orders_30d: number;
    gmv_30d_paise: number;
  };
  total_filtered: number;
  limit: number;
  offset: number;
  stores: StoreRow[];
};

const field = "rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-xs outline-none focus:border-[#65866c]";
const card = "rounded-2xl border border-[#e5ece4] bg-white p-4";

function money(paise: number) {
  return "₹" + (Number(paise || 0) / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

export default function CompanyAdminStoreManagement() {
  const [data, setData] = useState<StoreDirectory | null>(null);
  const [view, setView] = useState<"directory" | "onboarding">("directory");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [city, setCity] = useState("");
  const [page, setPage] = useState(0);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pageSize = 50;

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const { data: result, error: rpcError } = await getSupabaseClient().rpc(
        "get_lokli_company_admin_store_directory",
        {
          p_query: query.trim() || null,
          p_status: status || null,
          p_city: city || null,
          p_limit: pageSize,
          p_offset: page * pageSize,
        },
      );
      if (rpcError) throw rpcError;
      setData(result as StoreDirectory);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load store directory.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (view === "directory") void refresh();
  }, [query, status, city, page, view]);

  const stores = data?.stores ?? [];
  const cityOptions = useMemo(
    () => Array.from(new Set(stores.map(store => store.city).filter((value): value is string => Boolean(value)))).sort(),
    [stores],
  );
  const pageCount = Math.max(1, Math.ceil((data?.total_filtered ?? 0) / pageSize));

  async function changeStatus(store: StoreRow, nextStatus: "active" | "suspended" | "draft") {
    const note = (reason[store.id] ?? "").trim();
    if (note.length < 5) {
      setError("Please enter a reason with at least 5 characters before changing store status.");
      return;
    }
    setBusy(store.id);
    setError("");
    setNotice("");
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("admin_set_lokli_store_status", {
        p_store_id: store.id,
        p_status: nextStatus,
        p_reason: note,
      });
      if (rpcError) throw rpcError;
      setNotice(store.name + " status changed to " + nextStatus + ". The action was recorded in the Admin audit log.");
      setReason(current => ({ ...current, [store.id]: "" }));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update this store status.");
    } finally {
      setBusy("");
    }
  }

  if (view === "onboarding") return (
    <section className="mt-7 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e3eae2] bg-white p-4">
        <div><h2 className="text-base font-semibold">Store Management</h2><p className="mt-1 text-xs text-[#87948a]">Manage retailer locations and onboarding in one workspace.</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setView("directory")} className={field}>Store directory</button>
          <button type="button" onClick={() => setView("onboarding")} className={field + " border-[#315e45] bg-[#f2f8f1] font-semibold text-[#315e45]"}>Onboarding & verification</button>
        </div>
      </div>
      <CompanyAdminStoreOnboarding />
    </section>
  );

  return (
    <section className="mt-7 space-y-5">
      <div className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7e9181]">Admin operations</p>
            <h2 className="mt-1 text-lg font-semibold">Store Management</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-[#87948a]">
              Central directory for retailer organisations and their operating stores. Search ownership, location, GSTIN and store details; review live orders, product coverage and team access.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setView("directory")} className={field + " border-[#315e45] bg-[#f2f8f1] font-semibold text-[#315e45]"}>Store directory</button>
            <button type="button" onClick={() => setView("onboarding")} className={field}>Onboarding & verification</button>
            <button type="button" onClick={() => void refresh()} disabled={loading} className={field}>
              {loading ? "Refreshing…" : "Refresh directory"}
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Total stores", data?.summary.total_stores ?? "—", "All registered locations"],
            ["Active stores", data?.summary.active_stores ?? "—", "Currently active on Lokli"],
            ["Draft / suspended", (data?.summary.draft_stores ?? 0) + " / " + (data?.summary.suspended_stores ?? 0), "Not currently operating"],
            ["Retailer organisations", data?.summary.retailer_organizations ?? "—", "Distinct retailer businesses"],
          ].map(([label, value, hint]) => (
            <article key={String(label)} className="rounded-xl border border-[#e5ece4] bg-[#fbfdfb] p-4">
              <p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#839187]">{label}</p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1d4932]">{value}</p>
              <p className="mt-1 text-[10px] text-[#94a095]">{hint}</p>
            </article>
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <article className="rounded-xl border border-[#e5ece4] p-4">
            <p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#839187]">Orders · last 30 days</p>
            <p className="mt-2 text-xl font-semibold text-[#1d4932]">{(data?.summary.orders_30d ?? 0).toLocaleString("en-IN")}</p>
          </article>
          <article className="rounded-xl border border-[#e5ece4] p-4">
            <p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#839187]">GMV · last 30 days</p>
            <p className="mt-2 text-xl font-semibold text-[#1d4932]">{money(data?.summary.gmv_30d_paise ?? 0)}</p>
          </article>
        </div>
      </div>

      <div className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-2 lg:flex-row">
          <input value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} placeholder="Search store, retailer, owner, email, phone, GSTIN, locality or PIN…" className={field + " w-full lg:flex-1"} />
          <select aria-label="Filter stores by status" value={status} onChange={event => { setStatus(event.target.value); setPage(0); }} className={field}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="suspended">Suspended</option>
          </select>
          <select aria-label="Filter stores by city" value={city} onChange={event => { setCity(event.target.value); setPage(0); }} className={field}>
            <option value="">All cities on this page</option>
            {cityOptions.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
          {(query || status || city) ? <button type="button" onClick={() => { setQuery(""); setStatus(""); setCity(""); setPage(0); }} className={field}>Clear filters</button> : null}
        </div>

        {error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p> : null}
        {notice ? <p role="status" className="mt-4 rounded-xl bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p> : null}

        {loading ? <p className="py-10 text-center text-xs text-[#87948a]">Loading store records…</p> : (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#53665a]">Retailer store directory</p>
              <p className="text-[10px] text-[#87948a]">{(data?.total_filtered ?? 0).toLocaleString("en-IN")} matching stores</p>
            </div>
            {stores.map(store => (
              <article key={store.id} className={card}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold">{store.name}</h3>
                      <span className={"rounded-full px-2.5 py-1 text-[9px] font-semibold capitalize " + (store.status === "active" ? "bg-[#e8f3e8] text-[#356844]" : store.status === "suspended" ? "bg-red-50 text-red-700" : "bg-[#f1f5f0] text-[#647267]")}>{store.status}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#526458]">{store.organization_name ?? "Retailer organisation not linked"}{store.store_code ? " · " + store.store_code : ""}</p>
                    <p className="mt-1 text-[10px] text-[#87948a]">{[store.locality, store.city, store.state, store.postal_code].filter(Boolean).join(", ") || "Store location not configured"}</p>
                    <p className="mt-1 text-[10px] text-[#87948a]">Owner: {store.owner_name ?? "Not assigned"}{store.owner_email ? " · " + store.owner_email : ""}{store.owner_phone ? " · " + store.owner_phone : ""}</p>
                  </div>
                  <button type="button" onClick={() => setExpanded(current => current === store.id ? null : store.id)} className={field}>
                    {expanded === store.id ? "Hide details" : "View details"}
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    ["Orders · 30d", store.orders_30d],
                    ["All orders", store.all_orders],
                    ["Active products", store.active_products + " / " + store.total_products],
                    ["Team members", store.active_team_members + " active · " + store.pending_team_members + " invited"],
                  ].map(([label, value]) => <div key={String(label)} className="rounded-lg bg-[#f8faf7] p-3"><p className="text-[9px] text-[#87948a]">{label}</p><p className="mt-1 text-xs font-semibold text-[#36513f]">{value}</p></div>)}
                </div>

                {expanded === store.id ? (
                  <div className="mt-4 grid gap-3 border-t border-[#edf1ec] pt-4 text-xs sm:grid-cols-2">
                    <div><p className="text-[10px] font-semibold uppercase tracking-wide text-[#87948a]">Business & compliance</p><p className="mt-2">Legal name: <b>{store.legal_name ?? "Not provided"}</b></p><p className="mt-1">GSTIN: <b>{store.gstin ?? "Not provided"}</b></p><p className="mt-1">Organisation status: <b>{store.organization_status ?? "Unknown"}</b></p><p className="mt-1">Store ID: <span className="font-mono text-[10px]">{store.id}</span></p></div>
                    <div><p className="text-[10px] font-semibold uppercase tracking-wide text-[#87948a]">Location & delivery</p><p className="mt-2">{[store.address_line1, store.address_line2, store.locality, store.city, store.state, store.postal_code].filter(Boolean).join(", ") || "Address not provided"}</p><p className="mt-1">Delivery radius: <b>{store.delivery_radius_km == null ? "Not set" : store.delivery_radius_km + " km"}</b></p><p className="mt-1">Coordinates: <b>{store.latitude == null || store.longitude == null ? "Not set" : store.latitude + ", " + store.longitude}</b></p><p className="mt-1">Created: <b>{new Date(store.created_at).toLocaleDateString("en-IN")}</b></p></div>
                  </div>
                ) : null}

                <div className="mt-4 flex flex-col gap-2 border-t border-[#edf1ec] pt-3 sm:flex-row">
                  <input aria-label={"Reason for status change for " + store.name} value={reason[store.id] ?? ""} onChange={event => setReason(current => ({ ...current, [store.id]: event.target.value }))} placeholder="Reason required (minimum 5 characters)" className={field + " flex-1"} />
                  <div className="flex flex-wrap gap-2">
                    {(["active", "suspended", "draft"] as const).filter(next => next !== store.status).map(next => (
                      <button key={next} type="button" disabled={busy === store.id} onClick={() => void changeStatus(store, next)} className={field + " capitalize disabled:opacity-50"}>
                        {busy === store.id ? "Saving…" : next === "active" ? "Activate" : next === "suspended" ? "Suspend" : "Return to draft"}
                      </button>
                    ))}
                  </div>
                </div>
              </article>
            ))}
            {stores.length === 0 ? <p className="py-8 text-center text-xs text-[#87948a]">No stores match the selected filters.</p> : null}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf1ec] pt-4">
              <p className="text-[10px] text-[#87948a]">Page {page + 1} of {pageCount} · 50 stores per page</p>
              <div className="flex gap-2">
                <button type="button" disabled={page === 0} onClick={() => setPage(value => Math.max(0, value - 1))} className={field + " disabled:opacity-40"}>Previous</button>
                <button type="button" disabled={(page + 1) * pageSize >= (data?.total_filtered ?? 0)} onClick={() => setPage(value => value + 1)} className={field + " disabled:opacity-40"}>Next</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
