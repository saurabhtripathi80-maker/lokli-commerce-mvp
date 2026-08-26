import { usePlatformRole, PlatformRole } from "@/contexts/PlatformRoleContext";
import { ChevronDown, Grid2X2, LogOut, Menu, X } from "lucide-react";
import React, { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { LokliMark } from "./LokliMark";
import { trpc } from "@/lib/trpc";

const labels: Record<PlatformRole, string> = { manufacturer: "Brand console", retailer: "Store OS", customer: "Customer app", admin: "Admin operations" };
export const platformMenus: Record<PlatformRole, { href: string; label: string; permission?: string; badge?: number }[]> = {
  manufacturer: [{ href: "/manufacturer", label: "Command center" }, { href: "/manufacturer#products", label: "Products / SKUs" }, { href: "/manufacturer#retailers", label: "Retailers" }, { href: "/manufacturer#orders", label: "Orders", badge: 6 }, { href: "/manufacturer#purchase-orders", label: "Purchase Orders", badge: 3 }, { href: "/manufacturer#inventory", label: "Inventory" }, { href: "/manufacturer#production", label: "Production", badge: 2 }, { href: "/manufacturer#warehouses", label: "Warehouses" }, { href: "/manufacturer#distribution", label: "Distribution", badge: 4 }, { href: "/manufacturer#pricing", label: "Pricing" }, { href: "/manufacturer#schemes", label: "Schemes" }, { href: "/manufacturer#invoices", label: "Invoices" }, { href: "/manufacturer#payments", label: "Payments" }, { href: "/manufacturer#sales", label: "Sales" }, { href: "/manufacturer/ai-forecasts", label: "Analytics & AI forecasts" }, { href: "/manufacturer#quality-lab", label: "Quality & Lab" }, { href: "/manufacturer#reports", label: "Reports" }, { href: "/manufacturer#settings", label: "Settings" }, { href: "/customer", label: "Customer marketplace" }],
  retailer: [{ href: "/retailer", label: "Retail workspace" }, { href: "/retailer/inventory", label: "Inventory & low stock" }, { href: "/retailer/pos", label: "POS / Billing" }, { href: "/retailer/reorder", label: "Reorder desk" }, { href: "/retailer/promotions", label: "Promotion Studio" }, { href: "/customer", label: "Customer marketplace" }],
  customer: [{ href: "/customer", label: "Marketplace home" }, { href: "/shop", label: "Browse essentials" }, { href: "/customer/benefits", label: "Wallet & help" }, { href: "/order-status", label: "Track an order" }, { href: "/customer/settings", label: "Customer settings" }],
  admin: [{ href: "/admin", label: "Admin overview", permission: "all" }, { href: "/admin/controls", label: "Operations queues", permission: "operations" }, { href: "/manufacturer", label: "Manufacturer console", permission: "all" }, { href: "/retailer", label: "Retailer store OS", permission: "all" }, { href: "/customer", label: "Customer marketplace", permission: "all" }, { href: "/admin#settlements", label: "Settlements", permission: "finance" }, { href: "/admin#partner-approvals", label: "Partner approvals", permission: "operations" }, { href: "/admin#platform-analytics", label: "Platform analytics", permission: "analytics" }, { href: "/admin#policies-audit", label: "Policies & audit", permission: "audit" }],
};

export function PlatformTopbar({ role, mode = "light", adminRole = "Super admin" }: { role: PlatformRole; mode?: "light" | "dark"; adminRole?: string }) {
  const [, setLocation] = useLocation();
  const { clearRole } = usePlatformRole();
  const [menuOpen, setMenuOpen] = useState(false);
  const dark = mode === "dark";
  const contextualLink = role === "customer" ? { href: "/customer/benefits", label: "Wallet & help" } : role === "admin" ? { href: "/admin/controls", label: "Operations queues" } : { href: "/customer", label: "Customer marketplace" }; const countsQuery = trpc.platform.notificationCounts.useQuery(undefined, { enabled: role === "manufacturer", refetchInterval: 30000, retry: false }); const serverCounts = countsQuery.data ?? { orders: 6, "purchase-orders": 3, production: 2, distribution: 4 }; const menuItems = platformMenus[role].map(item => { const key = item.href.split("#")[1]; const count = key && key in serverCounts ? Number(serverCounts[key as keyof typeof serverCounts]) : item.badge; return { ...item, badge: count }; });
  const exit = () => { setMenuOpen(false); clearRole(); setLocation("/access"); };
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);
  return <>
    <header className={`relative z-50 flex h-[68px] items-center justify-between border-b px-4 sm:px-7 ${dark ? "border-white/10 bg-[#162c23] text-[#fbfaf3]" : "border-[#ded7c8] bg-[#fffdf7] text-[#223c2f]"}`}>
      <LokliMark inverse={dark} />
      <div className="hidden items-center gap-2 sm:flex"><span className={`mono-face text-[10px] uppercase tracking-[.14em] ${dark ? "text-[#a9c5af]" : "text-[#748479]"}`}>{labels[role]}</span><span className={`mx-2 h-4 border-l ${dark ? "border-white/20" : "border-[#d8d2c3]"}`} /><Link href={contextualLink.href} className={`text-xs font-semibold ${dark ? "text-[#d7e6d7]" : "text-[#42604b]"}`}>{contextualLink.label}</Link></div>
      <div className="flex items-center gap-2">
        <button onClick={() => { clearRole(); setLocation("/access"); }} className={`hidden items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold transition hover:opacity-80 sm:inline-flex ${dark ? "border-white/20 bg-white/5" : "border-[#d8d2c3] bg-[#fbfaf3]"}`}><Grid2X2 className="h-3.5 w-3.5" />Switch role<ChevronDown className="h-3.5 w-3.5" /></button>
        <button onClick={() => setMenuOpen(value => !value)} aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"} aria-expanded={menuOpen} aria-controls="lokli-mobile-menu" className={`grid h-9 w-9 place-items-center rounded-full ${dark ? "bg-white/10" : "bg-[#eff3eb]"}`}>{menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}</button>
      </div>
      {menuOpen ? <div className={`absolute inset-x-3 top-[60px] overflow-hidden rounded-2xl border p-2 shadow-[0_18px_45px_rgba(25,51,38,.18)] ${dark ? "border-white/10 bg-[#203d31] text-[#f8fbf4]" : "border-[#ded7c8] bg-[#fffdf7] text-[#223c2f]"}`} id="lokli-mobile-menu" role="dialog" aria-label={`${labels[role]} navigation`}><p className={`px-3 pb-2 pt-2 text-[10px] uppercase tracking-[.16em] ${dark ? "text-[#a9c5af]" : "text-[#748479]"}`}>{labels[role]}{role === "admin" ? ` · ${adminRole}` : ""}</p>{menuItems.filter(item => role !== "admin" || item.permission === "all" || (adminRole === "Super admin" ? true : adminRole.toLowerCase().includes(item.permission ?? "all"))).map(item => <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)} className={`flex items-center justify-between rounded-xl px-3 py-3 text-sm font-semibold ${dark ? "hover:bg-white/10" : "hover:bg-[#eff3eb]"}`}><span>{item.label}</span>{item.badge ? <span className="ml-2 grid min-w-5 place-items-center rounded-full bg-[#d96645] px-1.5 py-0.5 text-[9px] font-bold text-white motion-safe:animate-pulse">{item.badge}</span> : null}<ChevronDown className="h-4 w-4 -rotate-90 opacity-50" /></Link>)}<button onClick={exit} className={`mt-1 flex w-full items-center gap-2 rounded-xl border-t px-3 py-3 text-left text-sm font-semibold ${dark ? "border-white/10 text-[#c7dac9]" : "border-[#e8e2d6] text-[#607165]"}`}><LogOut className="h-4 w-4" />Switch role</button></div> : null}
    </header>
  </>;
}
