import React, { useCallback, useEffect, useState } from "react";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";
import { Users, Clock3, Store, ShoppingBasket } from "lucide-react";
import { Link } from "wouter";

type Campaign = { id: string; store_id: string; sku_id: string; product_name: string; pack_label: string | null; regular_price_paise: number; group_price_paise: number; minimum_participants: number; maximum_participants: number; participant_count: number; ends_at: string; status: string; stores?: { name?: string } | { name?: string }[] };
type Membership = { campaign_id: string };

export default function CustomerGroupBuying() {
  const { user } = useOptionalSupabaseAuth();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [joined, setJoined] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    const supabase = getSupabaseClient();
    const [campaignResult, membershipResult] = await Promise.all([
      supabase.from("group_buy_campaigns").select("id,store_id,sku_id,product_name,pack_label,regular_price_paise,group_price_paise,minimum_participants,maximum_participants,participant_count,ends_at,status,stores(name)").in("status", ["active","threshold_met"]).order("ends_at", { ascending: true }).limit(50),
      user ? supabase.from("group_buy_members").select("campaign_id").eq("customer_id", user.id) : Promise.resolve({ data: [], error: null }),
    ]);
    if (campaignResult.error) setError(campaignResult.error.message);
    else setCampaigns((campaignResult.data ?? []) as Campaign[]);
    if (membershipResult.error) setError(membershipResult.error.message);
    else setJoined(new Set(((membershipResult.data ?? []) as Membership[]).map(row => row.campaign_id)));
    setLoading(false);
  }, [user]);
  useEffect(() => { void load(); }, [load]);
  const money = (paise: number) => "₹" + (Number(paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const storeName = (campaign: Campaign) => Array.isArray(campaign.stores) ? campaign.stores[0]?.name ?? "Local store" : campaign.stores?.name ?? "Local store";
  const join = async (campaign: Campaign) => {
    if (!user) { setError("Sign in to join a group deal."); return; }
    setBusy(campaign.id); setError("");
    const { error: joinError } = await getSupabaseClient().rpc("join_lokli_group_buy", { p_campaign_id: campaign.id, p_quantity: 1 });
    if (joinError) setError(joinError.message);
    else await load();
    setBusy(null);
  };
  const activeDeals = campaigns.filter(campaign => campaign.status === "active" && new Date(campaign.ends_at).getTime() > Date.now());
  const completedDeals = campaigns.filter(campaign => campaign.status === "threshold_met");
  return <div className="min-h-screen bg-[#fbfaf5] text-[#243b30]"><PlatformTopbar role="customer" /><main className="mx-auto max-w-[1040px] px-4 py-7 sm:px-7">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">LOKLI community deals</p><h1 className="display-face mt-2 text-4xl tracking-[-.05em]">Buy together. Save locally.</h1><p className="mt-2 max-w-xl text-sm leading-6 text-[#69766b]">Join a local group deal and help your neighbourhood unlock the advertised price.</p></div><Link href="/customer" className="rounded-full border border-[#b8ccb9] px-4 py-2 text-xs font-semibold text-[#315e45]">Back to shopping</Link></div>
    <div className="mt-5 rounded-2xl border border-[#e8d8b7] bg-[#fff8e9] p-4 text-xs leading-5 text-[#795d2c]">Joining records your interest only. No payment is taken here. Final price, stock confirmation, order placement and payment happen through a separate checkout flow once Lokli enables it.</div>
    {error ? <p role="alert" className="mt-4 rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p> : null}
    <section className="mt-7"><div className="flex items-center justify-between"><div><p className="mono-face text-[10px] uppercase tracking-[.14em] text-[#6d816f]">Open groups</p><h2 className="mt-1 text-xl font-semibold">Deals looking for neighbours</h2></div><span className="text-xs text-[#68756b]">{activeDeals.length} active</span></div>
      {loading ? <p className="mt-4 rounded-2xl bg-white p-6 text-sm text-[#68756b]">Loading local group deals…</p> : activeDeals.length === 0 ? <div className="mt-4 rounded-2xl border border-dashed border-[#c8d7c4] bg-white p-6 text-sm text-[#68756b]">No active group deals from your available stores yet. Check again later.</div> : <div className="mt-4 grid gap-4 sm:grid-cols-2">{activeDeals.map(campaign => { const savings = Number(campaign.regular_price_paise) - Number(campaign.group_price_paise); const progress = Math.min(100, Number(campaign.participant_count) / Number(campaign.minimum_participants) * 100); const isJoined = joined.has(campaign.id); return <article key={campaign.id} className="rounded-[24px] border border-[#dce5d8] bg-[#fffdf7] p-5 shadow-[0_10px_22px_rgba(38,74,55,.05)]"><div className="flex items-start justify-between gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e6efe3] text-[#315e45]"><ShoppingBasket className="h-5 w-5" /></span><span className="rounded-full bg-[#e6f2e3] px-3 py-1 text-[10px] font-bold text-[#315e45]">Save {Math.round(savings / Number(campaign.regular_price_paise) * 100)}%</span></div><h3 className="mt-4 text-lg font-semibold">{campaign.product_name}</h3><p className="mt-1 text-xs text-[#68756b]">{campaign.pack_label || "Local store offer"} · {storeName(campaign)}</p><div className="mt-4 flex items-end gap-2"><strong className="text-2xl text-[#244b36]">{money(Number(campaign.group_price_paise))}</strong><span className="pb-1 text-xs text-[#8b9189] line-through">{money(Number(campaign.regular_price_paise))}</span></div><div className="mt-5 flex items-center justify-between text-xs"><span className="inline-flex items-center gap-1.5 text-[#68756b]"><Users className="h-3.5 w-3.5" />{campaign.participant_count}/{campaign.minimum_participants} joined</span><span className="inline-flex items-center gap-1.5 text-[#68756b]"><Clock3 className="h-3.5 w-3.5" />Ends {new Date(campaign.ends_at).toLocaleDateString("en-IN")}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e8eee4]"><div className="h-full rounded-full bg-[#568c61]" style={{ width: progress + "%" }} /></div><button type="button" disabled={!user || isJoined || busy === campaign.id} onClick={() => void join(campaign)} className="mt-4 w-full rounded-full px-4 py-3 text-xs font-bold ink-button disabled:opacity-50">{!user ? "Sign in to join" : isJoined ? "You joined this group" : busy === campaign.id ? "Joining…" : "Join group deal"}</button></article>; })}</div>}
    </section>
    {completedDeals.length ? <section className="mt-8"><h2 className="text-lg font-semibold">Minimum reached</h2><div className="mt-3 grid gap-3 sm:grid-cols-2">{completedDeals.map(campaign => <article key={campaign.id} className="rounded-2xl border border-[#dce5d8] bg-[#f2f7ef] p-4"><p className="text-sm font-semibold">{campaign.product_name}</p><p className="mt-1 text-xs text-[#68756b]">{storeName(campaign)} · {campaign.participant_count} participants · group price {money(Number(campaign.group_price_paise))}</p><p className="mt-2 text-[10px] font-semibold text-[#315e45]">Group threshold reached · fulfilment workflow not yet enabled</p></article>)}</div></section> : null}
    <p className="mt-8 flex items-center gap-2 text-xs text-[#7a8179]"><Store className="h-4 w-4" />Deals are store-specific and visible only while the campaign is active.</p>
  </main></div>;
}
