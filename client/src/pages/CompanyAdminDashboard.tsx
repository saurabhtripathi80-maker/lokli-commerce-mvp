import React, { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { Activity, ArrowDownRight, ArrowLeft, ArrowUpRight, Bell, Building2, CheckCircle2, CircleDollarSign, Clock3, Command, FileText, LayoutDashboard, LifeBuoy, RefreshCw, Search, Settings2, ShieldCheck, ShieldEllipsis, Store, Target, Truck, Users, WalletCards } from "lucide-react";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";
import CompanyAdminSupplierAccounts from "@/components/CompanyAdminSupplierAccounts";

type KpiActual = { metric_key: string; display_name: string; period: string; target_value: number; target_unit: string; actual_value: number | null; actual_unit: string | null; source_status: string };
type KpiTarget = { id: string; metric_key: string; display_name: string; description: string; target_value: number; unit: string; period: string; is_active: boolean };
type Staff = { user_id: string; staff_role: string; permissions: string[]; grant_status: string; grant_reason: string; granted_at: string; revoked_at: string | null };
type CaseRow = { id: string; case_number: string; claimant_role: string; category: string; subject: string; description: string; status: string; priority: string; assigned_admin_user_id: string | null; resolution_note: string | null; created_at: string };
type Audit = { id: string; action: string; reason: string; created_at: string; actor_user_id: string; target_user_id: string | null };
const panel = "rounded-2xl border border-[#dce3d8] bg-white p-4 sm:p-5";
const field = "mt-1 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#65866c]";
const tabs = ["Overview", "KPI targets", "Disputes", "Staff & audit", "Supplier accounts"] as const;
type Tab = typeof tabs[number];

export default function CompanyAdminDashboard() {
  const { user, loading: authLoading } = useSupabaseAuth();
  const [tab, setTab] = useState<Tab>("Overview");
  const [accessState, setAccessState] = useState<"checking" | "granted" | "denied" | "error">("checking");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actuals, setActuals] = useState<KpiActual[]>([]);
  const [targets, setTargets] = useState<KpiTarget[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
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
    ]);
    const failures = calls.filter(x => x.error).map(x => x.error?.message ?? "Unknown error");
    if (calls[0].data) setActuals(calls[0].data as KpiActual[]);
    if (calls[1].data) setTargets(calls[1].data as KpiTarget[]);
    if (calls[2].data) setStaff(calls[2].data as Staff[]);
    if (calls[3].data) setAudit(calls[3].data as Audit[]);
    if (calls[4].data) setCases(calls[4].data as CaseRow[]);
    if (failures.length) setError(failures.join(" · "));
    setLoading(false);
  }, [user, accessState]);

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
  const currentTab = tabs.find(item => item === tab) ?? "Overview";

  const navItems = [
    { label: "Overview", group: "WORKSPACE", icon: LayoutDashboard, hint: "Live platform snapshot" },
    { label: "KPI targets", group: "WORKSPACE", icon: Target, hint: "Performance & goals" },
    { label: "Disputes", group: "OPERATIONS", icon: LifeBuoy, hint: "Cases & resolutions", count: openCases.length },
    { label: "Supplier accounts", group: "OPERATIONS", icon: Truck, hint: "Supplier access" },
    { label: "Staff & audit", group: "GOVERNANCE", icon: ShieldEllipsis, hint: "Access & activity", count: staff.length },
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
          {["WORKSPACE","OPERATIONS","GOVERNANCE"].map(group=><div key={group}>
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
              <button aria-label="Notifications" className="grid h-9 w-9 place-items-center rounded-xl border border-[#e5ebe4] text-[#718074]"><Bell className="h-4 w-4"/></button>
              <div className="hidden h-9 w-9 place-items-center rounded-full bg-[#e7eee5] text-xs font-bold text-[#31583c] sm:grid">{(user.email ?? "A").slice(0,1).toUpperCase()}</div>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-7 sm:py-8">
          <div className="mb-5 flex gap-2 overflow-x-auto pb-1 lg:hidden">{navItems.map(item=><button key={item.label} onClick={()=>setTab(item.label as Tab)} className={tab===item.label?"shrink-0 rounded-full bg-[#1d4932] px-4 py-2 text-[11px] font-semibold text-white":"shrink-0 rounded-full border border-[#dce5dc] bg-white px-4 py-2 text-[11px] font-semibold text-[#637366]"}>{item.label}</button>)}</div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-[#6e8a73]"><span className="h-1.5 w-1.5 rounded-full bg-[#459b60]"/> LOKLI · COMPANY OPERATIONS</div><h1 className="mt-2 text-3xl font-semibold tracking-[-.055em] text-[#183426] sm:text-[36px]">{tab==="Overview"?"Good day. Here’s your platform pulse.":tab==="KPI targets"?"Performance management":tab==="Disputes"?"Trust & support operations":tab==="Supplier accounts"?"Supplier network management":"Governance & access"}</h1><p className="mt-2 max-w-2xl text-sm text-[#7b897e]">{tab==="Overview"?"A live operational view of the Lokli marketplace, service health and governance activity.":tab==="KPI targets"?"Set measurable operating goals and review actual performance against targets.":tab==="Disputes"?"Review escalations, prioritise cases and record accountable resolutions.":tab==="Supplier accounts"?"Issue supplier workspace access and manage the supplier network test directory.":"Review administrative access and trace important platform activity."}</p></div>
            <div className="text-right"><p className="text-[9px] font-bold uppercase tracking-[.14em] text-[#9aa69c]">Signed in as</p><p className="mt-1 max-w-[240px] truncate text-xs font-semibold text-[#435a49]">{user.email}</p><p className="mt-1 text-[10px] text-[#8b978d]">Company Super Admin · Dev test mode</p></div>
          </div>

          {error && <div role="alert" className="mt-5 flex items-start gap-3 rounded-2xl border border-[#f1d4d0] bg-[#fff8f6] p-4 text-sm text-[#9a3d32]"><LifeBuoy className="mt-0.5 h-4 w-4 shrink-0"/><span>{error}</span></div>}
          {notice && <div role="status" className="mt-5 flex items-start gap-3 rounded-2xl border border-[#dce9dc] bg-[#f2f8f1] p-4 text-sm text-[#315e45]"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0"/><span>{notice}</span></div>}

          {tab==="Overview" && <div className="mt-7 space-y-6">
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
              <article className="rounded-2xl bg-[#183d2b] p-5 text-white shadow-sm"><div className="flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[.13em] text-[#bdd1c2]">Open escalations</span><LifeBuoy className="h-4 w-4 text-[#b9d5c1]"/></div><p className="mt-4 text-3xl font-semibold tracking-tight">{openCases.length.toLocaleString("en-IN")}</p><p className="mt-2 text-[10px] text-[#c0d2c5]">Cases requiring operational attention</p></article>
              <article className="rounded-2xl border border-[#e3eae2] bg-white p-5"><div className="flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[.13em] text-[#819084]">Platform KPIs</span><Activity className="h-4 w-4 text-[#6c8a71]"/></div><p className="mt-4 text-3xl font-semibold tracking-tight text-[#1c3828]">{actuals.length}</p><p className="mt-2 text-[10px] text-[#8a978c]">Metrics returned by live KPI service</p></article>
              <article className="rounded-2xl border border-[#e3eae2] bg-white p-5"><div className="flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[.13em] text-[#819084]">Active targets</span><Target className="h-4 w-4 text-[#6c8a71]"/></div><p className="mt-4 text-3xl font-semibold tracking-tight text-[#1c3828]">{targets.filter(x=>x.is_active).length}</p><p className="mt-2 text-[10px] text-[#8a978c]">Configured performance goals</p></article>
              <article className="rounded-2xl border border-[#e3eae2] bg-white p-5"><div className="flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[.13em] text-[#819084]">Admin staff</span><Users className="h-4 w-4 text-[#6c8a71]"/></div><p className="mt-4 text-3xl font-semibold tracking-tight text-[#1c3828]">{staff.length}</p><p className="mt-2 text-[10px] text-[#8a978c]">Access records returned by governance service</p></article>
            </div>
            <div className="grid gap-4 2xl:grid-cols-[1.35fr_.85fr]">
              <section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7e9181]">Performance overview</p><h2 className="mt-1 text-lg font-semibold tracking-tight">Platform KPI actuals</h2></div><button onClick={()=>setTab("KPI targets")} className="text-xs font-semibold text-[#356b45]">Manage targets <ArrowUpRight className="ml-1 inline h-3.5 w-3.5"/></button></div>
                {actuals.length===0?<div className="mt-5 rounded-xl bg-[#f6f8f5] p-5 text-sm text-[#839087]">No KPI actuals are currently returned by the reporting service.</div>:<div className="mt-5 grid gap-3 sm:grid-cols-2">{actuals.slice(0,6).map(item=><div key={item.metric_key} className="rounded-xl border border-[#edf1ec] p-4"><div className="flex items-start justify-between gap-2"><p className="text-xs font-semibold text-[#516354]">{item.display_name}</p><span className={item.source_status==="available"?"rounded-full bg-[#edf6ee] px-2 py-1 text-[9px] font-semibold text-[#3b7a4c]":"rounded-full bg-[#f3f4f1] px-2 py-1 text-[9px] font-semibold text-[#879187]"}>{item.source_status.replaceAll("_"," ")}</span></div><p className="mt-3 text-2xl font-semibold tracking-tight text-[#1d3b29]">{item.actual_value===null?"—":Number(item.actual_value).toLocaleString("en-IN")}<span className="ml-1 text-xs font-normal text-[#879187]">{item.actual_unit??""}</span></p><p className="mt-1 text-[10px] text-[#8b978d]">Target {Number(item.target_value).toLocaleString("en-IN")} {item.target_unit} · {item.period}</p></div>)}</div>}
              </section>
              <section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7e9181]">Operational focus</p><h2 className="mt-1 text-lg font-semibold tracking-tight">Needs attention</h2><div className="mt-4 space-y-3">{openCases.slice(0,4).map(item=><button key={item.id} onClick={()=>{setSelectedCase(item.id);setCaseStatus(item.status);setCasePriority(item.priority);setResolution(item.resolution_note??"");setTab("Disputes");}} className="flex w-full items-start gap-3 rounded-xl border border-[#edf1ec] p-3 text-left hover:bg-[#fafcf9]"><span className={item.priority==="urgent"?"mt-1 h-2 w-2 rounded-full bg-[#d15b4e]":"mt-1 h-2 w-2 rounded-full bg-[#d1a04d]"}/><span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">{item.subject}</span><span className="mt-1 block text-[10px] text-[#879187]">{item.case_number} · {item.status.replaceAll("_"," ")}</span></span><ArrowUpRight className="h-3.5 w-3.5 text-[#91a094]"/></button>)}{openCases.length===0?<div className="rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#839087]">No open cases in the current queue.</div>:null}</div><button onClick={()=>setTab("Disputes")} className="mt-4 text-xs font-semibold text-[#356b45]">Open case management <ArrowUpRight className="ml-1 inline h-3.5 w-3.5"/></button></section>
            </div>
            <section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex items-center justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7e9181]">Governance</p><h2 className="mt-1 text-lg font-semibold">Recent administrative activity</h2></div><button onClick={()=>setTab("Staff & audit")} className="text-xs font-semibold text-[#356b45]">View audit trail <ArrowUpRight className="ml-1 inline h-3.5 w-3.5"/></button></div><div className="mt-4 divide-y divide-[#eef2ed]">{audit.slice(0,5).map(item=><div key={item.id} className="flex flex-wrap items-center gap-3 py-3"><div className="grid h-8 w-8 place-items-center rounded-lg bg-[#f0f4ef] text-[#66836d]"><FileText className="h-4 w-4"/></div><div className="min-w-0 flex-1"><p className="text-xs font-semibold text-[#425648]">{item.action}</p><p className="mt-1 truncate text-[10px] text-[#8b978d]">{item.reason}</p></div><span className="text-[10px] text-[#98a39a]">{new Date(item.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})}</span></div>)}{audit.length===0?<p className="py-4 text-xs text-[#89958b]">No audit events returned yet.</p>:null}</div></section>
          </div>}

          {tab==="KPI targets" && <div className="mt-7 grid gap-4 2xl:grid-cols-[.8fr_1.2fr]"><form onSubmit={saveTarget} className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex items-center gap-2"><Target className="h-4 w-4 text-[#63846a]"/><h2 className="text-base font-semibold">Define a performance target</h2></div><p className="mt-1 text-xs text-[#87948a]">Targets are saved through the permission-checked KPI service.</p><label className="mt-5 block text-xs font-semibold">Metric key<input required value={metricKey} onChange={e=>setMetricKey(e.target.value)} className={field}/></label><label className="mt-3 block text-xs font-semibold">Display name<input required value={metricName} onChange={e=>setMetricName(e.target.value)} className={field}/></label><label className="mt-3 block text-xs font-semibold">Target value<input required type="number" min="0" step="0.01" value={targetValue} onChange={e=>setTargetValue(e.target.value)} className={field}/></label><label className="mt-3 block text-xs font-semibold">Unit<input required value={unit} onChange={e=>setUnit(e.target.value)} className={field}/></label><label className="mt-3 block text-xs font-semibold">Reporting period<select value={period} onChange={e=>setPeriod(e.target.value)} className={field}>{["daily","weekly","monthly","quarterly","yearly"].map(v=><option key={v}>{v}</option>)}</select></label><button className="mt-5 w-full rounded-xl bg-[#1d4932] px-5 py-3 text-xs font-semibold text-white hover:bg-[#285b3f]">Save KPI target</button></form><section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex items-center justify-between"><h2 className="text-base font-semibold">Configured targets</h2><span className="rounded-full bg-[#f1f5f0] px-3 py-1 text-[10px] font-semibold text-[#66806a]">{targets.length} records</span></div><div className="mt-4 space-y-2">{targets.map(t=><button key={t.id} onClick={()=>{setMetricKey(t.metric_key);setMetricName(t.display_name);setTargetValue(String(t.target_value));setUnit(t.unit);setPeriod(t.period);}} className="w-full rounded-xl border border-[#edf1ec] p-4 text-left hover:bg-[#fafcf9]"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">{t.display_name}</span><span className="text-sm font-semibold text-[#315e45]">{t.target_value.toLocaleString("en-IN")} {t.unit}</span></div><p className="mt-1 text-[10px] text-[#87948a]">{t.metric_key} · {t.period} · {t.is_active?"Active":"Inactive"}</p></button>)}{targets.length===0?<p className="rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">No KPI targets configured.</p>:null}</div></section></div>}

          {tab==="Disputes" && <div className="mt-7 grid gap-4 2xl:grid-cols-[1.1fr_.9fr]"><section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold">Platform case queue</h2><p className="mt-1 text-xs text-[#87948a]">{cases.length} total · {openCases.length} require attention</p></div><div className="relative w-full sm:w-64"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9aa69c]"/><input value={caseSearch} onChange={e=>setCaseSearch(e.target.value)} placeholder="Search case or subject" className="w-full rounded-xl border border-[#e1e8e0] py-2.5 pl-9 pr-3 text-xs outline-none focus:border-[#7e9a82]"/></div></div><div className="mt-4 space-y-2">{filteredCases.map(item=><button key={item.id} onClick={()=>{setSelectedCase(item.id);setCaseStatus(item.status);setCasePriority(item.priority);setResolution(item.resolution_note??"");}} className={selectedCase===item.id?"w-full rounded-xl border border-[#8cae91] bg-[#f0f6ef] p-4 text-left":"w-full rounded-xl border border-[#edf1ec] p-4 text-left hover:bg-[#fafcf9]"}><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-[10px] text-[#829086]">{item.case_number}</span><span className="text-[10px] font-semibold capitalize text-[#728174]">{item.priority} priority</span></div><p className="mt-1 text-sm font-semibold">{item.subject}</p><p className="mt-1 text-[10px] capitalize text-[#87948a]">{item.claimant_role} · {item.status.replaceAll("_"," ")}</p></button>)}{filteredCases.length===0?<p className="rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">No matching cases.</p>:null}</div></section><form onSubmit={updateCase} className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex items-center gap-2"><LifeBuoy className="h-4 w-4 text-[#63846a]"/><h2 className="text-base font-semibold">Case resolution desk</h2></div>{!selectedCase?<p className="mt-4 rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">Select a case to review and update its status.</p>:<><p className="mt-3 text-[10px] font-semibold text-[#7b8c7e]">{cases.find(item=>item.id===selectedCase)?.case_number}</p><label className="mt-4 block text-xs font-semibold">Case status<select value={caseStatus} onChange={e=>setCaseStatus(e.target.value)} className={field}>{["open","under_review","awaiting_response","resolved","closed"].map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></label><label className="mt-3 block text-xs font-semibold">Priority<select value={casePriority} onChange={e=>setCasePriority(e.target.value)} className={field}>{["low","normal","high","urgent"].map(v=><option key={v}>{v}</option>)}</select></label><label className="mt-3 block text-xs font-semibold">Resolution / case note<textarea value={resolution} onChange={e=>setResolution(e.target.value)} maxLength={2000} rows={5} className={field}/></label><button className="mt-4 w-full rounded-xl bg-[#1d4932] px-5 py-3 text-xs font-semibold text-white">Save case update</button></>}</form></div>}

          {tab==="Supplier accounts" && <div className="mt-7"><CompanyAdminSupplierAccounts/></div>}

          {tab==="Staff & audit" && <div className="mt-7 grid gap-4 2xl:grid-cols-[.8fr_1.2fr]"><section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex items-center gap-2"><Users className="h-4 w-4 text-[#63846a]"/><h2 className="text-base font-semibold">Company access directory</h2></div><p className="mt-1 text-xs text-[#87948a]">Current grants returned by the governance service.</p><div className="mt-4 space-y-2">{staff.map(item=><article key={item.user_id} className="rounded-xl border border-[#edf1ec] p-4"><p className="break-all text-xs font-semibold">{item.user_id}</p><div className="mt-2 flex flex-wrap gap-2"><span className="rounded-full bg-[#eef4ed] px-2.5 py-1 text-[9px] font-semibold capitalize text-[#47704e]">{item.staff_role.replaceAll("_"," ")}</span><span className="rounded-full bg-[#f4f5f2] px-2.5 py-1 text-[9px] font-semibold capitalize text-[#788579]">{item.grant_status}</span></div><p className="mt-2 text-[10px] leading-5 text-[#849087]">{item.permissions.join(" · ")||"No additional permissions"}</p></article>)}{staff.length===0?<p className="rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">No staff grants returned.</p>:null}</div></section><section className="rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold">Immutable activity trail</h2><p className="mt-1 text-xs text-[#87948a]">Latest {audit.length} audit events</p></div><div className="relative w-full sm:w-64"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9aa69c]"/><input value={auditSearch} onChange={e=>setAuditSearch(e.target.value)} placeholder="Search activity" className="w-full rounded-xl border border-[#e1e8e0] py-2.5 pl-9 pr-3 text-xs outline-none focus:border-[#7e9a82]"/></div></div><div className="mt-4 divide-y divide-[#eef2ed]">{filteredAudit.map(item=><article key={item.id} className="flex flex-wrap items-start gap-3 py-3"><div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#f0f4ef] text-[#66836d]"><FileText className="h-4 w-4"/></div><div className="min-w-0 flex-1"><p className="text-xs font-semibold text-[#425648]">{item.action}</p><p className="mt-1 text-[10px] leading-5 text-[#8b978d]">{item.reason}</p><p className="mt-1 break-all text-[9px] text-[#a0aaa1]">Actor {item.actor_user_id}{item.target_user_id? ` · Target ${item.target_user_id}`:""}</p></div><span className="whitespace-nowrap text-[10px] text-[#98a39a]">{new Date(item.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})}</span></article>)}{filteredAudit.length===0?<p className="py-5 text-xs text-[#89958b]">No matching audit events.</p>:null}</div></section></div>}

          <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#e2e9e1] pt-5 text-[10px] text-[#93a095]"><span className="inline-flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5"/> Permission-checked · Audit-aware · Dev environment</span><span>Lokli Company Operations · Internal control workspace</span><Link href="/" className="inline-flex items-center gap-1 font-semibold text-[#6c806f]"><ArrowLeft className="h-3.5 w-3.5"/> Exit to Lokli</Link></footer>
        </div>
      </section>
    </div>
  </main>;
}
