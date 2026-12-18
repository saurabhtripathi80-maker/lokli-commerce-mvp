import React, { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, RefreshCw, ShieldCheck } from "lucide-react";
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

  return <main className="min-h-screen bg-[#f7f8f2] px-4 py-6 text-[#203e31] sm:px-8">
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-xl bg-[#e8efe5]"><ShieldCheck className="h-5 w-5" /></div><div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#66806a]">Lokli governance</p><h1 className="text-2xl font-semibold tracking-[-.04em]">Company Central Admin</h1><p className="text-xs text-[#788279]">{user.email}</p></div></div>
        <div className="flex gap-3"><button onClick={() => void refresh()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#dce3d8] bg-white px-4 py-2 text-xs font-semibold"><RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />Refresh</button><Link href="/" className="inline-flex items-center gap-2 text-xs font-semibold text-[#617267]"><ArrowLeft className="h-4 w-4" />Home</Link></div>
      </header>
      <nav className="mt-6 flex flex-wrap gap-2">{tabs.map(item => <button key={item} onClick={() => setTab(item)} className={tab===item ? "rounded-full bg-[#244b36] px-4 py-2 text-xs font-semibold text-white" : "rounded-full border border-[#dce3d8] bg-white px-4 py-2 text-xs font-semibold text-[#617267]"}>{item}</button>)}</nav>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-xl bg-[#edf5eb] p-3 text-sm text-[#315e45]">{notice}</p>}
      {tab === "Overview" && <section className="mt-5"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{actuals.map(item => <article key={item.metric_key} className={panel}><p className="text-xs text-[#788279]">{item.display_name}</p><p className="mt-2 text-2xl font-semibold">{item.actual_value === null ? "—" : Number(item.actual_value).toLocaleString("en-IN")} <span className="text-xs font-normal text-[#788279]">{item.actual_unit ?? ""}</span></p><p className="mt-1 text-[10px] text-[#788279]">Target {Number(item.target_value).toLocaleString("en-IN")} {item.target_unit} · {item.period} · {item.source_status}</p></article>)}</div><div className="mt-4 grid gap-3 sm:grid-cols-3"><article className={panel}><p className="text-xs text-[#788279]">Authorized staff</p><p className="mt-2 text-2xl font-semibold">{staff.length}</p></article><article className={panel}><p className="text-xs text-[#788279]">Open support cases</p><p className="mt-2 text-2xl font-semibold">{cases.filter(c => !["resolved","closed"].includes(c.status)).length}</p></article><article className={panel}><p className="text-xs text-[#788279]">Audit events loaded</p><p className="mt-2 text-2xl font-semibold">{audit.length}</p></article></div></section>}
      {tab === "KPI targets" && <section className="mt-5 grid gap-4 lg:grid-cols-[.8fr_1.2fr]"><form onSubmit={saveTarget} className={panel}><h2 className="font-semibold">Create or update a KPI target</h2><label className="mt-3 block text-xs font-semibold">Metric key<input required value={metricKey} onChange={e=>setMetricKey(e.target.value)} className={field} /></label><label className="mt-3 block text-xs font-semibold">Display name<input required value={metricName} onChange={e=>setMetricName(e.target.value)} className={field} /></label><label className="mt-3 block text-xs font-semibold">Target value<input required type="number" min="0" step="0.01" value={targetValue} onChange={e=>setTargetValue(e.target.value)} className={field} /></label><label className="mt-3 block text-xs font-semibold">Unit<input required value={unit} onChange={e=>setUnit(e.target.value)} className={field} /></label><label className="mt-3 block text-xs font-semibold">Period<select value={period} onChange={e=>setPeriod(e.target.value)} className={field}>{["daily","weekly","monthly","quarterly","yearly"].map(v=><option key={v}>{v}</option>)}</select></label><button className="mt-4 rounded-full bg-[#244b36] px-5 py-2.5 text-xs font-semibold text-white">Save target</button></form><div className={panel}><h2 className="font-semibold">Configured targets</h2><div className="mt-3 space-y-2">{targets.map(t=><button key={t.id} onClick={()=>{setMetricKey(t.metric_key);setMetricName(t.display_name);setTargetValue(String(t.target_value));setUnit(t.unit);setPeriod(t.period);}} className="w-full rounded-xl border border-[#e7ece4] p-3 text-left"><span className="text-sm font-semibold">{t.display_name}</span><span className="float-right text-xs">{t.target_value} {t.unit}</span><p className="mt-1 text-[10px] text-[#788279]">{t.metric_key} · {t.period} · {t.is_active ? "Active" : "Inactive"}</p></button>)}</div></div></section>}
      {tab === "Disputes" && <section className="mt-5 grid gap-4 lg:grid-cols-[1fr_1fr]"><div className={panel}><h2 className="font-semibold">Platform dispute queue ({cases.length})</h2><div className="mt-3 space-y-2">{cases.map(c=><button key={c.id} onClick={()=>{setSelectedCase(c.id);setCaseStatus(c.status);setCasePriority(c.priority);setResolution(c.resolution_note ?? "");}} className={selectedCase===c.id ? "w-full rounded-xl border border-[#6b9275] bg-[#edf4e9] p-3 text-left" : "w-full rounded-xl border border-[#e7ece4] p-3 text-left"}><p className="font-mono text-[10px] text-[#788279]">{c.case_number}</p><p className="mt-1 text-sm font-semibold">{c.subject}</p><p className="mt-1 text-[10px] capitalize text-[#788279]">{c.status.replaceAll("_"," ")} · {c.priority}</p></button>)}</div></div><form onSubmit={updateCase} className={panel}><h2 className="font-semibold">Update selected case</h2>{!selectedCase ? <p className="mt-3 text-sm text-[#788279]">Select a case from the queue.</p> : <><label className="mt-3 block text-xs font-semibold">Status<select value={caseStatus} onChange={e=>setCaseStatus(e.target.value)} className={field}>{["open","under_review","awaiting_response","resolved","closed"].map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></label><label className="mt-3 block text-xs font-semibold">Priority<select value={casePriority} onChange={e=>setCasePriority(e.target.value)} className={field}>{["low","normal","high","urgent"].map(v=><option key={v}>{v}</option>)}</select></label><label className="mt-3 block text-xs font-semibold">Resolution note (required to resolve/close)<textarea value={resolution} onChange={e=>setResolution(e.target.value)} maxLength={2000} rows={4} className={field}/></label><button className="mt-4 rounded-full bg-[#244b36] px-5 py-2.5 text-xs font-semibold text-white">Save case update</button></>}</form></section>}
      {tab === "Staff & audit" && <section className="mt-5 grid gap-4 lg:grid-cols-2"><div className={panel}><h2 className="font-semibold">Company Admin staff</h2><div className="mt-3 space-y-2">{staff.map(s=><article key={s.user_id} className="rounded-xl border border-[#e7ece4] p-3"><p className="break-all text-xs font-semibold">{s.user_id}</p><p className="mt-1 text-xs capitalize">{s.staff_role.replaceAll("_"," ")} · {s.grant_status}</p><p className="mt-1 text-[10px] text-[#788279]">{s.permissions.join(", ") || "No extra permissions"}</p></article>)}</div></div><div className={panel}><h2 className="font-semibold">Recent audit events</h2><div className="mt-3 space-y-2">{audit.map(a=><article key={a.id} className="rounded-xl border border-[#e7ece4] p-3"><p className="text-xs font-semibold">{a.action}</p><p className="mt-1 text-xs text-[#617267]">{a.reason}</p><p className="mt-1 text-[10px] text-[#788279]">{new Date(a.created_at).toLocaleString()}</p></article>)}</div></div></section>}
      {tab === "Supplier accounts" && <CompanyAdminSupplierAccounts />}
      <p className="mt-6 text-[10px] leading-5 text-[#89938a]">Company Admin data is loaded through permission-checked database functions. Customer, Retailer and Supplier workspace screens are not modified by this dashboard. Account directory and delegated staff grant/revoke controls are a separate next phase.</p>
    </div>
  </main>;
}
