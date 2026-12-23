import { BadgePercent, House, PackageCheck, UserRound, WalletCards } from "lucide-react";
import { Link } from "wouter";

type Active = "home" | "orders" | "deals" | "wallet" | "account" | "help";
const items = [
  { href: "/customer", label: "Home", key: "home", icon: House },
  { href: "/customer/orders", label: "Orders", key: "orders", icon: PackageCheck },
  { href: "/customer/group-buying", label: "Deals", key: "deals", icon: BadgePercent },
  { href: "/customer/loyalty", label: "Wallet", key: "wallet", icon: WalletCards },
  { href: "/customer/settings", label: "Account", key: "account", icon: UserRound },
] as const;

export function CustomerMobileNav({ active }: { active: Active }) {
  return <nav aria-label="Customer quick navigation" className="fixed inset-x-3 bottom-[calc(0.65rem+env(safe-area-inset-bottom))] z-40 grid grid-cols-5 rounded-[22px] border border-white/80 bg-white/95 p-2 shadow-[0_12px_45px_rgba(35,16,102,.20)] backdrop-blur-xl sm:hidden">
    {items.map(item => <Link key={item.href} href={item.href} aria-current={item.key === active ? "page" : undefined} className={`flex flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[9px] font-bold transition ${item.key === active ? "bg-[#eee8ff] text-[#5420c6]" : "text-[#77748f] hover:bg-[#f5f3fb]"}`}><item.icon className="h-[19px] w-[19px]" />{item.label}</Link>)}
  </nav>;
}
