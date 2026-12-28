import { House, Search, TicketPercent, ShoppingCart, PackageCheck, UserRound } from "lucide-react";
import { Link } from "wouter";

type Active = "home" | "search" | "offers" | "cart" | "orders" | "deals" | "wallet" | "account" | "help" | "profile";
const items = [
  { href: "/customer", label: "Home", key: "home", icon: House },
  { href: "#search", label: "Search", key: "search", icon: Search },
  { href: "/customer#lokli-latest-offers-heading", label: "Offers", key: "offers", icon: TicketPercent },
  { href: "/customer/cart", label: "Cart", key: "cart", icon: ShoppingCart },
  { href: "/customer/orders", label: "Orders", key: "orders", icon: PackageCheck },
  { href: "/customer/settings", label: "Profile", key: "profile", icon: UserRound },
] as const;

export function CustomerMobileNav({ active }: { active: Active }) {
  const activeKey = active === "account" || active === "wallet" || active === "help" || active === "profile" ? "profile" : active;
  return <nav aria-label="Customer quick navigation" className="fixed inset-x-2 bottom-[calc(0.55rem+env(safe-area-inset-bottom))] z-40 grid grid-cols-6 rounded-[21px] border border-white/85 bg-white/95 p-1.5 shadow-[0_12px_45px_rgba(35,16,102,.20)] backdrop-blur-xl sm:hidden">
    {items.map(item => item.key === "search"
      ? <button key={item.key} type="button" onClick={() => window.dispatchEvent(new Event("lokli:open-customer-search"))} aria-current={activeKey === "search" ? "page" : undefined} className={`flex min-w-0 flex-col items-center gap-1 rounded-2xl px-0.5 py-2 text-[9px] font-bold transition ${activeKey === "search" ? "bg-[#eee8ff] text-[#5420c6]" : "text-[#77748f] hover:bg-[#f5f3fb]"}`}><item.icon className="h-[18px] w-[18px]"/><span>{item.label}</span></button>
      : <Link key={item.key} href={item.href} aria-current={item.key === activeKey ? "page" : undefined} className={`flex min-w-0 flex-col items-center gap-1 rounded-2xl px-0.5 py-2 text-[9px] font-bold transition ${item.key === activeKey ? "bg-[#eee8ff] text-[#5420c6]" : "text-[#77748f] hover:bg-[#f5f3fb]"}`}><item.icon className="h-[18px] w-[18px]"/><span>{item.label}</span></Link>)}
  </nav>;
}
