import React, { useEffect } from "react";
import { useOptionalSupabaseAuth, type LokliStoreMembership } from "@/contexts/SupabaseAuthContext";
import { SupabasePosWorkspace } from "@/components/SupabasePosWorkspace";
import { SupabasePosTransactions } from "@/components/SupabasePosTransactions";
import { SupabaseOrderManagement } from "@/components/SupabaseOrderManagement";
import { SupabaseRetailerDelivery } from "@/components/SupabaseRetailerDelivery";
import { SupabaseRetailerInventory } from "@/components/SupabaseRetailerInventory";
import { SupabaseRetailerPurchasing } from "@/components/SupabaseRetailerPurchasing";
import { SupabaseRetailerSuppliers } from "@/components/SupabaseRetailerSuppliers";
import { SupabaseRetailerCustomers } from "@/components/SupabaseRetailerCustomers";
import { SupabaseRetailerKhata } from "@/components/SupabaseRetailerKhata";
import { SupabaseRetailerPayments } from "@/components/SupabaseRetailerPayments";
import { SupabaseCashRegister } from "@/components/SupabaseCashRegister";
import { SupabaseCashRegisterManagerReview } from "@/components/SupabaseCashRegisterManagerReview";
import { SupabaseRetailerReports } from "@/components/SupabaseRetailerReports";
import { SupabaseRetailerGrowth } from "@/components/SupabaseRetailerGrowth";
import { SupabaseRetailerDashboard } from "@/components/SupabaseRetailerDashboard";
import { useLocation, type RouteComponentProps } from "wouter";

export default function RetailerHub({ initialView = "Dashboard" }: RouteComponentProps & { initialView?: string }) {
  const [, setLocation] = useLocation();
  const { user: supabaseUser, loading: authLoading, authorization, authorizationLoading, authorizationError } = useOptionalSupabaseAuth();

  // Draft/pending status controls marketplace publication, not owner workspace access.
  const retailerOrganizationIds = new Set(
    (authorization?.organizationMemberships ?? [])
      .filter(m => m.status === "active" && m.organization?.some(
        o => o.organization_type === "retailer" && ["pending", "active"].includes(o.status),
      ))
      .map(m => m.organization_id),
  );
  const activeStoreMembership = authorization?.storeMemberships.find(
    m => m.status === "active"
      && retailerOrganizationIds.has(m.organization_id)
      && ["draft", "active"].includes(m.store?.[0]?.status ?? ""),
  );
  const activeOrganizationAdmin = authorization?.organizationMemberships.some(
    m => m.status === "active"
      && ["owner", "admin"].includes(m.role)
      && m.organization?.some(o => o.organization_type === "retailer" && ["pending", "active"].includes(o.status)),
  ) ?? false;

  // Retailer routes always require a real Supabase session. Demo workspace is never an entry path.
  useEffect(() => {
    if (!authLoading && !supabaseUser) setLocation("/auth?next=/retailer");
  }, [authLoading, supabaseUser, setLocation]);
  if (authLoading) {
    return <div className="grid min-h-screen place-items-center bg-[#f4f4ef] text-sm text-[#526258]">Restoring your secure account session…</div>;
  }
  if (!supabaseUser) {
    return <div className="grid min-h-screen place-items-center bg-[#f4f4ef] text-sm text-[#526258]">Opening your secure retailer account…</div>;
  }
  if (authorizationLoading) {
    return <div className="grid min-h-screen place-items-center bg-[#f4f4ef] text-sm text-[#526258]">Verifying your retailer access…</div>;
  }
  if (authorizationError) {
    return <div className="mx-auto max-w-xl p-8 text-[#20382c]"><h1 className="text-2xl font-semibold">We could not verify your account</h1><p className="mt-3 text-sm text-[#68736a]">{authorizationError}</p><button onClick={() => setLocation("/auth?next=/retailer")} className="mt-5 rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white">Sign in again</button></div>;
  }
  return <SecureRetailerWorkspace
    membership={activeStoreMembership}
    organizationAdmin={activeOrganizationAdmin}
    email={supabaseUser.email ?? ""}
    onManageTeam={() => setLocation("/retailer/settings")}
    initialView={initialView}
  />;


}

