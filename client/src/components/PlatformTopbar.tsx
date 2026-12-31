import { usePlatformRole, PlatformRole } from "@/contexts/PlatformRoleContext";
import { ArrowLeft, ChevronDown, LogOut, Menu, X } from "lucide-react";
import React, { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { LokliMark } from "./LokliMark";
import { SupabaseNotificationCenter } from "./SupabaseNotificationCenter";

type PlatformTopbarRole = PlatformRole | "admin";
const labels: Record<PlatformTopbarRole, string> = { retailer: "Store OS", customer: "Customer app", supplier: "Supplier workspace", admin: "Admin operations" };
export const platformMenus: Record<PlatformTopbarRole, { href: string; label: string; permission?: string; badge?: number }[]> = {
  retailer: [{ href: "/retailer", label: "Dashboard" }, { href: "/retailer/pos", label: "POS / Billing" }, { href: "/retailer/orders", label: "Orders" }, { href: "/retailer/inventory", label: "Inventory" }, { href: "/retailer/products", label: "Catalogue" }, { href: "/retailer/purchasing", label: "Purchasing" }, { href: "/retailer/group-buying", label: "Customer Group Deals" }, { href: "/retailer/supplier-group-buying", label: "Supplier Bulk Deals" }, { href: "/retailer/suppliers", label: "Supplier Network" }, { href: "/retailer/customers", label: "Customers" }, { href: "/retailer/ledger", label: "Khata / Credit" }, { href: "/retailer/payments", label: "Payments" }, { href: "/retailer/delivery", label: "Delivery" }, { href: "/retailer/promotions", label: "Offers" }, { href: "/retailer/reports", label: "Reports" }, { href: "/retailer/analytics", label: "Business insights" }, ],
  customer: [{ href: "/customer", label: "Marketplace home" }, { href: "/customer/loyalty", label: "Wallet & loyalty" }, { href: "/customer/group-buying", label: "Group buying" }, { href: "/customer/orders", label: "My orders & tracking" }, { href: "/customer/settings", label: "Customer settings" }],
  supplier: [
    { href: "/supplier", label: "Dashboard" },
    { href: "/supplier#supplier-business-profile", label: "Business Profile & Documents" },
    { href: "/supplier#supplier-rfq", label: "RFQ & Quotations" },
    { href: "/supplier#supplier-product-catalogue", label: "Product Catalogue" },
    { href: "/supplier#supplier-price-lists", label: "Price Lists & Pricing" },
    { href: "/supplier#supplier-trade-terms", label: "Retailer Trade Terms" },
    { href: "/supplier#supplier-group-buying", label: "Wholesale & Bulk Deals" },
    { href: "/supplier#supplier-purchase-orders", label: "Purchase Orders & Dispatch" },
    { href: "/supplier#supplier-warehouse", label: "Warehouse & Inventory" },
    { href: "/supplier#supplier-quality", label: "Quality & Compliance" },
    { href: "/supplier#supplier-invoices", label: "Invoices & Payments" },
    { href: "/supplier#supplier-returns", label: "Returns & Claims" },
    { href: "/supplier#supplier-analytics", label: "Analytics & Reports" },
    { href: "/supplier#supplier-retailer-network", label: "Retailer Network" },
    { href: "/supplier#supplier-notifications-panel", label: "Notifications" }
  ],
  admin: [{ href: "/admin", label: "Admin overview", permission: "all" }, { href: "/admin/controls", label: "Operations queues", permission: "operations" }, { href: "/retailer/suppliers", label: "Supplier Network", permission: "all" }, { href: "/retailer", label: "Retailer store OS", permission: "all" }, { href: "/customer", label: "Customer marketplace", permission: "all" }, { href: "/admin#settlements", label: "Settlements", permission: "finance" }, { href: "/admin#partner-approvals", label: "Partner approvals", permission: "operations" }, { href: "/admin#platform-analytics", label: "Platform analytics", permission: "analytics" }, { href: "/admin#policies-audit", label: "Policies & audit", permission: "audit" }],
};

export function PlatformTopbar({ role, mode = "light", adminRole = "Super admin", compact = false }: { role: PlatformTopbarRole; mode?: "light" | "dark"; adminRole?: string; compact?: boolean }) {
  const [location, setLocation] = useLocation();
  const { clearRole } = usePlatformRole();
  const [menuOpen, setMenuOpen] = useState(false);
  const dark = mode === "dark";
  const contextualLink = role === "retailer" ? { href: "/customer", label: "Customer marketplace" } : role === "supplier" ? { href: "/retailer", label: "Retailer workspace" } : null; const menuItems = platformMenus[role];
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" ? true : navigator.onLine); const [confirmSwitch, setConfirmSwitch] = useState(false); const exit = () => { setMenuOpen(false); setConfirmSwitch(true); }; const confirmExit = () => { setConfirmSwitch(false); clearRole(); setLocation("/access"); }; const workspaceHome = role === "admin" ? "/admin" : role === "retailer" ? "/retailer" : role === "supplier" ? "/supplier" : "/customer"; const showBack = location !== workspaceHome; const goBack = () => setLocation(workspaceHome);
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);
  useEffect(() => { const onOnline = () => setIsOnline(true); const onOffline = () => setIsOnline(false); window.addEventListener("online", onOnline); window.addEventListener("offline", onOffline); return () => { window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); }; }, []);
  return <>
    <header className={`relative z-50 flex ${compact ? "flex-col items-stretch gap-3 border-b-0 px-0 py-0" : "min-h-[68px] flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-4 py-3 sm:flex-nowrap sm:py-0 sm:px-7"} ${dark ? (role === "customer" ? "border-white/10 bg-[#15104d] text-white" : "border-white/10 bg-[#162c23] text-[#fbfaf3]") : "border-[#ded7c8] bg-[#fffdf7] text-[#223c2f]"}`}>
      <LokliMark inverse={dark} /><span role="status" aria-live="polite" className={`hidden items-center gap-1.5 text-[10px] font-semibold sm:flex ${dark ? "text-[#a9c5af]" : "text-[#748479]"}`}><span className={`h-1.5 w-1.5 rounded-full ${isOnline ? "bg-[#5c9366]" : "bg-[#d96645]"}`} />{isOnline ? "Online" : "Offline · changes will retry"}</span>
      <div className={compact ? "flex flex-col items-start gap-1" : "hidden items-center gap-2 sm:flex"}><span className={`mono-face text-[10px] uppercase tracking-[.14em] ${dark ? "text-[#a9c5af]" : "text-[#748479]"}`}>{labels[role]}</span>{contextualLink ? <><span className={`mx-2 h-4 border-l ${dark ? "border-white/20" : "border-[#d8d2c3]"}`} /><Link href={contextualLink.href} className={`text-xs font-semibold ${dark ? "text-[#d7e6d7]" : "text-[#42604b]"}`}>{contextualLink.label}</Link></> : null}</div>
      {!compact ? <div className="flex shrink-0 items-center gap-2">
        {role!=="supplier"?<SupabaseNotificationCenter role={role as "retailer"|"customer"|"admin"} dark={dark} />:null}
        {showBack ? <button type="button" onClick={goBack} aria-label="Go back" title="Back to workspace" className={`inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-full border px-2 py-2 text-xs font-semibold transition hover:opacity-80 sm:h-auto sm:w-auto sm:gap-2 sm:px-3 ${dark ? "border-white/20 bg-white/5" : "border-[#d8d2c3] bg-[#fbfaf3]"}`}><ArrowLeft className="h-3.5 w-3.5" /><span className="hidden sm:inline">Back</span></button> : null}
        <button type="button" onClick={() => { setMenuOpen(value => !value); }} aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"} aria-expanded={menuOpen} aria-controls="lokli-mobile-menu" className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full transition ${menuOpen ? (dark ? "bg-white/20 ring-2 ring-[#c7d8bf] ring-offset-1 ring-offset-[#162c23]" : "bg-[#dcebd8] ring-2 ring-[#315e45] ring-offset-1 ring-offset-[#fffdf7]") : (dark ? "bg-white/10" : "bg-[#eff3eb]")}`}>{menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}{menuOpen ? <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#d96645]" /> : null}</button>
      </div> : null}
      {menuOpen ? <div className={`absolute inset-x-3 top-full mt-2 overflow-hidden rounded-2xl border p-2 shadow-[0_18px_45px_rgba(25,51,38,.18)] ${dark ? "border-white/10 bg-[#203d31] text-[#f8fbf4]" : "border-[#ded7c8] bg-[#fffdf7] text-[#223c2f]"}`} id="lokli-mobile-menu" role="dialog" aria-label={`${labels[role]} navigation`}><p className={`px-3 pb-2 pt-2 text-[10px] uppercase tracking-[.16em] ${dark ? "text-[#a9c5af]" : "text-[#748479]"}`}>{role === "supplier" ? "Features" : labels[role]}{role === "admin" ? ` · ${adminRole}` : ""}</p>{menuItems.filter(item => role !== "admin" || item.permission === "all" || (adminRole === "Super admin" ? true : adminRole.toLowerCase().includes(item.permission ?? "all"))).map(item => <Link key={item.href} href={item.href} onClick={() => { setMenuOpen(false); if(role==="supplier"&&item.href.includes("#")) { const targetId=item.href.split("#")[1]; window.requestAnimationFrame(()=>document.getElementById(targetId)?.scrollIntoView({behavior:"smooth",block:"start"})); } }} className={`group relative flex items-center justify-between rounded-xl px-3 py-3 text-sm font-semibold transition-transform duration-150 hover:-translate-y-0.5 ${dark ? "hover:bg-white/10" : "hover:bg-[#eff3eb]"}`}><span>{item.label}</span>{item.badge ? <span className="relative ml-2"><span aria-label={`${item.badge} pending ${item.label.toLowerCase()} tasks`} title={`${item.badge} pending ${item.label.toLowerCase()} tasks`} className="grid min-w-5 place-items-center rounded-full bg-[#d96645] px-1.5 py-0.5 text-[9px] font-bold text-white transition-transform duration-150 motion-safe:animate-pulse group-hover:scale-110 group-focus-within:scale-110">{item.badge}</span><span role="tooltip" className={`pointer-events-none absolute right-0 top-full z-30 mt-1 w-max max-w-[190px] rounded-lg px-2 py-1 text-[10px] font-medium opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 ${dark ? "bg-[#f8fbf4] text-[#20382c]" : "bg-[#20382c] text-white"}`}>{item.badge} pending {item.label.toLowerCase()} tasks</span></span> : null}<ChevronDown className="h-4 w-4 -rotate-90 opacity-50" /></Link>)}<button onClick={exit} className={`mt-1 flex w-full items-center gap-2 rounded-xl border-t px-3 py-3 text-left text-sm font-semibold ${dark ? "border-white/10 text-[#c7dac9]" : "border-[#e8e2d6] text-[#607165]"}`}><LogOut className="h-4 w-4" />Switch role</button></div> : null}
      {confirmSwitch ? <div className="fixed inset-0 z-[70] grid place-items-center bg-[#10251c]/45 p-4" role="presentation"><div role="dialog" aria-modal="true" aria-labelledby="switch-role-title" className={`w-full max-w-sm rounded-[24px] border p-5 shadow-[0_24px_70px_rgba(16,37,28,.28)] ${dark ? "border-white/10 bg-[#203d31] text-[#f8fbf4]" : "border-[#ded7c8] bg-[#fffdf7] text-[#223c2f]"}`}><p className={`mono-face text-[10px] uppercase tracking-[.16em] ${dark ? "text-[#a9c5af]" : "text-[#748479]"}`}>Role access</p><h2 id="switch-role-title" className="mt-2 text-xl font-semibold">Switch workspace?</h2><p className={`mt-2 text-sm leading-5 ${dark ? "text-[#c7dac9]" : "text-[#68756b]"}`}>You will leave this workspace and choose a different LOKLI role.</p><div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setConfirmSwitch(false)} className={`rounded-full border px-4 py-2 text-xs font-semibold ${dark ? "border-white/15 bg-white/5 text-[#d7e6d7]" : "border-[#d8d2c3] bg-white text-[#42604b]"}`}>Cancel</button><button type="button" onClick={confirmExit} className="rounded-full bg-[#d96645] px-4 py-2 text-xs font-semibold text-white">Switch role</button></div></div></div> : null}
    </header>
  </>;
}
