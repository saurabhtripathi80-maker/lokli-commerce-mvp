import React, { useEffect, useState } from "react";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { CustomerMobileNav } from "@/components/CustomerMobileNav";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";
import { Coins, History, ShieldCheck, WalletCards } from "lucide-react";
import { Link } from "wouter";

type Wallet = { user_id: string; balance_paise: number; lifetime_credits_paise: number };
type WalletTxn = { id: string; transaction_type: string; amount_paise: number; description: string; created_at: string };
type LoyaltyAccount = { id: string; store_id: string; points_balance: number; lifetime_points_earned: number; stores?: { name?: string } | { name?: string }[] };
type LoyaltyTxn = { id: string; store_id: string; points_delta: number; description: string; created_at: string };

export default function CustomerLoyalty() {
  const { user } = useOptionalSupabaseAuth();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [walletHistory, setWalletHistory] = useState<WalletTxn[]>([]);
  const [accounts, setAccounts] = useState<LoyaltyAccount[]>([]);
  const [history, setHistory] = useState<LoyaltyTxn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!user) { setWallet(null); setWalletHistory([]); setAccounts([]); setHistory([]); return; }
      setLoading(true); setError("");
      const supabase = getSupabaseClient();
      const [walletResult, walletHistoryResult, accountsResult, historyResult] = await Promise.all([
        supabase.from("wallet_accounts").select("user_id,balance_paise,lifetime_credits_paise").eq("user_id", user.id).maybeSingle(),
        supabase.from("wallet_transactions").select("id,transaction_type,amount_paise,description,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
        supabase.from("store_loyalty_accounts").select("id,store_id,points_balance,lifetime_points_earned,stores(name)").eq("customer_id", user.id).order("updated_at", { ascending: false }),
        supabase.from("store_loyalty_transactions").select("id,store_id,points_delta,description,created_at").eq("customer_id", user.id).order("created_at", { ascending: false }).limit(30),
      ]);
      const failure = walletResult.error || walletHistoryResult.error || accountsResult.error || historyResult.error;
      if (!active) return;
      if (failure) setError(failure.message);
      else {
        setWallet(walletResult.data as Wallet | null);
        setWalletHistory((walletHistoryResult.data ?? []) as WalletTxn[]);
        setAccounts((accountsResult.data ?? []) as LoyaltyAccount[]);
        setHistory((historyResult.data ?? []) as LoyaltyTxn[]);
      }
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [user]);

  const totalPoints = accounts.reduce((sum, account) => sum + Number(account.points_balance), 0);
  const money = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const storeName = (account: LoyaltyAccount) => Array.isArray(account.stores) ? account.stores[0]?.name ?? "Local store" : account.stores?.name ?? "Local store";

  return <div className="min-h-screen bg-[#f5f7fb] text-[#18233d]"><PlatformTopbar role="customer" /><main className="mx-auto max-w-[1040px] px-4 py-7 pb-24 sm:px-7 sm:pb-7">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">LOKLI wallet & loyalty</p><h1 className="display-face mt-2 text-4xl tracking-[-.05em]">Local shopping, lasting rewards.</h1><p className="mt-2 max-w-xl text-sm leading-6 text-[#69766b]">Your promotional credits and store-wise loyalty points, backed by your signed-in account.</p></div><Link href="/customer" className="rounded-full border border-[#b8ccb9] px-4 py-2 text-xs font-semibold text-[#6253c1]">Back to shopping</Link></div>
    {!user ? <div className="mt-6 rounded-2xl border border-[#e3e8f1] bg-white p-5 text-sm text-[#77839a]">Sign in to view your real wallet and loyalty balances. <Link href="/auth" className="ml-1 font-semibold text-[#6253c1] underline">Sign in</Link></div> : null}
    {error ? <p role="alert" className="mt-4 rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p> : null}
    {user ? <><section className="mt-7 grid gap-4 sm:grid-cols-2"><article className="rounded-[26px] bg-[#202c46] p-6 text-[#f7faef]"><div className="flex items-center justify-between"><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#b6d4b7]">Promotional wallet credits</p><WalletCards className="h-6 w-6 text-[#d3e4bd]" /></div><p className="mt-4 text-4xl font-semibold tracking-[-.05em]">{loading ? "…" : money(Number(wallet?.balance_paise ?? 0))}</p><p className="mt-2 text-xs text-[#cfe0cf]">Non-transferable · no cash withdrawal or top-up</p><p className="mt-5 text-xs text-[#cfe0cf]">Lifetime credits received: {money(Number(wallet?.lifetime_credits_paise ?? 0))}</p></article><article className="rounded-[26px] border border-[#e3e8f1] bg-[#f2f7ef] p-6"><div className="flex items-center justify-between"><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">Store loyalty points</p><Coins className="h-6 w-6 text-[#568c61]" /></div><p className="mt-4 text-4xl font-semibold tracking-[-.05em] text-[#244b36]">{loading ? "…" : totalPoints.toLocaleString("en-IN")}</p><p className="mt-2 text-xs text-[#77839a]">Points are separate for each participating store.</p><p className="mt-5 text-xs text-[#77839a]">{accounts.length} store {accounts.length === 1 ? "programme" : "programmes"} linked to your account</p></article></section>
    <section className="mt-6 grid gap-5 lg:grid-cols-2"><article className="rounded-[24px] border border-[#e3e8f1] bg-[#fffdf7] p-5"><div className="flex items-center gap-3"><Coins className="h-5 w-5 text-[#356248]" /><h2 className="font-semibold">Store-wise loyalty</h2></div>{accounts.length ? <div className="mt-4 space-y-3">{accounts.map(account => <div key={account.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#f2f6ed] p-3"><div><p className="text-sm font-semibold">{storeName(account)}</p><p className="mt-1 text-[11px] text-[#77839a]">Lifetime earned {Number(account.lifetime_points_earned).toLocaleString("en-IN")}</p></div><strong className="text-lg text-[#6253c1]">{Number(account.points_balance).toLocaleString("en-IN")} pts</strong></div>)}</div> : <p className="mt-4 rounded-xl bg-[#f2f6ed] p-4 text-xs leading-5 text-[#637067]">No store points yet. Points are added automatically after an eligible order is marked delivered by a participating store.</p>}</article>
    <article className="rounded-[24px] border border-[#e3e8f1] bg-[#fffdf7] p-5"><div className="flex items-center gap-3"><History className="h-5 w-5 text-[#356248]" /><h2 className="font-semibold">Wallet activity</h2></div>{walletHistory.length ? <div className="mt-4 space-y-3">{walletHistory.map(entry => <div key={entry.id} className="flex items-center justify-between gap-3 border-b border-[#eee9dd] pb-3 text-xs"><div><p className="font-semibold">{entry.description}</p><p className="mt-1 text-[#777d75]">{new Date(entry.created_at).toLocaleDateString("en-IN")}</p></div><strong className={entry.transaction_type === "redemption_debit" ? "text-[#bd5d42]" : "text-[#3d7a4b]"}>{entry.transaction_type === "redemption_debit" ? "−" : "+"}{money(Number(entry.amount_paise))}</strong></div>)}</div> : <p className="mt-4 rounded-xl bg-[#f2f6ed] p-4 text-xs leading-5 text-[#637067]">No wallet credits or debits yet. Eligible promotional credits and refunds will appear here.</p>}</article></section>
    <section className="mt-5 rounded-[24px] border border-[#e3e8f1] bg-[#fffdf7] p-5"><div className="flex items-center gap-2"><History className="h-5 w-5 text-[#356248]" /><h2 className="font-semibold">Points history</h2></div>{history.length ? <div className="mt-4 space-y-3">{history.map(entry => <div key={entry.id} className="flex items-center justify-between gap-3 border-b border-[#eee9dd] pb-3 text-xs"><div><p className="font-semibold">{entry.description}</p><p className="mt-1 text-[#777d75]">{new Date(entry.created_at).toLocaleDateString("en-IN")}</p></div><strong className="text-[#3d7a4b]">+{Number(entry.points_delta)} pts</strong></div>)}</div> : <p className="mt-3 text-xs text-[#77839a]">Delivered eligible orders will be recorded here.</p>}<p className="mt-5 flex items-center gap-2 text-xs text-[#637067]"><ShieldCheck className="h-4 w-4 text-[#568c61]" />Balances are read from your own account and cannot be edited by the customer app.</p></section></> : null}
  </main><CustomerMobileNav active="wallet" /></div>;
}
