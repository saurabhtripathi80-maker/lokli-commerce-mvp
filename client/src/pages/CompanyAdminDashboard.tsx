import React, { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { Activity, ArrowLeft, ArrowUpRight, CheckCircle2, Command, FileText, LayoutDashboard, LifeBuoy, RefreshCw, Search, ShieldCheck, ShieldEllipsis, Target, Truck, Users } from "lucide-react";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";
import CompanyAdminStaffAccess from "@/components/CompanyAdminStaffAccess";
import CompanyAdminWorkspaceSections, { type AdminWorkspaceSnapshot } from "@/components/CompanyAdminWorkspaceSections";

type KpiActual = { metric_key: string; display_name: string; period: string; target_value: number; target_unit: string; actual_value: number | null; actual_unit: string | null; source_status: string };
type KpiTarget = { id: string; metric_key: string; display_name: string; description: string; target_value: number; unit: string; period: string; is_active: boolean };
type Staff = { user_id: string; staff_role: string; permissions: string[]; grant_status: string; grant_reason: string; granted_at: string; revoked_at: string | null };
type CaseRow = { id: string; case_number: string; claimant_role: string; category: string; subject: string; description: string; status: string; priority: string; assigned_admin_user_id: string | null; resolution_note: string | null; created_at: string };
type Audit = { id: string; action: string; reason: string; created_at: string; actor_user_id: string; target_user_id: string | null };
type DashboardAnalytics = { period:string; summary:{customers:number;retailers:number;suppliers:number;manufacturers:number;products:number;stores:number;active_stores:number;orders:number;gmv_inr:number;paid_order_value_inr:number;pos_collected_inr:number}; trends:Array<{bucket:string;orders:number;gmv_inr:number;new_customers:number}>; payment_status:Array<{status:string;order_count:number;amount_inr:number}>; payment_reconciliation:{pos_sales_count:number;pos_sales_total_inr:number;pos_payments_total_inr:number;pos_outstanding_inr:number;pos_overpaid_inr:number;pos_sales_without_payment:number}; store_performance:Array<{store_id:string;store_name:string;retailer_name:string|null;order_count:number;gmv_inr:number}>; operational:{open_disputes:number;pending_suppliers:number;open_orders:number} };
const field = "mt-1 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#65866c]";
const tabs = ["Dashboard", "Analytics & Insights", "Product Management", "Store Management", "Suppliers Management", "Manufacturer Management", "Promotions", "KPI Management", "Dispute Management", "Feedback", "Notifications", "Settings"] as const;
type Tab = typeof tabs[number];

export default function CompanyAdminDashboard() {
  const { user, loading: authLoading } = useSupabaseAuth();
  const [tab, setTab] = useState<Tab>("Dashboard");
  const [accessState, setAccessState] = useState<"checking" | "granted" | "denied" | "error">("checking");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actuals, setActuals] = useState<KpiActual[]>([]);
  const [targets, setTargets] = useState<KpiTarget[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [snapshot, setSnapshot] = useState<AdminWorkspaceSnapshot | null>(null);
  const [dashboardAnalytics, setDashboardAnalytics] = useState<DashboardAnalytics | null>(null);
  const [dashboardPeriod, setDashboardPeriod] = useState("30d");
  const [metricKey, setMetricKey] = useState("orders.count");
  const [metricName, setMetricName] = useState("Orders");
  const [targetValue, setTargetValue] = useState("100");
  const [unit, setUnit] = useState("orders");
  const [period, setPeriod] = useState("monthly");
  const [caseStatus, setCaseStatus] = useState("under_review");
  const [casePriority, setCasePriority] = useState("normal");
  const [resolution, setResolution] = useState("");
  const [selectedCase, setSelectedCase] = useState("");
  const [caseSearch, setCaseSearch] = useState("");
  const [auditSearch, setAuditSearch] = useState("");

  useEffect(() => {
    let active = true;
    if (!user) {
      setAccessState("checking");
      return () => { active = false; };
    }

    setAccessState("checking");
    void (async () => {
      const { data, error: grantError } = await getSupabaseClient().rpc("get_lokli_company_admin_grant");
      if (!active) return;
      if (grantError) {
        setError("Could not verify Company Admin permissions. Dashboard data has not been loaded.");
        setAccessState("error");
        return;
      }
      setAccessState(data ? "granted" : "denied");
    })().catch(() => {
      if (!active) return;
      setError("Could not verify Company Admin permissions. Dashboard data has not been loaded.");
      setAccessState("error");
    });

    return () => { active = false; };
  }, [user?.id]);

  const refresh = useCallback(async () => {
    if (!user || accessState !== "granted") return;
    setLoading(true); setError("");
    const db = getSupabaseClient();
    const calls = await Promise.all([
      db.rpc("get_lokli_company_kpi_actuals"),
      db.rpc("list_lokli_company_kpi_targets"),
      db.rpc("list_lokli_company_admin_staff"),
      db.rpc("list_lokli_company_admin_audit_events", { p_limit: 50 }),
      db.rpc("list_lokli_platform_disputes", { p_status: null, p_limit: 100 }),
      db.rpc("get_lokli_company_admin_workspace_snapshot"),
      db.rpc("get_lokli_company_admin_dashboard_analytics", { p_period: dashboardPeriod }),
    ]);
    const failures = calls.filter(x => x.error).map(x => x.error?.message ?? "Unknown error");
    if (calls[0].data) setActuals(calls[0].data as KpiActual[]);
    if (calls[1].data) setTargets(calls[1].data as KpiTarget[]);
    if (calls[2].data) setStaff(calls[2].data as Staff[]);
    if (calls[3].data) setAudit(calls[3].data as Audit[]);
    if (calls[4].data) setCases(calls[4].data as CaseRow[]);
    if (calls[5].data) setSnapshot(calls[5].data as AdminWorkspaceSnapshot);
    if (calls[6].data) setDashboardAnalytics(calls[6].data as DashboardAnalytics);
    if (failures.length) setError(failures.join(" · "));
    setLoading(false);
  }, [user, accessState, dashboardPeriod]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function saveTarget(event: React.FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    const { error: rpcError } = await getSupabaseClient().rpc("upsert_lokli_company_kpi_target", {
      p_metric_key: metricKey.trim(), p_display_name: metricName.trim(), p_description: "",
      p_target_value: Number(targetValue), p_unit: unit.trim(), p_period: period, p_is_active: true,
    });
    if (rpcError) { setError(rpcError.message); return; }
    setNotice("KPI target saved."); await refresh();
  }

  async function updateCase(event: React.FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    if (!selectedCase) return;
    const { error: rpcError } = await getSupabaseClient().rpc("admin_update_lokli_platform_dispute", {
      p_dispute_id: selectedCase, p_status: caseStatus, p_priority: casePriority,
      p_assigned_admin_user_id: user?.id ?? null, p_resolution_note: resolution,
      p_internal_note: null,
    });
    if (rpcError) { setError(rpcError.message); return; }
    setNotice("Dispute case updated and audit logged."); setResolution(""); await refresh();
  }

  if (authLoading) return <main className="grid min-h-screen place-items-center bg-[#f7f8f2] text-sm text-[#526258]">Checking your Lokli session…</main>;
  if (!user) return <main className="min-h-screen bg-[#f7f8f2] p-8 text-[#203e31]"><div className="mx-auto max-w-xl rounded-2xl bg-white p-6"><h1 className="text-2xl font-semibold">Company Admin sign-in required</h1><p className="mt-2 text-sm text-[#617267]">Sign in with the verified company owner or an authorized Company Admin account.</p><Link href="/auth?next=/company-admin" className="mt-4 inline-flex rounded-full bg-[#244b36] px-5 py-2.5 text-sm font-semibold text-white">Sign in</Link></div></main>;
  if (accessState === "checking") return <main className="grid min-h-screen place-items-center bg-[#f7f8f2] text-sm text-[#526258]">Verifying Company Admin permissions…</main>;
  if (accessState === "denied") return <main className="min-h-screen bg-[#f7f8f2] p-8 text-[#203e31]"><div className="mx-auto max-w-xl rounded-2xl bg-white p-6"><h1 className="text-2xl font-semibold">Company Admin access not assigned</h1><p className="mt-2 text-sm text-[#617267]">This signed-in account does not have an active Company Admin grant. No Admin dashboard data has been loaded.</p><Link href="/" className="mt-4 inline-flex rounded-full bg-[#244b36] px-5 py-2.5 text-sm font-semibold text-white">Return to Lokli</Link></div></main>;
  if (accessState === "error") return <main className="min-h-screen bg-[#f7f8f2] p-8 text-[#203e31]"><div className="mx-auto max-w-xl rounded-2xl bg-white p-6"><h1 className="text-2xl font-semibold">Could not verify Admin access</h1><p role="alert" className="mt-2 text-sm text-red-800">{error || "Permission verification failed. No Admin dashboard data has been loaded."}</p><button onClick={() => window.location.reload()} className="mt-4 rounded-full bg-[#244b36] px-5 py-2.5 text-sm font-semibold text-white">Retry verification</button></div></main>;

  const openCases = cases.filter(item => !["resolved", "closed"].includes(item.status));
  const filteredCases = cases.filter(item => `${item.case_number} ${item.subject} ${item.claimant_role} ${item.status}`.toLowerCase().includes(caseSearch.toLowerCase()));
  const filteredAudit = audit.filter(item => `${item.action} ${item.reason}`.toLowerCase().includes(auditSearch.toLowerCase()));
  const currentTab = tabs.find(item => item === tab) ?? "Dashboard";

  const navItems = [
    { label: "Dashboard", group: "WORKSPACE", icon: LayoutDashboard, hint: "Company-wide overview" },
    { label: "Analytics & Insights", group: "WORKSPACE", icon: Activity, hint: "Trends and performance" },
    { label: "KPI Management", group: "WORKSPACE", icon: Target, hint: "Targets and actuals" },
    { label: "Product Management", group: "MARKETPLACE", icon: FileText, hint: "Catalogue oversight", count: snapshot?.counts.products ?? 0 },
    { label: "Store Management", group: "MARKETPLACE", icon: Users, hint: "Retailer store network", count: snapshot?.counts.stores ?? 0 },
    { label: "Suppliers Management", group: "MARKETPLACE", icon: Truck, hint: "Supplier network and access", count: snapshot?.counts.suppliers ?? 0 },
    { label: "Manufacturer Management", group: "MARKETPLACE", icon: Command, hint: "Manufacturer directory", count: snapshot?.counts.manufacturers ?? 0 },
    { label: "Promotions", group: "MARKETPLACE", icon: Target, hint: "Group-buy campaigns", count: snapshot?.counts.promotions ?? 0 },
    { label: "Dispute Management", group: "TRUST & ENGAGEMENT", icon: LifeBuoy, hint: "Cases and resolutions", count: openCases.length },
    { label: "Feedback", group: "TRUST & ENGAGEMENT", icon: FileText, hint: "Marketplace feedback" },
    { label: "Notifications", group: "TRUST & ENGAGEMENT", icon: RefreshCw, hint: "Actionable alerts", count: snapshot?.alerts.length ?? 0 },
    { label: "Settings", group: "GOVERNANCE", icon: ShieldEllipsis, hint: "Staff, audit and controls", count: staff.length },
  ];

  return <main className="min-h-screen bg-[#f3f5f2] text-[#172b22]">
    <div className="flex min-h-screen">
      <aside className="hidden w-[264px] shrink-0 flex-col border-r border-[#e3e9e2] bg-[#fbfcfa] px-4 py-5 lg:flex">
        <div className="flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#183d2b] text-white shadow-sm"><Command className="h-5 w-5"/></div>
          <div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#6b8171]">LOKLI</p><p className="text-sm font-bold tracking-tight">Control Centre</p></div>
        </div>
        <div className="mt-8 rounded-2xl border border-[#e5ebe4] bg-white p-3">
          <div className="flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[.13em] text-[#7b8b7e]">Environment</span><span className="inline-flex items-center gap-1.5 rounded-full bg-[#edf6ee] px-2 py-1 text-[9px] font-bold text-[#2d7147]"><span className="h-1.5 w-1.5 rounded-full bg-[#3d9b5d]"/> DEV TEST</span></div>
          <p className="mt-2 text-xs font-semibold">Lokli Development</p><p className="mt-1 text-[10px] text-[#8a978c]">Preview workspace · isolated data</p>
        </div>
        <nav className="mt-7 flex-1 space-y-6">
          {["WORKSPACE","MARKETPLACE","TRUST & ENGAGEMENT","GOVERNANCE"].map(group=><div key={group}>
            <p className="px-3 text-[9px] font-bold tracking-[.16em] text-[#9aa69c]">{group}</p>
            <div className="mt-2 space-y-1">{navItems.filter(item=>item.group===group).map(item=>{const Icon=item.icon;return <button key={item.label} onClick={()=>setTab(item.label as Tab)} className={tab===item.label?"group flex w-full items-center gap-3 rounded-xl bg-[#eaf1e9] px-3 py-3 text-left text-[#1f5637]":"group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[#6d7c70] hover:bg-[#f0f4ef]"}><Icon className="h-4 w-4 shrink-0"/><span className="min-w-0 flex-1"><span className="block text-xs font-semibold">{item.label}</span><span className="mt-0.5 block text-[9px] text-[#9aa69c]">{item.hint}</span></span>{typeof item.count==="number"&&item.count>0?<span className="rounded-full bg-white px-2 py-1 text-[9px] font-bold text-[#647568]">{item.count}</span>:null}</button>})}</div>
          </div>)}
        </nav>
        <div className="rounded-2xl bg-[#173b2a] p-4 text-white">
          <div className="flex items-center gap-2 text-[#b9d5c1]"><ShieldCheck className="h-4 w-4"/><span className="text-[10px] font-bold uppercase tracking-[.12em]">Secure workspace</span></div>
          <p className="mt-2 text-xs font-semibold">Admin access verified</p><p className="mt-1 text-[10px] leading-4 text-[#c3d5c8]">Sensitive actions are permission checked and audit logged.</p>
        </div>
      </aside>

      <section className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-[#e4eae3] bg-white/95 px-4 py-3 backdrop-blur sm:px-7">
          <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 lg:hidden"><div className="grid h-9 w-9 place-items-center rounded-xl bg-[#183d2b] text-white"><Command className="h-4 w-4"/></div><div><p className="text-xs font-bold">Lokli Control Centre</p><p className="text-[9px] text-[#87948a]">Company Admin</p></div></div>
            <div className="hidden items-center gap-2 text-xs text-[#87948a] lg:flex"><span>Company</span><span>/</span><span className="font-semibold text-[#314a39]">{currentTab}</span></div>
            <div className="ml-auto flex items-center gap-2 sm:gap-3">
              <span className="hidden rounded-full border border-[#e4eae3] px-3 py-2 text-[10px] font-semibold text-[#6e7d70] sm:inline-flex">Development environment</span>
              <button onClick={()=>void refresh()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-[#dfe7df] bg-white px-3 py-2.5 text-xs font-semibold text-[#405d48] hover:bg-[#f7faf6]"><RefreshCw className={loading?"h-3.5 w-3.5 animate-spin":"h-3.5 w-3.5"}/><span className="hidden sm:inline">Refresh data</span></button>
              <div className="hidden h-9 w-9 place-items-center rounded-full bg-[#e7eee5] text-xs font-bold text-[#31583c] sm:grid">{(user.email ?? "A").slice(0,1).toUpperCase()}</div>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-7 sm:py-8">
          <div className="mb-5 flex gap-2 overflow-x-auto pb-1 lg:hidden">{navItems.map(item=><button key={item.label} onClick={()=>setTab(item.label as Tab)} className={tab===item.label?"shrink-0 rounded-full bg-[#1d4932] px-4 py-2 text-[11px] font-semibold text-white":"shrink-0 rounded-full border border-[#dce5dc] bg-white px-4 py-2 text-[11px] font-semibold text-[#637366]"}>{item.label}</button>)}</div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-[#6e8a73]"><span className="h-1.5 w-1.5 rounded-full bg-[#459b60]"/> LOKLI · COMPANY OPERATIONS</div><h1 className="mt-2 text-3xl font-semibold tracking-[-.055em] text-[#183426] sm:text-[36px]">{tab==="Dashboard"?"Good day. Here’s your Lokli platform pulse.":tab==="Analytics & Insights"?"Analytics & business insights":tab==="Product Management"?"Product catalogue oversight":tab==="Store Management"?"Retail network management":tab==="Suppliers Management"?"Supplier network management":tab==="Manufacturer Management"?"Manufacturer ecosystem":tab==="Promotions"?"Marketplace promotions":tab==="KPI Management"?"Performance management":tab==="Dispute Management"?"Trust & dispute operations":tab==="Feedback"?"Voice of the marketplace":tab==="Notifications"?"Action centre":"Company settings & governance"}</h1><p className="mt-2 max-w-2xl text-sm text-[#7b897e]">{tab==="Dashboard"?"One company-wide view across local marts, suppliers, catalogue health and platform operations.":tab==="Analytics & Insights"?"Read current connected metrics and identify operational areas that need attention.":tab==="Product Management"?"Review the shared product catalogue and SKU coverage without duplicating retailer-owned inventory.":tab==="Store Management"?"Monitor retailer organisations and their active store locations.":tab==="Suppliers Management"?"Manage the shared supplier network and supplier workspace credentials.":tab==="Manufacturer Management"?"Review manufacturer organisations and connect their ecosystem to retailer supplier workflows.":tab==="Promotions"?"Monitor retailer and supplier group-buy campaigns in one place.":tab==="KPI Management"?"Set measurable operating goals and review actual performance against targets.":tab==="Dispute Management"?"Review escalations, prioritise cases and record accountable resolutions.":tab==="Feedback"?"A central destination for customer, retailer and supplier feedback.":tab==="Notifications"?"Review actionable platform alerts generated from live operational records.":"Manage company staff access, audit history and Admin account settings."}</p></div>
            <div className="text-right"><p className="text-[9px] font-bold uppercase tracking-[.14em] text-[#9aa69c]">Signed in as</p><p className="mt-1 max-w-[240px] truncate text-xs font-semibold text-[#435a49]">{user.email}</p><p className="mt-1 text-[10px] text-[#8b978d]">Company Super Admin · Dev test mode</p></div>
          </div>

          {error && <div role="alert" className="mt-5 flex items-start gap-3 rounded-2xl border border-[#f1d4d0] bg-[#fff8f6] p-4 text-sm text-[#9a3d32]"><LifeBuoy className="mt-0.5 h-4 w-4 shrink-0"/><span>{error}</span></div>}
          {notice && <div role="status" className="mt-5 flex items-start gap-3 rounded-2xl border border-[#dce9dc] bg-[#f2f8f1] p-4 text-sm text-[#315e45]"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0"/><span>{notice}</span></div>}

          {tab==="Dashboard" && <div className="mt-7 space-y-6">
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
              <article className="rounded-2xl bg-[#183d2b] p-5 text-white shadow-sm"><div className="flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[.13em] text-[#bdd1c2]">Open escalations</span><LifeBuoy className="h-4 w-4 text-[#b9d5c1]"/></div><p className="mt-4 text-3xl font-semibold tracking-tight">{openCases.length.toLocaleString("en-IN")}</p><p className="mt-2 text-[10px] text-[#c0d2c5]">Cases requiring operational attention</p></article>
              <article className="rounded-2xl border border-[#e3eae2] bg-white p-5"><div className="flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[.13em] text-[#819084]">Products</span><FileText className="h-4 w-4 text-[#6c8a71]"/></div><p className="mt-4 text-3xl font-semibold tracking-tight text-[#1c3828]">{snapshot?.counts.products??"—"}</p><p className="mt-2 text-[10px] text-[#8a978c]">Shared catalogue products</p></article>
              <article className="rounded-2xl border border-[#e3eae2] bg-white p-5"><div className="flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[.13em] text-[#819084]">Stores</span><Users className="h-4 w-4 text-[#6c8a71]"/></div><p className="mt-4 text-3xl font-semibold tracking-tight text-[#1c3828]">{snapshot?.counts.stores??"—"}</p><p className="mt-2 text-[10px] text-[#8a978c]">Onboarded retailer stores</p></article>
              <article className="rounded-2xl border border-[#e3eae2] bg-white p-5"><div className="flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[.13em] text-[#819084]">Suppliers</span><Truck className="h-4 w-4 text-[#6c8a71]"/></div><p className="mt-4 text-3xl font-semibold tracking-tight text-[#1c3828]">{snapshot?.counts.suppliers??"—"}</p><p className="mt-2 text-[10px] text-[#8a978c]">Connected supplier organisations</p></article>
            </div>

            <section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7e9181]">Live marketplace intelligence</p><h2 className="mt-1 text-lg font-semibold tracking-tight">Business performance & growth</h2><p className="mt-1 text-[10px] text-[#87948a]">Live Supabase records · GMV is gross sales value, not Lokli platform revenue.</p></div>
                <select aria-label="Dashboard reporting period" value={dashboardPeriod} onChange={e=>setDashboardPeriod(e.target.value)} className="rounded-xl border border-[#dce5dc] bg-white px-3 py-2 text-xs font-semibold text-[#405d48]"><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option><option value="12w">Last 12 weeks</option><option value="12m">Last 12 months</option></select>
              </div>
              {dashboardAnalytics ? <>
                <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    ["Customers",dashboardAnalytics.summary.customers.toLocaleString("en-IN"),"Registered customer accounts"],
                    ["Retailers",dashboardAnalytics.summary.retailers.toLocaleString("en-IN"),"Retailer organisations"],
                    ["Manufacturers",dashboardAnalytics.summary.manufacturers.toLocaleString("en-IN"),"Manufacturer organisations"],
                    ["Orders",dashboardAnalytics.summary.orders.toLocaleString("en-IN"),"Selected reporting period"],
                    ["GMV","₹"+dashboardAnalytics.summary.gmv_inr.toLocaleString("en-IN",{maximumFractionDigits:2}),"Gross merchandise value"],
                    ["Paid order value","₹"+dashboardAnalytics.summary.paid_order_value_inr.toLocaleString("en-IN",{maximumFractionDigits:2}),"Orders marked paid / captured"],
                    ["POS collections","₹"+dashboardAnalytics.summary.pos_collected_inr.toLocaleString("en-IN",{maximumFractionDigits:2}),"Recorded POS payments"],
                    ["Active stores",dashboardAnalytics.summary.active_stores.toLocaleString("en-IN")+" / "+dashboardAnalytics.summary.stores.toLocaleString("en-IN"),"Active / total stores"]
                  ].map(([label,value,hint])=><article key={label} className="rounded-xl border border-[#e8eee6] bg-[#fbfdfb] p-4"><p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#839187]">{label}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-[#1d4932]">{value}</p><p className="mt-1 text-[10px] text-[#94a095]">{hint}</p></article>)}
                </div>
                <div className="mt-5 grid gap-4 2xl:grid-cols-2">
                  <section className="rounded-xl border border-[#e8eee6] p-4"><h3 className="text-sm font-semibold">Orders & GMV trend</h3><p className="mt-1 text-[10px] text-[#87948a]">Daily for 7/30/90 days; monthly for 12 months.</p>
                    <div className="mt-4 space-y-3">{dashboardAnalytics.trends.map(point=>{const max=Math.max(1,...dashboardAnalytics.trends.map(x=>x.gmv_inr));return <div key={point.bucket} className="grid grid-cols-[64px_1fr_75px] items-center gap-2"><span className="text-[9px] text-[#87948a]">{new Date(point.bucket).toLocaleDateString("en-IN",{day:"2-digit",month:"short"})}</span><div className="h-3 overflow-hidden rounded-full bg-[#edf2ec]"><div className="h-full rounded-full bg-[#4d8b61]" style={{width:(point.gmv_inr/max*100)+"%"}}/></div><span className="text-right text-[9px] font-semibold tabular-nums text-[#526b58]">₹{Math.round(point.gmv_inr).toLocaleString("en-IN")}</span></div>})}</div>
                  </section>
                  <section className="rounded-xl border border-[#e8eee6] p-4"><h3 className="text-sm font-semibold">Customer growth</h3><p className="mt-1 text-[10px] text-[#87948a]">New customer accounts created in each period bucket.</p>
                    <div className="mt-4 flex h-36 items-end gap-1 border-b border-[#edf1ec] pb-1">{dashboardAnalytics.trends.map(point=>{const max=Math.max(1,...dashboardAnalytics.trends.map(x=>x.new_customers));return <div key={point.bucket} title={new Date(point.bucket).toLocaleDateString("en-IN")+": "+point.new_customers+" new customers"} className="min-w-0 flex-1 rounded-t bg-[#83a96f]" style={{height:Math.max(2,point.new_customers/max*100)+"%"}}/>})}</div>
                    <p className="mt-2 text-[10px] text-[#87948a]">New customers in selected period: <strong className="text-[#315e45]">{dashboardAnalytics.trends.reduce((n,p)=>n+p.new_customers,0).toLocaleString("en-IN")}</strong></p>
                  </section>
                </div>
                <div className="mt-4 grid gap-4 2xl:grid-cols-2">
                  <section className="rounded-xl border border-[#e8eee6] p-4"><h3 className="text-sm font-semibold">Order payment status</h3><div className="mt-3 space-y-3">{dashboardAnalytics.payment_status.map(item=><div key={item.status} className="flex items-center justify-between gap-3 border-b border-[#f0f3ef] pb-2"><span className="text-xs capitalize text-[#53665a]">{item.status.replaceAll("_"," ")}</span><span className="text-right text-xs font-semibold tabular-nums">{item.order_count.toLocaleString("en-IN")} · ₹{item.amount_inr.toLocaleString("en-IN",{maximumFractionDigits:2})}</span></div>)}{dashboardAnalytics.payment_status.length===0?<p className="text-xs text-[#87948a]">No order payment records in this period.</p>:null}</div></section>
                  <section className="rounded-xl border border-[#e8eee6] p-4"><h3 className="text-sm font-semibold">POS payment reconciliation</h3><p className="mt-1 text-[10px] text-[#87948a]">Standalone POS sales compared with recorded POS payment entries.</p><div className="mt-3 grid grid-cols-2 gap-3">{[["POS sales",dashboardAnalytics.payment_reconciliation.pos_sales_total_inr],["Payments recorded",dashboardAnalytics.payment_reconciliation.pos_payments_total_inr],["Outstanding",dashboardAnalytics.payment_reconciliation.pos_outstanding_inr],["Overpaid",dashboardAnalytics.payment_reconciliation.pos_overpaid_inr]].map(([label,value])=><div key={String(label)} className="rounded-lg bg-[#f7faf6] p-3"><p className="text-[9px] uppercase tracking-wide text-[#87948a]">{label}</p><p className="mt-1 text-sm font-semibold text-[#315e45]">₹{Number(value).toLocaleString("en-IN",{maximumFractionDigits:2})}</p></div>)}</div><p className="mt-3 text-[10px] text-[#87948a]">{dashboardAnalytics.payment_reconciliation.pos_sales_count} standalone POS sales · {dashboardAnalytics.payment_reconciliation.pos_sales_without_payment} sales without recorded payment</p></section><section className="rounded-xl border border-[#e8eee6] p-4"><h3 className="text-sm font-semibold">Top retailer / store performance</h3><div className="mt-3 space-y-3">{dashboardAnalytics.store_performance.map(store=><div key={store.store_id} className="flex items-center justify-between gap-3 border-b border-[#f0f3ef] pb-2"><div className="min-w-0"><p className="truncate text-xs font-semibold">{store.store_name}</p><p className="truncate text-[10px] text-[#87948a]">{store.retailer_name??"Retailer"} · {store.order_count} orders</p></div><strong className="shrink-0 text-xs text-[#315e45]">₹{store.gmv_inr.toLocaleString("en-IN",{maximumFractionDigits:2})}</strong></div>)}{dashboardAnalytics.store_performance.length===0?<p className="text-xs text-[#87948a]">No store sales in this period.</p>:null}</div></section>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-3"><article className="rounded-xl bg-[#f6f8f5] p-4"><p className="text-[10px] uppercase tracking-wide text-[#87948a]">Open disputes</p><p className="mt-1 text-xl font-semibold">{dashboardAnalytics.operational.open_disputes}</p></article><article className="rounded-xl bg-[#f6f8f5] p-4"><p className="text-[10px] uppercase tracking-wide text-[#87948a]">Pending suppliers</p><p className="mt-1 text-xl font-semibold">{dashboardAnalytics.operational.pending_suppliers}</p></article><article className="rounded-xl bg-[#f6f8f5] p-4"><p className="text-[10px] uppercase tracking-wide text-[#87948a]">Open orders</p><p className="mt-1 text-xl font-semibold">{dashboardAnalytics.operational.open_orders}</p></article></div>
              </> : <p className="mt-5 rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#87948a]">Live dashboard analytics are loading or unavailable. Check the error message above and refresh.</p>}
            </section>
            <div className="grid gap-4 2xl:grid-cols-[1.35fr_.85fr]">
              <section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7e9181]">Performance overview</p><h2 className="mt-1 text-lg font-semibold tracking-tight">Platform KPI actuals</h2></div><button onClick={()=>setTab("KPI Management")} className="text-xs font-semibold text-[#356b45]">Manage targets <ArrowUpRight className="ml-1 inline h-3.5 w-3.5"/></button></div>
                {actuals.length===0?<div className="mt-5 rounded-xl bg-[#f6f8f5] p-5 text-sm text-[#839087]">No KPI actuals are currently returned by the reporting service.</div>:<div className="mt-5 grid gap-3 sm:grid-cols-2">{actuals.slice(0,6).map(item=><div key={item.metric_key} className="rounded-xl border border-[#edf1ec] p-4"><div className="flex items-start justify-between gap-2"><p className="text-xs font-semibold text-[#516354]">{item.display_name}</p><span className={item.source_status==="live"||item.source_status==="available"?"rounded-full bg-[#edf6ee] px-2 py-1 text-[9px] font-semibold text-[#3b7a4c]":"rounded-full bg-[#f3f4f1] px-2 py-1 text-[9px] font-semibold text-[#879187]"}>{item.source_status.replaceAll("_"," ")}</span></div><p className="mt-3 text-2xl font-semibold tracking-tight text-[#1d3b29]">{item.actual_value===null?"—":Number(item.actual_value).toLocaleString("en-IN")}<span className="ml-1 text-xs font-normal text-[#879187]">{item.actual_unit??""}</span></p><p className="mt-1 text-[10px] text-[#8b978d]">Target {Number(item.target_value).toLocaleString("en-IN")} {item.target_unit} · {item.period}</p>{item.actual_value!==null&&Number(item.target_value)>0?<div className="mt-3"><div className="mb-1 flex justify-between text-[9px] text-[#829087]"><span>Target progress</span><span>{Math.round(Number(item.actual_value)/Number(item.target_value)*100)}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[#edf2ec]"><div className="h-full rounded-full bg-[#4d8b61]" style={{width:Math.min(100,Math.max(0,Number(item.actual_value)/Number(item.target_value)*100))+"%"}}/></div></div>:null}</div>)}</div>}
              </section>
              <section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7e9181]">Operational focus</p><h2 className="mt-1 text-lg font-semibold tracking-tight">Needs attention</h2><div className="mt-4 space-y-3">{openCases.slice(0,4).map(item=><button key={item.id} onClick={()=>{setSelectedCase(item.id);setCaseStatus(item.status);setCasePriority(item.priority);setResolution(item.resolution_note??"");setTab("Dispute Management");}} className="flex w-full items-start gap-3 rounded-xl border border-[#edf1ec] p-3 text-left hover:bg-[#fafcf9]"><span className={item.priority==="urgent"?"mt-1 h-2 w-2 rounded-full bg-[#d15b4e]":"mt-1 h-2 w-2 rounded-full bg-[#d1a04d]"}/><span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">{item.subject}</span><span className="mt-1 block text-[10px] text-[#879187]">{item.case_number} · {item.status.replaceAll("_"," ")}</span></span><ArrowUpRight className="h-3.5 w-3.5 text-[#91a094]"/></button>)}{openCases.length===0?<div className="rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#839087]">No open cases in the current queue.</div>:null}</div><button onClick={()=>setTab("Dispute Management")} className="mt-4 text-xs font-semibold text-[#356b45]">Open case management <ArrowUpRight className="ml-1 inline h-3.5 w-3.5"/></button></section>
            </div>
            <section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex items-center justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7e9181]">Governance</p><h2 className="mt-1 text-lg font-semibold">Recent administrative activity</h2></div><button onClick={()=>setTab("Settings")} className="text-xs font-semibold text-[#356b45]">View audit trail <ArrowUpRight className="ml-1 inline h-3.5 w-3.5"/></button></div><div className="mt-4 divide-y divide-[#eef2ed]">{audit.slice(0,5).map(item=><div key={item.id} className="flex flex-wrap items-center gap-3 py-3"><div className="grid h-8 w-8 place-items-center rounded-lg bg-[#f0f4ef] text-[#66836d]"><FileText className="h-4 w-4"/></div><div className="min-w-0 flex-1"><p className="text-xs font-semibold text-[#425648]">{item.action}</p><p className="mt-1 truncate text-[10px] text-[#8b978d]">{item.reason}</p></div><span className="text-[10px] text-[#98a39a]">{new Date(item.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})}</span></div>)}{audit.length===0?<p className="py-4 text-xs text-[#89958b]">No audit events returned yet.</p>:null}</div></section>
          </div>}

          {tab==="KPI Management" && <div className="mt-7 grid gap-4 2xl:grid-cols-[.8fr_1.2fr]"><form onSubmit={saveTarget} className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex items-center gap-2"><Target className="h-4 w-4 text-[#63846a]"/><h2 className="text-base font-semibold">Define a performance target</h2></div><p className="mt-1 text-xs text-[#87948a]">Targets are saved through the permission-checked KPI service.</p><label className="mt-5 block text-xs font-semibold">Metric key<input required value={metricKey} onChange={e=>setMetricKey(e.target.value)} className={field}/></label><label className="mt-3 block text-xs font-semibold">Display name<input required value={metricName} onChange={e=>setMetricName(e.target.value)} className={field}/></label><label className="mt-3 block text-xs font-semibold">Target value<input required type="number" min="0" step="0.01" value={targetValue} onChange={e=>setTargetValue(e.target.value)} className={field}/></label><label className="mt-3 block text-xs font-semibold">Unit<input required value={unit} onChange={e=>setUnit(e.target.value)} className={field}/></label><label className="mt-3 block text-xs font-semibold">Reporting period<select value={period} onChange={e=>setPeriod(e.target.value)} className={field}>{["daily","weekly","monthly","quarterly","yearly"].map(v=><option key={v}>{v}</option>)}</select></label><button className="mt-5 w-full rounded-xl bg-[#1d4932] px-5 py-3 text-xs font-semibold text-white hover:bg-[#285b3f]">Save KPI target</button></form><section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex items-center justify-between"><h2 className="text-base font-semibold">Configured targets</h2><span className="rounded-full bg-[#f1f5f0] px-3 py-1 text-[10px] font-semibold text-[#66806a]">{targets.length} records</span></div><div className="mt-4 space-y-2">{targets.map(t=><button key={t.id} onClick={()=>{setMetricKey(t.metric_key);setMetricName(t.display_name);setTargetValue(String(t.target_value));setUnit(t.unit);setPeriod(t.period);}} className="w-full rounded-xl border border-[#edf1ec] p-4 text-left hover:bg-[#fafcf9]"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">{t.display_name}</span><span className="text-sm font-semibold text-[#315e45]">{t.target_value.toLocaleString("en-IN")} {t.unit}</span></div><p className="mt-1 text-[10px] text-[#87948a]">{t.metric_key} · {t.period} · {t.is_active?"Active":"Inactive"}</p></button>)}{targets.length===0?<p className="rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">No KPI targets configured.</p>:null}</div></section></div>}

          {tab==="Dispute Management" && <div className="mt-7 grid gap-4 2xl:grid-cols-[1.1fr_.9fr]"><section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold">Platform case queue</h2><p className="mt-1 text-xs text-[#87948a]">{cases.length} total · {openCases.length} require attention</p></div><div className="relative w-full sm:w-64"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9aa69c]"/><input value={caseSearch} onChange={e=>setCaseSearch(e.target.value)} placeholder="Search case or subject" className="w-full rounded-xl border border-[#e1e8e0] py-2.5 pl-9 pr-3 text-xs outline-none focus:border-[#7e9a82]"/></div></div><div className="mt-4 space-y-2">{filteredCases.map(item=><button key={item.id} onClick={()=>{setSelectedCase(item.id);setCaseStatus(item.status);setCasePriority(item.priority);setResolution(item.resolution_note??"");}} className={selectedCase===item.id?"w-full rounded-xl border border-[#8cae91] bg-[#f0f6ef] p-4 text-left":"w-full rounded-xl border border-[#edf1ec] p-4 text-left hover:bg-[#fafcf9]"}><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-[10px] text-[#829086]">{item.case_number}</span><span className="text-[10px] font-semibold capitalize text-[#728174]">{item.priority} priority</span></div><p className="mt-1 text-sm font-semibold">{item.subject}</p><p className="mt-1 text-[10px] capitalize text-[#87948a]">{item.claimant_role} · {item.status.replaceAll("_"," ")}</p></button>)}{filteredCases.length===0?<p className="rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">No matching cases.</p>:null}</div></section><form onSubmit={updateCase} className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex items-center gap-2"><LifeBuoy className="h-4 w-4 text-[#63846a]"/><h2 className="text-base font-semibold">Case resolution desk</h2></div>{!selectedCase?<p className="mt-4 rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">Select a case to review and update its status.</p>:<><p className="mt-3 text-[10px] font-semibold text-[#7b8c7e]">{cases.find(item=>item.id===selectedCase)?.case_number}</p><label className="mt-4 block text-xs font-semibold">Case status<select value={caseStatus} onChange={e=>setCaseStatus(e.target.value)} className={field}>{["open","under_review","awaiting_response","resolved","closed"].map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></label><label className="mt-3 block text-xs font-semibold">Priority<select value={casePriority} onChange={e=>setCasePriority(e.target.value)} className={field}>{["low","normal","high","urgent"].map(v=><option key={v}>{v}</option>)}</select></label><label className="mt-3 block text-xs font-semibold">Resolution / case note<textarea value={resolution} onChange={e=>setResolution(e.target.value)} maxLength={2000} rows={5} className={field}/></label><button className="mt-4 w-full rounded-xl bg-[#1d4932] px-5 py-3 text-xs font-semibold text-white">Save case update</button></>}</form></div>}

          

          <CompanyAdminWorkspaceSections tab={tab} snapshot={snapshot} actuals={actuals} />

          {tab==="Settings" && <div className="mt-7"><CompanyAdminStaffAccess staff={staff} onChanged={refresh}/><div className="grid gap-4 2xl:grid-cols-[.8fr_1.2fr]"><section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex items-center gap-2"><Users className="h-4 w-4 text-[#63846a]"/><h2 className="text-base font-semibold">Company access directory</h2></div><p className="mt-1 text-xs text-[#87948a]">Current grants returned by the governance service.</p><div className="mt-4 space-y-2">{staff.map(item=><article key={item.user_id} className="rounded-xl border border-[#edf1ec] p-4"><p className="break-all text-xs font-semibold">{item.user_id}</p><div className="mt-2 flex flex-wrap gap-2"><span className="rounded-full bg-[#eef4ed] px-2.5 py-1 text-[9px] font-semibold capitalize text-[#47704e]">{item.staff_role.replaceAll("_"," ")}</span><span className="rounded-full bg-[#f4f5f2] px-2.5 py-1 text-[9px] font-semibold capitalize text-[#788579]">{item.grant_status}</span></div><p className="mt-2 text-[10px] leading-5 text-[#849087]">{item.permissions.join(" · ")||"No additional permissions"}</p></article>)}{staff.length===0?<p className="rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">No staff grants returned.</p>:null}</div></section><section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold">Immutable activity trail</h2><p className="mt-1 text-xs text-[#87948a]">Latest {audit.length} audit events</p></div><div className="relative w-full sm:w-64"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9aa69c]"/><input value={auditSearch} onChange={e=>setAuditSearch(e.target.value)} placeholder="Search activity" className="w-full rounded-xl border border-[#e1e8e0] py-2.5 pl-9 pr-3 text-xs outline-none focus:border-[#7e9a82]"/></div></div><div className="mt-4 divide-y divide-[#eef2ed]">{filteredAudit.map(item=><article key={item.id} className="flex flex-wrap items-start gap-3 py-3"><div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#f0f4ef] text-[#66836d]"><FileText className="h-4 w-4"/></div><div className="min-w-0 flex-1"><p className="text-xs font-semibold text-[#425648]">{item.action}</p><p className="mt-1 text-[10px] leading-5 text-[#8b978d]">{item.reason}</p><p className="mt-1 break-all text-[9px] text-[#a0aaa1]">Actor {item.actor_user_id}{item.target_user_id? ` · Target ${item.target_user_id}`:""}</p></div><span className="whitespace-nowrap text-[10px] text-[#98a39a]">{new Date(item.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})}</span></article>)}{filteredAudit.length===0?<p className="py-5 text-xs text-[#89958b]">No matching audit events.</p>:null}</div></section></div></div>}

          <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#e2e9e1] pt-5 text-[10px] text-[#93a095]"><span className="inline-flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5"/> Permission-checked · Audit-aware · Dev environment</span><span>Lokli Company Operations · Internal control workspace</span><Link href="/" className="inline-flex items-center gap-1 font-semibold text-[#6c806f]"><ArrowLeft className="h-3.5 w-3.5"/> Exit to Lokli</Link></footer>
        </div>
      </section>
    </div>
  </main>;
}
