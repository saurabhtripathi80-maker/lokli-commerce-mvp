import React, { lazy, useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, CheckCircle2, Command, FileText, LayoutDashboard, LifeBuoy, RefreshCw, Search, ShieldCheck, ShieldEllipsis, Target, Truck, Users, UserRoundSearch } from "lucide-react";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";
import type { AdminWorkspaceSnapshot } from "@/components/CompanyAdminWorkspaceSections";

const CompanyAdminStaffAccess = lazy(() => import("@/components/CompanyAdminStaffAccess"));
const CompanyAdminPlatformControls = lazy(() => import("@/components/CompanyAdminPlatformControls"));
const CompanyAdminKpiManagement = lazy(() => import("@/components/CompanyAdminKpiManagement"));
const CompanyAdminWorkspaceSections = lazy(() => import("@/components/CompanyAdminWorkspaceSections"));

type KpiActual = { metric_key: string; display_name: string; period: string; target_value: number; target_unit: string; actual_value: number | null; actual_unit: string | null; source_status: string };
type KpiTarget = { id: string; metric_key: string; display_name: string; description: string; target_value: number; unit: string; period: string; is_active: boolean; owner_user_id: string | null; owner_team: string | null; warning_threshold_pct: number; critical_threshold_pct: number };
type Staff = { user_id: string; staff_role: string; permissions: string[]; grant_status: string; grant_reason: string; granted_at: string; revoked_at: string | null };
type CaseRow = { id: string; case_number: string; claimant_role: string; category: string; subject: string; description: string; status: string; priority: string; assigned_admin_user_id: string | null; resolution_note: string | null; created_at: string };
type DashboardAnalytics = { generated_at:string; period:string; summary:{customers:number;retailers:number;suppliers:number;manufacturers:number;products:number;stores:number;active_stores:number;orders:number;gmv_inr:number;paid_order_value_inr:number;pos_collected_inr:number}; trends:Array<{bucket:string;orders:number;gmv_inr:number;new_customers:number}>; payment_status:Array<{status:string;order_count:number;amount_inr:number}>; payment_reconciliation:{pos_sales_count:number;pos_sales_total_inr:number;pos_payments_total_inr:number;pos_outstanding_inr:number;pos_overpaid_inr:number;pos_sales_without_payment:number}; store_performance:Array<{store_id:string;store_name:string;retailer_name:string|null;order_count:number;gmv_inr:number}>; operational:{open_disputes:number;pending_suppliers:number;open_orders:number} };
const field = "mt-1 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#65866c]";
export const companyAdminTabs = ["Dashboard & Analytics", "Product Management", "Manufacturer Management", "Supplier Management", "Retailers Management", "Customer Management", "KPI", "Promotions", "Dispute Management", "Feedback", "Notifications", "Settings"] as const;
const tabs = companyAdminTabs;
type Tab = typeof tabs[number];