function SecureRetailerWorkspace({ membership, organizationAdmin, email, onManageTeam, initialView }: { membership?: LokliStoreMembership; organizationAdmin: boolean; email: string; onManageTeam: () => void; initialView?: string }) {
  if (initialView === "Group Buying" && membership && (organizationAdmin || ["owner","admin","manager","stock_manager"].includes(membership.role))) {
    const canManageGrowth = organizationAdmin || ["owner","admin","manager","stock_manager"].includes(membership.role);
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-6xl"><header className="mb-6 flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{membership.store?.[0]?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><SupabaseRetailerGrowth storeId={membership.store_id} storeName={membership.store?.[0]?.name ?? "Your store"} canManage={canManageGrowth} /></div></div>;
  }

  const role = !membership ? "Retailer account · setup pending" : organizationAdmin ? "Organization owner / admin" : membership.role === "stock_manager" ? "Stock manager" : membership.role === "cashier" ? "Cashier" : membership.role === "viewer" ? "Viewer" : membership.role === "manager" ? "Store manager" : "Store owner / admin";
  const permissions: Record<string, string[]> = {
    owner: ["Dashboard", "POS / Billing", "Cash Register", "Transactions", "Orders", "Inventory", "Purchasing", "Suppliers", "Customers", "Khata / Credit", "Payments", "Delivery", "Offers", "Reports", "Business insights", "Products", "Group Buying", "Supplier Bulk Deals", "Team & access", "Settings"],
    admin: ["Dashboard", "POS / Billing", "Cash Register", "Transactions", "Orders", "Inventory", "Purchasing", "Suppliers", "Customers", "Khata / Credit", "Payments", "Delivery", "Offers", "Reports", "Business insights", "Products", "Group Buying", "Supplier Bulk Deals", "Team & access", "Settings"],
    manager: ["Dashboard", "POS / Billing", "Cash Register", "Transactions", "Orders", "Inventory", "Purchasing", "Suppliers", "Customers", "Khata / Credit", "Payments", "Delivery", "Offers", "Reports", "Business insights", "Products", "Group Buying", "Supplier Bulk Deals", "Team & access", "Settings"],
    cashier: ["Dashboard", "POS / Billing", "Cash Register", "Transactions", "Orders", "Delivery", "Customers"],
    stock_manager: ["Dashboard", "Inventory", "Purchasing", "Suppliers", "Offers", "Products", "Group Buying"],
    viewer: ["Dashboard", "Inventory"],
  };
  const allowed = organizationAdmin || !membership ? permissions.owner : permissions[membership.role];
  const store = membership?.store?.[0];
  if (initialView === "Dashboard" && membership && store?.status === "active" && allowed.includes("Dashboard")) {
    return <SupabaseRetailerDashboard
      storeId={membership.store_id}
      storeName={store.name ?? "Your store"}
      canViewReports={organizationAdmin || ["owner", "admin", "manager"].includes(membership.role)}
    />;
  }
  if (initialView === "Inventory" && membership && allowed.includes("Inventory")) {
    const canAdjustInventory = organizationAdmin || ["owner", "admin", "manager", "stock_manager"].includes(membership.role);
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><SupabaseRetailerInventory storeId={membership.store_id} storeName={store?.name ?? "Your store"} canAdjust={canAdjustInventory} canViewHistory={canAdjustInventory} /></div></div>;
  }
  if (initialView === "Purchasing" && membership && allowed.includes("Purchasing")) {
    const canManagePurchasing = organizationAdmin || ["owner","admin","manager","stock_manager"].includes(membership.role);
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><SupabaseRetailerPurchasing storeId={membership.store_id} storeName={store?.name ?? "Your store"} organizationId={membership.organization_id} organizationName={store?.name ?? "Retailer organisation"} canManage={canManagePurchasing} /></div></div>;
  }
  if (initialView === "Suppliers" && membership && allowed.includes("Suppliers")) {
    const canManageSuppliers = organizationAdmin || ["owner","admin","manager","stock_manager"].includes(membership.role);
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><div className="mt-6"><SupabaseRetailerSuppliers storeId={membership.store_id} storeName={store?.name ?? "Your store"} organizationId={membership.organization_id} canManage={canManageSuppliers} /></div></div></div>;
  }
  if (initialView === "Khata / Credit" && membership && allowed.includes("Khata / Credit")) {
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><div className="mt-6"><SupabaseRetailerKhata storeId={membership.store_id} storeName={store?.name ?? "Your store"} /></div></div></div>;
  }
  if (initialView === "Customers" && membership && allowed.includes("Customers")) {
    const canManageCustomers = organizationAdmin || ["owner", "admin", "manager"].includes(membership.role);
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><div className="mt-6"><SupabaseRetailerCustomers storeId={membership.store_id} storeName={store?.name ?? "Your store"} canManage={canManageCustomers} /></div></div></div>;
  }
  if (initialView === "Transactions" && membership && allowed.includes("Transactions")) {
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><SupabasePosTransactions storeId={membership.store_id} storeName={store?.name ?? "Your store"} /></div></div>;
  }
  if (initialView === "Cash Register" && membership && allowed.includes("Cash Register")) {
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><div className="mt-6"><SupabaseCashRegister storeId={membership.store_id} storeName={store?.name ?? "Your store"} />{(organizationAdmin || ["owner","admin","manager"].includes(membership.role)) ? <SupabaseCashRegisterManagerReview storeId={membership.store_id} /> : null}</div></div></div>;
  }
  if (initialView === "Reports" && membership && allowed.includes("Reports")) {
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><div className="mt-6"><SupabaseRetailerReports storeId={membership.store_id} storeName={store?.name ?? "Your store"} canManageSchedule={organizationAdmin || ["owner","admin","manager"].includes(membership.role)} /></div></div></div>;
  }
  if (initialView === "Payments" && membership && allowed.includes("Payments")) {
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><div className="mt-6"><SupabaseRetailerPayments storeId={membership.store_id} storeName={store?.name ?? "Your store"} /></div></div></div>;
  }
  if (initialView === "Delivery" && membership && allowed.includes("Delivery")) {
    const canManageDelivery = organizationAdmin || ["owner", "admin", "manager"].includes(membership.role);
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><SupabaseRetailerDelivery storeId={membership.store_id} storeName={store?.name ?? "Your store"} canManage={canManageDelivery} /></div></div>;
  }
  if (initialView === "Orders" && membership && allowed.includes("Orders")) {
    const canManageOrders = organizationAdmin || ["owner", "admin", "manager"].includes(membership.role);
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8"><div className="mx-auto max-w-7xl"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div><button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button></header><SupabaseOrderManagement storeId={membership.store_id} storeName={store?.name ?? "Your store"} canManage={canManageOrders} /></div></div>;
  }
  if (initialView === "POS / Billing" && membership && allowed.includes("POS / Billing")) {
    return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-1 text-xl font-semibold">{store?.name ?? "Your store"}</h1></div>
          <button type="button" onClick={() => { window.location.href = "/retailer"; }} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Back to workspace</button>
        </header>
        <SupabasePosWorkspace storeId={membership.store_id} storeName={store?.name ?? "Your store"} canCreateCredit={organizationAdmin || ["owner", "admin", "manager"].includes(membership.role)} />
      </div>
    </div>;
  }
  return <div className="min-h-screen bg-[#f4f4ef] p-5 text-[#20382c] sm:p-8">
    <div className="mx-auto max-w-4xl">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · Secure retailer workspace</p><h1 className="mt-2 text-3xl font-semibold">{store?.name ?? "Organization workspace"}</h1><p className="mt-2 text-sm text-[#68736a]">{store ? [store.locality, store.city].filter(Boolean).join(", ") : "Organization-level access"} · {email}</p></div>
        <button onClick={onManageTeam} className="rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-sm font-semibold">Settings & mart profile</button>
      </header>
      {!store ? <section className="mt-7 rounded-3xl border border-[#d9ddd3] bg-[#f0f7ed] p-6"><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#55725b]">Workspace ready · mart setup pending</p><h2 className="mt-2 text-xl font-semibold">You can explore your retailer workspace now.</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-[#68736a]">You skipped the first mart setup. Your account is separate and secure. Store-specific data and actions will activate after you add your mart; you can do that any time from Settings.</p><button type="button" onClick={onManageTeam} className="mt-4 rounded-full bg-[#203e31] px-5 py-2.5 text-sm font-semibold text-white">Set up my mart</button></section> : null}
      <section className="mt-7 rounded-3xl border border-[#d9ddd3] bg-white p-6">
        <p className="text-xs uppercase tracking-[.12em] text-[#6d836f]">{membership || organizationAdmin ? "Verified membership" : "Verified account"}</p><div className="mt-2 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">{role}</h2><span className="rounded-full bg-[#e6f2e3] px-3 py-1.5 text-xs font-semibold text-[#315e45]">{membership || organizationAdmin ? "Supabase authorization active" : "Supabase account authenticated"}</span></div>
        <p className="mt-3 text-sm leading-6 text-[#68736a]">{membership || organizationAdmin ? "This signed-in workspace is gated by your verified Supabase membership. Store records remain isolated to your assigned locations." : "This is your authenticated retailer account workspace. You can explore the available modules now; store-specific actions activate after you create your mart."} Legacy MySQL/tRPC demo operations are not loaded here.</p>
      </section>
      <section className="mt-6"><h2 className="text-lg font-semibold">Your permitted modules</h2><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{allowed.map(item => { const href = !membership ? (item === "Settings" || item === "Team & access" ? "/retailer/settings" : null) : item === "Settings" || item === "Team & access" ? "/retailer/settings" : item === "POS / Billing" ? "/retailer/pos" : item === "Orders" ? "/retailer/orders" : item === "Purchasing" ? "/retailer/purchasing" : item === "Suppliers" ? "/retailer/suppliers" : item === "Customers" ? "/retailer/customers" : item === "Khata / Credit" ? "/retailer/ledger" : item === "Payments" ? "/retailer/payments" : item === "Cash Register" ? "/retailer/cash-register" : item === "Reports" ? "/retailer/reports" : item === "Group Buying" ? "/retailer/group-buying" : item === "Supplier Bulk Deals" ? "/retailer/supplier-group-buying" : item === "Products" ? "/retailer/products" : null; return href ? <button type="button" key={item} onClick={() => { window.location.href = href; }} className="rounded-2xl border border-[#bcd5b9] bg-[#f0f7ed] p-4 text-left"><p className="font-semibold">{item}</p><p className="mt-1 text-xs text-[#55725b]">{item === "POS / Billing" ? "Open live store billing" : item === "Orders" ? "Review live customer orders" : item === "Purchasing" ? "Create supplier POs and receive stock" : item === "Suppliers" ? "Manage supplier relationships and performance" : item === "Customers" ? "View store customers and purchase history" : item === "Khata / Credit" ? "Manage customer credit, due dates and repayments" : item === "Cash Register" ? "Open cashier shifts and reconcile drawer cash" : item === "Reports" ? "Download live sales, stock, payment and GST records" : item === "Group Buying" ? "Manage customer group deals" : "Browse supplier wholesale offers"}</p></button> : <article key={item} className="rounded-2xl border border-[#d9ddd3] bg-white p-4"><p className="font-semibold">{item}</p><p className="mt-1 text-xs text-[#778077]">{!membership ? (item === "Settings" || item === "Team & access" ? "Complete your mart profile and manage access" : "Visible now · connect a mart to activate store data") : "Access granted by your assigned role"}</p></article>; })}</div></section>
      <p className="mt-6 text-xs leading-5 text-[#778077]">Live modules open only when their Supabase-backed routes and permission checks are available. Modules without a live route remain disabled; demo and legacy sample records are not shown as live data.</p>
    </div>
  </div>;
}
