import { BadgePercent, PackageCheck, Sparkles, Store, WalletCards, LifeBuoy } from "lucide-react";
import { Link } from "wouter";

type Active = "home" | "orders" | "deals" | "wallet" | "account" | "help";
const items = [
  { href: "/customer", label: "Home", key: "home", icon: Store },
  { href: "/customer/orders", label: "Orders", key: "orders", icon: PackageCheck },
  { href: "/customer/group-buying", label: "Deals", key: "deals", icon: BadgePercent },
  { href: "/customer/loyalty", label: "Wallet", key: "wallet", icon: WalletCards },
  { href: "/customer/settings", label: "Account", key: "account", icon: Sparkles },
  { href: "/support", label: "Help", key: "help", icon: LifeBuoy },
] as const;

export function CustomerMobileNav({ active }: { active: Active }) {
  return <nav aria-label="Customer quick navigation" className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 grid grid-cols-6 rounded-[22px] border border-white/70 bg-white/90 p-2 shadow-[0_12px_45px_rgba(16,24,43,.18)] backdrop-blur-xl sm:hidden">
    {items.map(item => <Link key={item.href} href={item.href} aria-current={item.key === active ? "page" : undefined} className={`flex flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[9px] font-bold transition ${item.key === active ? "bg-[#eff8e8] text-[#315f32]" : "text-[#7d8798] hover:bg-[#f5f6fa]"}`}><item.icon className="h-[17px] w-[17px]" />{item.label}</Link>)}
  </nav>;
}