export default function CompanyAdminDashboard() {
  const { user, loading: authLoading } = useSupabaseAuth();
  const [tab, setTab] = useState<Tab>("Dashboard & Analytics");
  const [accessState, setAccessState] = useState<"checking" | "granted" | "denied" | "error">("checking");
  const [accessRole, setAccessRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actuals, setActuals] = useState<KpiActual[]>([]);
  const [targets, setTargets] = useState<KpiTarget[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [snapshot, setSnapshot] = useState<AdminWorkspaceSnapshot | null>(null);
  const [dashboardAnalytics, setDashboardAnalytics] = useState<DashboardAnalytics | null>(null);
  const [dashboardPeriod, setDashboardPeriod] = useState("30d");
  const [caseStatus, setCaseStatus] = useState("under_review");
  const [casePriority, setCasePriority] = useState("normal");
  const [resolution, setResolution] = useState("");
  const [selectedCase, setSelectedCase] = useState("");
  const [caseBusy, setCaseBusy] = useState(false);
  const [caseSearch, setCaseSearch] = useState("");

  useEffect(() => {
    let active = true;
    if (!user) {
      setAccessRole(null);
      setAccessState("checking");
      return () => { active = false; };
    }

    setAccessRole(null);
    setAccessState("checking");
    void (async () => {
      const { data, error: grantError } = await getSupabaseClient().rpc("get_lokli_company_admin_grant");
      if (!active) return;
      if (grantError) {
        setError("Could not verify Company Admin permissions. Dashboard data has not been loaded.");
        setAccessRole(null);
        setAccessState("error");
        return;
      }
      setAccessRole(typeof data?.staff_role === "string" ? data.staff_role : null);
      setAccessState(data ? "granted" : "denied");
    })().catch(() => {
      if (!active) return;
      setError("Could not verify Company Admin permissions. Dashboard data has not been loaded.");
      setAccessRole(null);
      setAccessState("error");
    });

    return () => { active = false; };
  }, [user?.id]);

  const accessRoleLabel = accessRole
    ? accessRole.split("_").map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(" ")
    : "Company Admin";

  const refresh = useCallback(async () => {
    if (!user || accessState !== "granted") return;
    setLoading(true);
    setError("");
    try {
      const db = getSupabaseClient();
      const calls = await Promise.all([
        db.rpc("get_lokli_company_kpi_actuals"),
        db.rpc("list_lokli_company_kpi_targets"),
        db.rpc("list_lokli_company_admin_staff"),
        db.rpc("list_lokli_platform_disputes", { p_status: null, p_limit: 100 }),
        db.rpc("get_lokli_company_admin_workspace_snapshot"),
        db.rpc("get_lokli_company_admin_dashboard_analytics", { p_period: dashboardPeriod }),
      ]);
      const failures = calls.filter(x => x.error).map(x => x.error?.message ?? "Unknown error");
      if (calls[0].data) setActuals(calls[0].data as KpiActual[]);
      if (calls[1].data) setTargets(calls[1].data as KpiTarget[]);
      if (calls[2].data) setStaff(calls[2].data as Staff[]);
      if (calls[3].data) setCases(calls[3].data as CaseRow[]);
      if (calls[4].data) setSnapshot(calls[4].data as AdminWorkspaceSnapshot);
      if (calls[5].data) setDashboardAnalytics(calls[5].data as DashboardAnalytics);
      if (failures.length) setError(failures.join(" · "));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Company Admin data could not be refreshed. Please retry.");
    } finally {
      setLoading(false);
    }
  }, [user, accessState, dashboardPeriod]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function updateCase(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!selectedCase || caseBusy) return;
    setCaseBusy(true);
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("admin_update_lokli_platform_dispute", {
        p_dispute_id: selectedCase, p_status: caseStatus, p_priority: casePriority,
        p_assigned_admin_user_id: user?.id ?? null, p_resolution_note: resolution,
        p_internal_note: null,
      });
      if (rpcError) throw rpcError;
      setNotice("Dispute case updated and audit logged.");
      setResolution("");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dispute update failed. Please retry.");
    } finally {
      setCaseBusy(false);
    }
  }

  if (authLoading) return <main className="grid min-h-screen place-items-center bg-[#f7f8f2] text-sm text-[#526258]">Checking your Lokli session…</main>;
  if (!user) return <main className="min-h-screen bg-[#f7f8f2] p-8 text-[#203e31]"><div className="mx-auto max-w-xl rounded-2xl bg-white p-6"><h1 className="text-2xl font-semibold">Company Admin sign-in required</h1><p className="mt-2 text-sm text-[#617267]">Sign in with the verified company owner or an authorized Company Admin account.</p><Link href="/auth?next=/company-admin" className="mt-4 inline-flex rounded-full bg-[#244b36] px-5 py-2.5 text-sm font-semibold text-white">Sign in</Link></div></main>;
  if (accessState === "checking") return <main className="grid min-h-screen place-items-center bg-[#f7f8f2] text-sm text-[#526258]">Verifying Company Admin permissions…</main>;
  if (accessState === "denied") return <main className="min-h-screen bg-[#f7f8f2] p-8 text-[#203e31]"><div className="mx-auto max-w-xl rounded-2xl bg-white p-6"><h1 className="text-2xl font-semibold">Company Admin access not assigned</h1><p className="mt-2 text-sm text-[#617267]">This signed-in account does not have an active Company Admin grant. No Admin dashboard data has been loaded.</p><Link href="/" className="mt-4 inline-flex rounded-full bg-[#244b36] px-5 py-2.5 text-sm font-semibold text-white">Return to Lokli</Link></div></main>;
  if (accessState === "error") return <main className="min-h-screen bg-[#f7f8f2] p-8 text-[#203e31]"><div className="mx-auto max-w-xl rounded-2xl bg-white p-6"><h1 className="text-2xl font-semibold">Could not verify Admin access</h1><p role="alert" className="mt-2 text-sm text-red-800">{error || "Permission verification failed. No Admin dashboard data has been loaded."}</p><button onClick={() => window.location.reload()} className="mt-4 rounded-full bg-[#244b36] px-5 py-2.5 text-sm font-semibold text-white">Retry verification</button></div></main>;

  const openCases = cases.filter(item => !["resolved", "closed"].includes(item.status));
  const filteredCases = cases.filter(item => `${item.case_number} ${item.subject} ${item.claimant_role} ${item.status}`.toLowerCase().includes(caseSearch.toLowerCase()));
  const currentTab = tabs.find(item => item === tab) ?? "Dashboard & Analytics";

  const navToneClasses: Record<string, { icon: string; active: string; count: string }> = {
    emerald: { icon: "bg-emerald-100 text-emerald-700", active: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200", count: "bg-emerald-100 text-emerald-800" },
    blue: { icon: "bg-blue-100 text-blue-700", active: "bg-blue-50 text-blue-800 ring-1 ring-blue-200", count: "bg-blue-100 text-blue-800" },
    violet: { icon: "bg-violet-100 text-violet-700", active: "bg-violet-50 text-violet-800 ring-1 ring-violet-200", count: "bg-violet-100 text-violet-800" },
    teal: { icon: "bg-teal-100 text-teal-700", active: "bg-teal-50 text-teal-800 ring-1 ring-teal-200", count: "bg-teal-100 text-teal-800" },
    amber: { icon: "bg-amber-100 text-amber-700", active: "bg-amber-50 text-amber-800 ring-1 ring-amber-200", count: "bg-amber-100 text-amber-800" },
    pink: { icon: "bg-pink-100 text-pink-700", active: "bg-pink-50 text-pink-800 ring-1 ring-pink-200", count: "bg-pink-100 text-pink-800" },
    orange: { icon: "bg-orange-100 text-orange-700", active: "bg-orange-50 text-orange-800 ring-1 ring-orange-200", count: "bg-orange-100 text-orange-800" },
    rose: { icon: "bg-rose-100 text-rose-700", active: "bg-rose-50 text-rose-800 ring-1 ring-rose-200", count: "bg-rose-100 text-rose-800" },
    cyan: { icon: "bg-cyan-100 text-cyan-700", active: "bg-cyan-50 text-cyan-800 ring-1 ring-cyan-200", count: "bg-cyan-100 text-cyan-800" },
    indigo: { icon: "bg-indigo-100 text-indigo-700", active: "bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200", count: "bg-indigo-100 text-indigo-800" },
    slate: { icon: "bg-slate-100 text-slate-700", active: "bg-slate-100 text-slate-800 ring-1 ring-slate-200", count: "bg-slate-100 text-slate-800" },
  };
  const navItems = [
    { label: "Dashboard & Analytics", group: "WORKSPACE", icon: LayoutDashboard, hint: "Company pulse, trends and performance", tone: "emerald" },
    { label: "Product Management", group: "WORKSPACE", icon: FileText, hint: "Catalogue oversight", count: snapshot?.counts.products ?? 0, tone: "orange" },
    { label: "Manufacturer Management", group: "WORKSPACE", icon: Command, hint: "Manufacturer directory", count: snapshot?.counts.manufacturers ?? 0, tone: "blue" },
    { label: "Supplier Management", group: "WORKSPACE", icon: Truck, hint: "Supplier onboarding, accounts and network", count: snapshot?.counts.suppliers ?? 0, tone: "violet" },
    { label: "Retailers Management", group: "WORKSPACE", icon: Users, hint: "Retailer organisations and stores", count: snapshot?.counts.stores ?? 0, tone: "teal" },
    { label: "Customer Management", group: "WORKSPACE", icon: UserRoundSearch, hint: "Customer growth, retention and demand", count: dashboardAnalytics?.summary.customers ?? 0, tone: "cyan" },
    { label: "KPI", group: "WORKSPACE", icon: Target, hint: "Targets and actuals", tone: "amber" },
    { label: "Promotions", group: "WORKSPACE", icon: Target, hint: "Lokli platform campaigns", count: snapshot?.counts.promotions ?? 0, tone: "pink" },

    { label: "Dispute Management", group: "TRUST & ENGAGEMENT", icon: LifeBuoy, hint: "Cases and resolutions", count: openCases.length, tone: "rose" },
    { label: "Feedback", group: "TRUST & ENGAGEMENT", icon: FileText, hint: "Marketplace feedback", tone: "cyan" },
    { label: "Notifications", group: "TRUST & ENGAGEMENT", icon: RefreshCw, hint: "Actionable alerts", count: snapshot?.alerts.length ?? 0, tone: "indigo" },
    { label: "Settings", group: "GOVERNANCE", icon: ShieldEllipsis, hint: "Staff, audit and controls", count: staff.length, tone: "slate" },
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
            <div className="mt-2 space-y-1">{navItems.filter(item=>item.group===group).map(item=>{const Icon=item.icon;return <button key={item.label} onClick={()=>setTab(item.label as Tab)} className={(tab===item.label?"group flex items-center gap-3 rounded-xl px-3 py-3 text-left transition "+navToneClasses[item.tone].active:"group flex items-center gap-3 rounded-xl px-3 py-3 text-left text-[#647568] transition hover:bg-[#f6f8f5]")}><span className={"grid h-8 w-8 shrink-0 place-items-center rounded-xl "+navToneClasses[item.tone].icon}><Icon className="h-4 w-4"/></span><span className="min-w-0 flex-1"><span className="block text-xs font-semibold">{item.label}</span><span className="mt-0.5 block text-[9px] text-[#8b988d]">{item.hint}</span></span>{typeof item.count==="number"&&item.count>0?<span className={"rounded-full px-2 py-1 text-[9px] font-bold "+navToneClasses[item.tone].count}>{item.count}</span>:null}</button>})}</div>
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
          <div className="mb-5 flex gap-2 overflow-x-auto pb-1 lg:hidden">{navItems.map(item=><button key={item.label} onClick={()=>setTab(item.label as Tab)} className={"shrink-0 rounded-full border px-4 py-2 text-[11px] font-semibold transition "+(tab===item.label?navToneClasses[item.tone].active:"border-[#dce5dc] bg-white text-[#637366] hover:bg-[#f6f8f5]")}>{item.label}</button>)}</div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-[#6e8a73]"><span className="h-1.5 w-1.5 rounded-full bg-[#459b60]"/> LOKLI · COMPANY OPERATIONS</div><h1 className="mt-2 text-3xl font-semibold tracking-[-.055em] text-[#183426] sm:text-[36px]">{tab==="Dashboard & Analytics"?"Platform dashboard & analytics":tab==="Product Management"?"Product catalogue oversight":tab==="Retailers Management"?"Retailer network management":tab==="Customer Management"?"Customer relationship management":tab==="Supplier Management"?"Supplier network management":tab==="Manufacturer Management"?"Manufacturer ecosystem":tab==="Promotions"?"Marketplace promotions":tab==="KPI"?"Performance management":tab==="Dispute Management"?"Trust & dispute operations":tab==="Feedback"?"Voice of the marketplace":tab==="Notifications"?"Action centre":"Company settings & governance"}</h1><p className="mt-2 max-w-2xl text-sm text-[#7b897e]">{tab==="Dashboard & Analytics"?"One connected view of company performance, live operational metrics, trends and growth insights.":tab==="Product Management"?"Review the shared product catalogue and SKU coverage without duplicating retailer-owned inventory.":tab==="Retailers Management"?"Manage retailer organisations, store locations, ownership, onboarding and operating status.":tab==="Customer Management"?"Monitor customer growth, repeat engagement and geographic demand across the Lokli marketplace.":tab==="Supplier Management"?"Manage the shared supplier network and supplier workspace credentials.":tab==="Manufacturer Management"?"Review manufacturer organisations and connect their ecosystem to retailer supplier workflows.":tab==="Promotions"?"Monitor retailer and supplier group-buy campaigns in one place.":tab==="KPI"?"Set measurable operating goals and review actual performance against targets.":tab==="Dispute Management"?"Review escalations, prioritise cases and record accountable resolutions.":tab==="Feedback"?"A central destination for customer, retailer and supplier feedback.":tab==="Notifications"?"Review actionable platform alerts generated from live operational records.":"Manage company staff access, audit history and Admin account settings."}</p></div>
            <div className="text-right"><p className="text-[9px] font-bold uppercase tracking-[.14em] text-[#9aa69c]">Signed in as</p><p className="mt-1 max-w-[240px] truncate text-xs font-semibold text-[#435a49]">{user.email}</p><p className="mt-1 text-[10px] text-[#8b978d]">{accessRoleLabel} · Development environment</p></div>
          </div>

          {error && <div role="alert" className="mt-5 flex items-start gap-3 rounded-2xl border border-[#f1d4d0] bg-[#fff8f6] p-4 text-sm text-[#9a3d32]"><LifeBuoy className="mt-0.5 h-4 w-4 shrink-0"/><span>{error}</span></div>}
          {notice && <div role="status" className="mt-5 flex items-start gap-3 rounded-2xl border border-[#dce9dc] bg-[#f2f8f1] p-4 text-sm text-[#315e45]"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0"/><span>{notice}</span></div>}

          {tab==="KPI" && <CompanyAdminKpiManagement targets={targets} actuals={actuals} staff={staff} onSaved={refresh}/>}

          {tab==="Dispute Management" && <div className="mt-7 grid gap-4 2xl:grid-cols-[1.1fr_.9fr]"><section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold">Platform case queue</h2><p className="mt-1 text-xs text-[#87948a]">{cases.length} total · {openCases.length} require attention</p></div><div className="relative w-full sm:w-64"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9aa69c]"/><input value={caseSearch} onChange={e=>setCaseSearch(e.target.value)} placeholder="Search case or subject" className="w-full rounded-xl border border-[#e1e8e0] py-2.5 pl-9 pr-3 text-xs outline-none focus:border-[#7e9a82]"/></div></div><div className="mt-4 space-y-2">{filteredCases.map(item=><button key={item.id} onClick={()=>{setSelectedCase(item.id);setCaseStatus(item.status);setCasePriority(item.priority);setResolution(item.resolution_note??"");}} className={selectedCase===item.id?"w-full rounded-xl border border-[#8cae91] bg-[#f0f6ef] p-4 text-left":"w-full rounded-xl border border-[#edf1ec] p-4 text-left hover:bg-[#fafcf9]"}><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-[10px] text-[#829086]">{item.case_number}</span><span className="text-[10px] font-semibold capitalize text-[#728174]">{item.priority} priority</span></div><p className="mt-1 text-sm font-semibold">{item.subject}</p><p className="mt-1 text-[10px] capitalize text-[#87948a]">{item.claimant_role} · {item.status.replaceAll("_"," ")}</p></button>)}{filteredCases.length===0?<p className="rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">No matching cases.</p>:null}</div></section><form onSubmit={updateCase} className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex items-center gap-2"><LifeBuoy className="h-4 w-4 text-[#63846a]"/><h2 className="text-base font-semibold">Case resolution desk</h2></div>{!selectedCase?<p className="mt-4 rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">Select a case to review and update its status.</p>:<><p className="mt-3 text-[10px] font-semibold text-[#7b8c7e]">{cases.find(item=>item.id===selectedCase)?.case_number}</p><label className="mt-4 block text-xs font-semibold">Case status<select value={caseStatus} onChange={e=>setCaseStatus(e.target.value)} className={field}>{["open","under_review","awaiting_response","resolved","closed"].map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></label><label className="mt-3 block text-xs font-semibold">Priority<select value={casePriority} onChange={e=>setCasePriority(e.target.value)} className={field}>{["low","normal","high","urgent"].map(v=><option key={v}>{v}</option>)}</select></label><label className="mt-3 block text-xs font-semibold">Resolution / case note<textarea value={resolution} onChange={e=>setResolution(e.target.value)} maxLength={2000} rows={5} className={field}/></label><button disabled={caseBusy || !selectedCase} className="mt-4 w-full rounded-xl bg-[#1d4932] px-5 py-3 text-xs font-semibold text-white disabled:opacity-50">{caseBusy ? "Saving…" : "Save case update"}</button></>}</form></div>}

          

          <CompanyAdminWorkspaceSections tab={tab} snapshot={snapshot} actuals={actuals} dashboardAnalytics={dashboardAnalytics} dashboardPeriod={dashboardPeriod} onDashboardPeriodChange={setDashboardPeriod} onNavigate={(destination)=>setTab(destination as Tab)} />

          {tab==="Settings" && <div className="mt-7"><CompanyAdminStaffAccess staff={staff} onChanged={refresh}/><CompanyAdminPlatformControls/></div>}

          <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#e2e9e1] pt-5 text-[10px] text-[#93a095]"><span className="inline-flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5"/> Permission-checked · Audit-aware · Dev environment</span><span>Lokli Company Operations · Internal control workspace</span><Link href="/" className="inline-flex items-center gap-1 font-semibold text-[#6c806f]"><ArrowLeft className="h-3.5 w-3.5"/> Exit to Lokli</Link></footer>
        </div>
      </section>
    </div>
  </main>;
}
