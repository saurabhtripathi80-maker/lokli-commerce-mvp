import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Store } from "lucide-react";
import { LokliMark } from "@/components/LokliMark";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

export default function RetailerOnboarding() {
  const [, setLocation] = useLocation();
  const { configured, loading, user, authorization, authorizationLoading, authorizationError, refreshAuthorization } = useSupabaseAuth();
  const [organizationName, setOrganizationName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [gstin, setGstin] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [locality, setLocality] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [deliveryRadius, setDeliveryRadius] = useState("5");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [created, setCreated] = useState(false);
  const [additionalStoreName, setAdditionalStoreName] = useState("");
  const [additionalCity, setAdditionalCity] = useState("");
  const [additionalLocality, setAdditionalLocality] = useState("");
  const [additionalAddress, setAdditionalAddress] = useState("");
  const [additionalStoreCreated, setAdditionalStoreCreated] = useState(false);

  useEffect(() => {
    if (!loading && !user) setLocation("/auth?next=/retailer/onboarding");
  }, [loading, user, setLocation]);

  const existingRetailer = useMemo(() => authorization?.organizationMemberships.find(
    membership => membership.status === "active" && membership.organization?.some(org => org.organization_type === "retailer"),
  ), [authorization]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) { setLocation("/auth?next=/retailer/onboarding"); return; }
    setBusy(true);
    setErrorMessage("");
    try {
      const { data, error } = await getSupabaseClient().rpc("create_lokli_retailer_store", {
        p_organization_name: organizationName.trim(),
        p_store_name: storeName.trim(),
        p_legal_name: legalName.trim() || null,
        p_gstin: gstin.trim().toUpperCase() || null,
        p_address_line1: addressLine1.trim() || null,
        p_address_line2: null,
        p_locality: locality.trim() || null,
        p_city: city.trim() || null,
        p_state: state.trim() || null,
        p_postal_code: postalCode.trim() || null,
        p_delivery_radius_km: Number(deliveryRadius),
      });
      if (error) throw error;
      if (!Array.isArray(data) || data.length !== 1 || !data[0]?.organization_id || !data[0]?.store_id) {
        throw new Error("Lokli could not confirm the new store. Refresh your account before trying again.");
      }
      await refreshAuthorization();
      setCreated(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Store setup could not be completed. Please try again.");
    } finally { setBusy(false); }
  }

  async function handleAddStore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !existingRetailer) return;
    setBusy(true);
    setErrorMessage("");
    try {
      const { data, error } = await getSupabaseClient().rpc("create_lokli_store_for_organization", {
        p_organization_id: existingRetailer.organization_id,
        p_store_name: additionalStoreName.trim(),
        p_address_line1: additionalAddress.trim() || null,
        p_locality: additionalLocality.trim() || null,
        p_city: additionalCity.trim() || null,
        p_state: null,
        p_postal_code: null,
        p_delivery_radius_km: 5,
      });
      if (error) throw error;
      if (!Array.isArray(data) || data.length !== 1 || !data[0]?.store_id) throw new Error("Lokli could not confirm the new store.");
      await refreshAuthorization();
      setAdditionalStoreCreated(true);
      setAdditionalStoreName("");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The additional store could not be created.");
    } finally { setBusy(false); }
  }

  const checking = loading || (Boolean(user) && authorizationLoading);
  return (
    <div className="min-h-screen bg-[#f8f7ef] text-[#223c2f]">
      <div className="container py-6 sm:py-9">
        <header className="flex items-center justify-between">
          <LokliMark />
          <Link href="/access" className="inline-flex items-center gap-2 text-sm font-medium text-[#627267]"><ArrowLeft className="h-4 w-4" /> Workspaces</Link>
        </header>
        <main className="mx-auto max-w-3xl py-10">
          <p className="mono-face text-[10px] uppercase tracking-[.2em] text-[#66806a]">Retailer onboarding / step 1</p>
          <h1 className="display-face mt-4 text-4xl leading-tight tracking-[-.05em] sm:text-5xl">Set up your local mart.</h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-[#657067]">Create your retailer organisation and its first store. You will become the owner of both. Your store starts in draft status until Lokli activates it.</p>
          <section className="mt-8 rounded-[28px] border border-[#ded8c8] bg-white/90 p-6 shadow-[0_24px_70px_rgba(32,62,49,.07)] sm:p-8">
            {checking ? (
              <div className="flex min-h-48 items-center justify-center gap-3 text-sm text-[#68756b]"><Loader2 className="h-4 w-4 animate-spin" /> Checking your secure account…</div>
            ) : !configured ? (
              <p className="text-sm text-red-700">Supabase sign-in is not configured in this preview.</p>
            ) : authorizationError ? (
              <div><h2 className="text-xl font-semibold">We could not verify your permissions</h2><p role="alert" className="mt-3 text-sm leading-6 text-red-700">{authorizationError}</p><button onClick={() => void refreshAuthorization().catch(() => undefined)} className="mt-5 rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white">Try again</button></div>
            ) : created ? (
              <div className="py-5">
                <CheckCircle2 className="h-10 w-10 text-[#3e7951]" />
                <h2 className="mt-4 text-2xl font-semibold">Retailer setup submitted</h2>
                <p className="mt-3 text-sm leading-6 text-[#66736a]">Your organisation and first store have been saved in Supabase. You are recorded as the owner. The organisation is pending review and the store is in draft status, so it is not yet visible to customers.</p>
                <p className="mt-5 rounded-2xl bg-[#f4f5ed] p-4 text-sm text-[#66736a]">Your live retailer dashboard is the next integration step. The current dashboard link still opens its sample-data preview.</p>
                <Link href="/retailer" className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white">Open retailer demo <ArrowRight className="h-4 w-4" /></Link>
              </div>
            ) : existingRetailer ? (
              <div className="py-4">
                <Store className="h-9 w-9 text-[#3e7951]" />
                <h2 className="mt-4 text-2xl font-semibold">A retailer organisation already exists</h2>
                <p className="mt-3 text-sm leading-6 text-[#66736a]">Add another location to this retailer organisation. Owners receive store-owner access; organisation admins receive manager-level access to the new store.</p>
                <p className="mt-4 text-sm font-semibold">{existingRetailer.organization?.[0]?.name ?? "Your retailer organisation"}</p>
                <p className="mt-1 text-xs text-[#7a857b]">Organisation status: {existingRetailer.organization?.[0]?.status ?? "unknown"} · Your role: {existingRetailer.role}</p>
                {additionalStoreCreated ? <p className="mt-5 rounded-xl bg-[#eaf2e8] p-4 text-sm text-[#315e45]">New store saved successfully. You can add another location below.</p> : null}
                <form onSubmit={handleAddStore} className="mt-6 space-y-4">
                  <h3 className="text-lg font-semibold">Add another store</h3>
                  <label className="block text-sm font-medium text-[#526258]">Store / mart name *<input required minLength={2} maxLength={160} value={additionalStoreName} onChange={e => setAdditionalStoreName(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="e.g. Kumar Daily Mart - Taramandal" /></label>
                  <label className="block text-sm font-medium text-[#526258]">Address<input value={additionalAddress} onChange={e => setAdditionalAddress(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="Building, road, landmark" /></label>
                  <label className="block text-sm font-medium text-[#526258]">Locality<input value={additionalLocality} onChange={e => setAdditionalLocality(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" /></label>
                  <label className="block text-sm font-medium text-[#526258]">City<input value={additionalCity} onChange={e => setAdditionalCity(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" /></label>
                  {errorMessage && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{errorMessage}</p>}
                  <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#203e31] px-5 py-3.5 text-sm font-semibold text-white disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Add store to this organisation {!busy && <ArrowRight className="h-4 w-4" />}</button>
                </form>
              </div>
            ) : (
              <>
                <div className="mb-6 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#e2ece0] text-[#315e45]"><Store className="h-5 w-5" /></span><div><h2 className="text-xl font-semibold">Business and first store</h2><p className="text-xs text-[#788378]">Fields marked * are required</p></div></div>
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-[#526258]">Business / organisation name *<input required minLength={2} maxLength={160} value={organizationName} onChange={e => setOrganizationName(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="e.g. Kumar Retail Group" /></label>
                    <label className="block text-sm font-medium text-[#526258]">First store / mart name *<input required minLength={2} maxLength={160} value={storeName} onChange={e => setStoreName(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="e.g. Kumar Daily Mart" /></label>
                    <label className="block text-sm font-medium text-[#526258]">Legal business name<input maxLength={160} value={legalName} onChange={e => setLegalName(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="Optional" /></label>
                    <label className="block text-sm font-medium text-[#526258]">GSTIN<input maxLength={15} value={gstin} onChange={e => setGstin(e.target.value.toUpperCase())} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 uppercase outline-none focus:border-[#67866e]" placeholder="15-character GSTIN (optional)" /></label>
                    <label className="block text-sm font-medium text-[#526258] sm:col-span-2">Store address<input value={addressLine1} onChange={e => setAddressLine1(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="Building, road, landmark" /></label>
                    <label className="block text-sm font-medium text-[#526258]">Locality<input value={locality} onChange={e => setLocality(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="e.g. Rustampur" /></label>
                    <label className="block text-sm font-medium text-[#526258]">City<input value={city} onChange={e => setCity(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="e.g. Gorakhpur" /></label>
                    <label className="block text-sm font-medium text-[#526258]">State<input value={state} onChange={e => setState(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="e.g. Uttar Pradesh" /></label>
                    <label className="block text-sm font-medium text-[#526258]">PIN code<input inputMode="numeric" maxLength={6} value={postalCode} onChange={e => setPostalCode(e.target.value.replace(/\\D/g, "").slice(0, 6))} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="6-digit PIN" /></label>
                    <label className="block text-sm font-medium text-[#526258]">Delivery radius (km)<input type="number" min="0" max="100" step="0.5" value={deliveryRadius} onChange={e => setDeliveryRadius(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" /></label>
                  </div>
                  {errorMessage && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{errorMessage}</p>}
                  <button type="submit" disabled={busy || !deliveryRadius || Number(deliveryRadius) < 0} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#203e31] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#2c513f] disabled:cursor-not-allowed disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Create organisation and first store {!busy && <ArrowRight className="h-4 w-4" />}</button>
                </form>
              </>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
