import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Award, Users, PlusCircle } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { toast } from "sonner";

type Offer = { sku_id: string; selling_price_paise: number; product_skus?: { sku_code?: string; pack_size_label?: string; products?: { title?: string; brand_name?: string } | { title?: string; brand_name?: string }[] } | { sku_code?: string; pack_size_label?: string; products?: { title?: string; brand_name?: string } | { title?: string; brand_name?: string }[] }[] };
type Campaign = { id: string; product_name: string; group_price_paise: number; regular_price_paise: number; minimum_participants: number; maximum_participants: number; participant_count: number; ends_at: string; status: string };
type Program = { id: string; name: string; points_per_100_rupees: number; minimum_order_paise: number; is_active: boolean };

export function SupabaseRetailerGrowth({ storeId, storeName, canManage }: { storeId: string; storeName: string; canManage: boolean }) {
  const { user } = useOptionalSupabaseAuth();
  const [program, setProgram] = useState<Program | null>(null);
  const [programName, setProgramName] = useState("Lokli Rewards");
  const [pointsRate, setPointsRate] = useState("1");
  const [minimumOrder, setMinimumOrder] = useState("0");
  const [offers, setOffers] = useState<Offer[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [skuId, setSkuId] = useState("");
  const [groupPrice, setGroupPrice] = useState("");
  const [minimumParticipants, setMinimumParticipants] = useState("5");
  const [maximumParticipants, setMaximumParticipants] = useState("50");
  const [endsAt, setEndsAt] = useState(() => new Date(Date.now() + 3 * 86400000).toISOString().slice(0,16));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const supabase = getSupabaseClient();
    const [programResult, offersResult, campaignsResult] = await Promise.all([
      supabase.from("store_loyalty_programs").select("id,name,points_per_100_rupees,minimum_order_paise,is_active").eq("store_id", storeId).maybeSingle(),
      supabase.from("store_product_offers").select("sku_id,selling_price_paise,product_skus(sku_code,pack_size_label,products(title,brand_name))").eq("store_id", storeId).eq("available_for_sale", true).eq("status", "published").limit(200),
      supabase.from("group_buy_campaigns").select("id,product_name,group_price_paise,regular_price_paise,minimum_participants,maximum_participants,participant_count,ends_at,status").eq("store_id", storeId).order("created_at", { ascending: false }).limit(30),
    ]);
    const failure = programResult.error || offersResult.error || campaignsResult.error;
    if (failure) setError(failure.message);
    if (programResult.data) {
      const p = programResult.data as Program;
      setProgram(p); setProgramName(p.name); setPointsRate(String(p.points_per_100_rupees)); setMinimumOrder(String(Number(p.minimum_order_paise) / 100));
    } else { setProgram(null); }
    const availableOffers = (offersResult.data ?? []) as Offer[];
    setOffers(availableOffers);
    if (!skuId && availableOffers[0]) setSkuId(availableOffers[0].sku_id);
    setCampaigns((campaignsResult.data ?? []) as Campaign[]);
    setLoading(false);
  }, [storeId, skuId]);

  useEffect(() => { void load(); }, [load]);
  const selectedOffer = offers.find(offer => offer.sku_id === skuId);
  const getSku = (offer: Offer) => Array.isArray(offer.product_skus) ? offer.product_skus[0] : offer.product_skus;
  const getProduct = (offer: Offer) => { const sku = getSku(offer); return Array.isArray(sku?.products) ? sku?.products[0] : sku?.products; };
  const selectedSku = selectedOffer ? getSku(selectedOffer) : undefined;
  const selectedProduct = selectedOffer ? getProduct(selectedOffer) : undefined;
  const rupees = (paise: number) => "₹" + (Number(paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });

  const saveProgram = async () => {
    if (!canManage || !user) return;
    const rate = Number(pointsRate), minimumPaise = Math.round(Number(minimumOrder) * 100);
    if (!Number.isInteger(rate) || rate < 1 || rate > 100 || !Number.isFinite(minimumPaise) || minimumPaise < 0) { setError("Enter a valid earn rate (1–100 points per ₹100) and minimum order."); return; }
    setSaving(true); setError("");
    const supabase = getSupabaseClient();
    const payload = { name: programName.trim() || "Lokli Rewards", points_per_100_rupees: rate, minimum_order_paise: minimumPaise, is_active: true };
    const result = program
      ? await supabase.from("store_loyalty_programs").update(payload).eq("id", program.id).select("id,name,points_per_100_rupees,minimum_order_paise,is_active").single()
      : await supabase.from("store_loyalty_programs").insert({ ...payload, store_id: storeId, created_by: user.id }).select("id,name,points_per_100_rupees,minimum_order_paise,is_active").single();
    if (result.error) setError(result.error.message);
    else { setProgram(result.data as Program); toast.success("Store loyalty programme saved."); }
    setSaving(false);
  };

  const createCampaign = async () => {
    if (!canManage || !user || !selectedOffer || !selectedProduct) return;
    const regular = Number(selectedOffer.selling_price_paise), group = Math.round(Number(groupPrice) * 100);
    const min = Number(minimumParticipants), max = Number(maximumParticipants), end = new Date(endsAt);
    if (!Number.isInteger(group) || group <= 0 || group >= regular) { setError("Group price must be lower than the current store selling price."); return; }
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 2 || max < min || max > 10000 || Number.isNaN(end.getTime()) || end <= new Date()) { setError("Check participant limits and campaign end time."); return; }
    setSaving(true); setError("");
    const name = selectedProduct.title ?? "Store product";
    const result = await getSupabaseClient().from("group_buy_campaigns").insert({
      store_id: storeId, sku_id: skuId, product_name: name,
      pack_label: selectedSku?.pack_size_label ?? null,
      regular_price_paise: regular, group_price_paise: group,
      minimum_participants: min, maximum_participants: max,
      starts_at: new Date().toISOString(), ends_at: end.toISOString(),
      status: "active", created_by: user.id,
    });
    if (result.error) setError(result.error.message);
    else { setGroupPrice(""); toast.success("Group deal published."); await load(); }
    setSaving(false);
  };

  return <div className="space-y-6">
    <div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#6d836f]">Store growth · {storeName}</p><h1 className="mt-1 text-2xl font-semibold text-[#20382c]">Loyalty & Group Buying</h1><p className="mt-2 text-sm text-[#68756b]">Set store rewards and invite nearby customers to unlock group prices.</p></div>
    {error ? <p role="alert" className="rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p> : null}
    <section className="rounded-2xl border border-[#dbe0d7] bg-white p-5"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#eaf4e8] text-[#315e45]"><Award className="h-5 w-5" /></span><div><h2 className="font-semibold">Store loyalty programme</h2><p className="text-xs text-[#68756b]">Points are awarded automatically after eligible orders are delivered.</p></div></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3"><label className="text-xs font-semibold text-[#52665a]">Programme name<input value={programName} onChange={e=>setProgramName(e.target.value)} maxLength={80} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-[#52665a]">Points per ₹100<input type="number" min="1" max="100" value={pointsRate} onChange={e=>setPointsRate(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-[#52665a]">Minimum order (₹)<input type="number" min="0" step="1" value={minimumOrder} onChange={e=>setMinimumOrder(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal" /></label></div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-[11px] text-[#778077]">{program ? "Current programme active" : "No loyalty programme configured yet"}. Points are store-specific and non-transferable.</p><button disabled={!canManage || saving || loading} onClick={()=>void saveProgram()} className="rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{saving ? "Saving…" : "Save loyalty settings"}</button></div>
    </section>
    <section className="rounded-2xl border border-[#dbe0d7] bg-white p-5"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#f7efdc] text-[#8a6834]"><Users className="h-5 w-5" /></span><div><h2 className="font-semibold">Create a group deal</h2><p className="text-xs text-[#68756b]">Choose one of your active store offers and set the group price.</p></div></div>
      {offers.length === 0 ? <p className="mt-4 rounded-xl bg-[#f7f8f4] p-4 text-xs text-[#68756b]">No active store offers are available. Add a product and activate its store offer before creating a group deal.</p> : <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-[#52665a] sm:col-span-2">Product / SKU<select value={skuId} onChange={e=>setSkuId(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] bg-white px-3 py-2.5 text-sm font-normal">{offers.map(offer=>{const sku=getSku(offer), product=getProduct(offer);return <option key={offer.sku_id} value={offer.sku_id}>{product?.title ?? "Product"} · {sku?.pack_size_label ?? sku?.sku_code ?? "SKU"} · {rupees(Number(offer.selling_price_paise))}</option>;})}</select></label><label className="text-xs font-semibold text-[#52665a]">Group price (₹)<input type="number" min="0.01" step="0.01" value={groupPrice} onChange={e=>setGroupPrice(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal" /><span className="mt-1 block font-normal text-[#778077]">Regular price: {selectedOffer ? rupees(Number(selectedOffer.selling_price_paise)) : "—"}</span></label><label className="text-xs font-semibold text-[#52665a]">Minimum participants<input type="number" min="2" max="1000" value={minimumParticipants} onChange={e=>setMinimumParticipants(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-[#52665a]">Maximum participants<input type="number" min="2" max="10000" value={maximumParticipants} onChange={e=>setMaximumParticipants(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-[#52665a]">Campaign ends<input type="datetime-local" value={endsAt} onChange={e=>setEndsAt(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal" /></label></div>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="max-w-xl text-[11px] leading-5 text-[#778077]">Group join is an expression of interest only. No payment or stock reservation is made yet; checkout and fulfilment are a later milestone.</p><button disabled={!canManage || saving || !offers.length} onClick={()=>void createCampaign()} className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50"><PlusCircle className="h-4 w-4" />Publish group deal</button></div>
    </section>
    <section className="rounded-2xl border border-[#dbe0d7] bg-white p-5"><h2 className="font-semibold">Your group deals</h2>{loading ? <p className="mt-3 text-xs text-[#68756b]">Loading campaigns…</p> : campaigns.length ? <div className="mt-4 space-y-3">{campaigns.map(campaign=><div key={campaign.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f7f8f4] p-3"><div><p className="text-sm font-semibold">{campaign.product_name}</p><p className="mt-1 text-[11px] text-[#68756b]">{rupees(campaign.group_price_paise)} group price · {campaign.participant_count}/{campaign.minimum_participants} participants · ends {new Date(campaign.ends_at).toLocaleString("en-IN")}</p></div><span className="rounded-full bg-white px-3 py-1 text-[10px] font-bold capitalize text-[#315e45]">{campaign.status.replace("_"," ")}</span></div>)}</div> : <p className="mt-3 text-xs text-[#68756b]">No group deals created for this store yet.</p>}</section>
    {!canManage ? <p className="text-xs text-[#8a6834]">Your store role can view growth settings, but only an owner, admin or manager can change them.</p> : null}
  </div>;
}
