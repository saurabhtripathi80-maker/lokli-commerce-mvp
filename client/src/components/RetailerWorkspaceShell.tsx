import React, { useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import {
  Activity, BarChart3, Boxes, CreditCard, FileText, LayoutDashboard, Menu,
  PackagePlus, ReceiptText, Settings, ShoppingCart, Store, Truck, UsersRound,
  WalletCards, Percent, ClipboardList, Users, LifeBuoy
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { LokliStoreMembership } from "@/contexts/SupabaseAuthContext";
import WorkspaceFeedbackForm from "@/components/WorkspaceFeedbackForm";

const items = [
  { label: "Dashboard", href: "/retailer", icon: LayoutDashboard, roles: ["owner","admin","manager","cashier","stock_manager","viewer","setup"] },
  { label: "POS / Billing", href: "/retailer/pos", icon: ReceiptText, roles: ["owner","admin","manager","cashier"] },
  { label: "Cash Register", href: "/retailer/cash-register", icon: WalletCards, roles: ["owner","admin","manager","cashier"] },
  { label: "Orders", href: "/retailer/orders", icon: ClipboardList, roles: ["owner","admin","manager","cashier"] },
  { label: "Inventory", href: "/retailer/inventory", icon: PackagePlus, roles: ["owner","admin","manager","stock_manager","viewer"] },
  { label: "Purchasing", href: "/retailer/purchasing", icon: ShoppingCart, roles: ["owner","admin","manager","stock_manager"] },
  { label: "Suppliers", href: "/retailer/suppliers", icon: Store, roles: ["owner","admin","manager","stock_manager"] },
  { label: "Customers", href: "/retailer/customers", icon: UsersRound, roles: ["owner","admin","manager","cashier"] },
  { label: "Khata / Credit", href: "/retailer/ledger", icon: WalletCards, roles: ["owner","admin","manager"] },
  { label: "Payments", href: "/retailer/payments", icon: CreditCard, roles: ["owner","admin","manager"] },
  { label: "Delivery", href: "/retailer/delivery", icon: Truck, roles: ["owner","admin","manager","cashier"] },
  { label: "Offers", href: "/retailer/promotions", icon: Percent, roles: ["owner","admin","manager","stock_manager"] },
  { label: "Reports", href: "/retailer/reports", icon: FileText, roles: ["owner","admin","manager"] },
  { label: "Business insights", href: "/retailer/analytics", icon: BarChart3, roles: ["owner","admin","manager"] },
  { label: "Group Buying", href: "/retailer/group-buying", icon: Users, roles: ["owner","admin","manager","stock_manager"] },
  { label: "Supplier Bulk Deals", href: "/retailer/supplier-group-buying", icon: Store, roles: ["owner","admin","manager","stock_manager"] },
  { label: "Transactions", href: "/retailer/transactions", icon: Activity, roles: ["owner","admin","manager","cashier"] },
  { label: "Products", href: "/retailer/products", icon: Boxes, roles: ["owner","admin","manager","stock_manager"] },
  { label: "Help & disputes", href: "/support", icon: LifeBuoy, roles: ["owner","admin","manager","cashier","stock_manager","viewer","setup"] },
  { label: "Settings", href: "/retailer/settings", icon: Settings, roles: ["owner","admin","manager","cashier","stock_manager","viewer","setup"] },
] as const;

function Navigation({ role, onNavigate }: { role: string; onNavigate?: () => void }) {
  const [path] = useLocation();
  const visible = items.filter(item => item.roles.includes(role as never));
  return <nav aria-label="Retailer modules" className="space-y-1">
    {visible.map(item => {
      const active = item.href === "/retailer" ? path === "/retailer" : path === item.href || (item.href !== "/retailer/settings" && path.startsWith(item.href + "/"));
      const Icon = item.icon;
      return <Link key={item.label} href={item.href} onClick={onNavigate} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${active ? "bg-[#e8f1e5] font-semibold text-[#204c36]" : "text-[#526258] hover:bg-[#f2f5ef] hover:text-[#20382c]"}`}>
        <Icon className="h-4 w-4 shrink-0" /><span>{item.label}</span>
      </Link>;
    })}
  </nav>;
}

export function RetailerWorkspaceShell({ children, membership, organizationAdmin, storeName, email }: {
  children: ReactNode;
  membership?: LokliStoreMembership;
  organizationAdmin: boolean;
  storeName: string;
  email: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [path] = useLocation();
  const role = organizationAdmin ? "owner" : membership?.role ?? "setup";
  const current = items.find(item => item.href === path)?.label ?? (path === "/retailer" ? "Dashboard" : "Retailer workspace");
  const addInventory = path === "/retailer/inventory";
  const sidebar = <div className="flex h-full flex-col bg-white">
    <div className="border-b border-[#e4e9e1] px-5 py-5">
      <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#6d836f]">LOKLI · Retailer</p>
      <p className="mt-1 truncate text-lg font-semibold text-[#20382c]">{storeName || "Your mart"}</p>
      <p className="mt-1 truncate text-xs text-[#778077]">{email}</p>
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4"><Navigation role={role} onNavigate={() => setMobileOpen(false)} /></div>
    <div className="border-t border-[#e4e9e1] p-3"><Link href="/retailer/settings" className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#526258] hover:bg-[#f2f5ef]"><Settings className="h-4 w-4"/>Mart profile & settings</Link></div>
  </div>;

  return <div className="min-h-screen bg-[#f4f6f1] text-[#20382c]">
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[#e0e6dc] bg-white md:block">{sidebar}</aside>
    <div className="min-w-0 md:pl-64">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#e0e6dc] bg-white/95 px-4 backdrop-blur md:px-6">
        <div className="flex items-center gap-3">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild><button type="button" aria-label="Open retailer navigation" className="grid h-9 w-9 place-items-center rounded-lg border border-[#dbe2d8] md:hidden"><Menu className="h-5 w-5"/></button></SheetTrigger>
            <SheetContent side="left" className="w-[min(86vw,320px)] p-0"><SheetTitle className="sr-only">Retailer navigation</SheetTitle>{sidebar}</SheetContent>
          </Sheet>
          <div><p className="text-sm font-semibold">{current}</p><p className="hidden text-[10px] text-[#778077] sm:block">Secure retailer workspace</p></div>
        </div>
        <div className="flex items-center gap-2">
          {addInventory ? <button type="button" onClick={() => document.getElementById("record-stock-movement")?.scrollIntoView({ behavior: "smooth", block: "start" })} className="inline-flex items-center gap-1.5 rounded-full bg-[#1d4837] px-3 py-2 text-xs font-semibold text-white"><PackagePlus className="h-3.5 w-3.5"/>+ Add stock</button> : null}
          <Link href="/" className="rounded-full border border-[#dbe2d8] px-3 py-2 text-xs font-semibold text-[#526258]">Home</Link>
        </div>
      </header>
      <div className="min-w-0">{children}<div className="mx-auto max-w-7xl px-4 pb-7 sm:px-7"><WorkspaceFeedbackForm workspace="retailer"/></div></div>
    </div>
  </div>;
}

import { useEffect } from "react";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";

export function RetailerWorkspaceRouteFrame({ children }: { children: ReactNode }) {
  const { user, loading, authorization, authorizationLoading, authorizationError } = useOptionalSupabaseAuth();
  const [, setLocation] = useLocation();
  const retailerOrganizationIds = new Set((authorization?.organizationMemberships ?? [])
    .filter(m => m.status === "active" && m.organization?.some(o => o.organization_type === "retailer" && ["pending", "active"].includes(o.status)))
    .map(m => m.organization_id));
  const membership = authorization?.storeMemberships.find(m => m.status === "active" && retailerOrganizationIds.has(m.organization_id) && ["draft", "pending", "active"].includes(m.store?.[0]?.status ?? ""));
  const organizationAdmin = authorization?.organizationMemberships.some(m => m.status === "active" && ["owner", "admin"].includes(m.role) && m.organization?.some(o => o.organization_type === "retailer" && ["pending", "active"].includes(o.status))) ?? false;

  useEffect(() => {
    if (!loading && !user) setLocation("/auth?next=/retailer");
  }, [loading, user, setLocation]);

  if (loading || authorizationLoading) return <div className="grid min-h-screen place-items-center bg-[#f4f6f1] text-sm text-[#526258]">Verifying your secure retailer workspace…</div>;
  if (!user) return <div className="grid min-h-screen place-items-center bg-[#f4f6f1] text-sm text-[#526258]">Opening secure sign-in…</div>;
  if (authorizationError) return <div className="mx-auto max-w-xl p-8 text-[#20382c]"><h1 className="text-2xl font-semibold">We could not verify your retailer access</h1><p className="mt-3 text-sm text-[#68736a]">{authorizationError}</p><a className="mt-5 inline-flex rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white" href="/auth?next=/retailer">Sign in again</a></div>;

  return <RetailerWorkspaceShell membership={membership} organizationAdmin={organizationAdmin} storeName={membership?.store?.[0]?.name ?? "Your mart"} email={user.email ?? ""}>{children}</RetailerWorkspaceShell>;
}
