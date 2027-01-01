import React, { useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type KpiActual = {
  metric_key: string; display_name: string; period: string; target_value: number;
  target_unit: string; actual_value: number | null; actual_unit: string | null; source_status: string;
};
type KpiTarget = {
  id: string; metric_key: string; display_name: string; description: string;
  target_value: number; unit: string; period: string; is_active: boolean;
  owner_user_id: string | null; owner_team: string | null;
  warning_threshold_pct: number; critical_threshold_pct: number;
};
type Staff = { user_id: string; staff_role: string; permissions: string[]; grant_status: string; revoked_at: string | null };
type KpiAction = {
  id: string; target_id: string; title: string; description: string; priority: string;
  status: string; assigned_to: string | null; due_date: string | null; created_at: string;
};
type MetricDefinition = {
  key: string; name: string; unit: string; category: string; description: string;
  direction: "higher" | "lower";
};

const metrics: MetricDefinition[] = [
  { key: "orders.count", name: "Orders processed", unit: "orders", category: "Commerce", description: "Non-cancelled store orders plus standalone POS sales created in the selected period.", direction: "higher" },
  { key: "gmv.inr", name: "Gross merchandise value", unit: "INR", category: "Commerce", description: "Gross order and standalone POS sales value in INR. This is not Lokli platform revenue.", direction: "higher" },
  { key: "customers.active", name: "Active buying customers", unit: "customers", category: "Customer growth", description: "Distinct customers with at least one non-cancelled store order in the selected period.", direction: "higher" },
  { key: "retailers.active", name: "Active retailers / marts", unit: "retailers", category: "Retail network", description: "Currently active retailer and mart organisations.", direction: "higher" },
  { key: "suppliers.active", name: "Active suppliers", unit: "suppliers", category: "Supply network", description: "Currently active supplier organisations, excluding manufacturer-linked organisations.", direction: "higher" },
  { key: "manufacturers.active", name: "Approved active manufacturers", unit: "manufacturers", category: "Supply network", description: "Active organisations with an approved manufacturer profile.", direction: "higher" },
  { key: "disputes.open", name: "Open disputes", unit: "cases", category: "Trust & support", description: "Current disputes in open, under-review or awaiting-response states. Lower is better.", direction: "lower" },
  { key: "disputes.resolved", name: "Disputes resolved", unit: "cases", category: "Trust & support", description: "Disputes resolved during the selected period.", direction: "higher" },
  { key: "orders.delivered", name: "Orders delivered", unit: "orders", category: "Delivery operations", description: "Orders marked delivered during the selected period.", direction: "higher" },
  { key: "orders.cancelled", name: "Cancelled orders", unit: "orders", category: "Delivery operations", description: "Orders cancelled during the selected period. Lower is better.", direction: "lower" },
];
const periods = ["daily", "weekly", "monthly", "quarterly", "yearly"];
const field = "mt-1 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#65866c]";
const card = "rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6";
const number = (value: number) => Number(value ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const shortId = (id: string) => id.slice(0, 8) + "…";
const localDateKey = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

function score(target: KpiTarget, actual: KpiActual | undefined) {
  if (!actual || actual.actual_value === null || actual.source_status !== "live") {
    return { label: "Awaiting live data", progress: null as number | null, severity: "no_data", achieved: false };
  }
  const metric = metrics.find(item => item.key === target.metric_key);
  const actualValue = Number(actual.actual_value);
  const targetValue = Number(target.target_value);
  const progress = metric?.direction === "lower"
    ? actualValue <= targetValue ? 100 : actualValue === 0 ? 100 : targetValue === 0 ? 0 : targetValue / actualValue * 100
    : targetValue > 0 ? actualValue / targetValue * 100 : actualValue >= targetValue ? 100 : 0;
  const critical = progress < Number(target.critical_threshold_pct);
  const warning = progress < Number(target.warning_threshold_pct);
  return {
    label: critical ? "Critical" : warning ? "Warning" : "On track",
    progress: Math.max(0, Math.min(200, progress)),
    severity: critical ? "critical" : warning ? "warning" : "on_track",
    achieved: metric?.direction === "lower" ? actualValue <= targetValue : actualValue >= targetValue,
  };
}

export default function CompanyAdminKpiManagement({
  targets, actuals, staff, onSaved,
}: {
  targets: KpiTarget[]; actuals: KpiActual[]; staff: Staff[];
  onSaved: () => Promise<void> | void;
}) {
  const [metricKey, setMetricKey] = useState(metrics[0].key);
  const [displayName, setDisplayName] = useState(metrics[0].name);
  const [description, setDescription] = useState(metrics[0].description);
  const [targetValue, setTargetValue] = useState("");
  const [unit, setUnit] = useState(metrics[0].unit);
  const [period, setPeriod] = useState("monthly");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [ownerTeam, setOwnerTeam] = useState("");
  const [warningThreshold, setWarningThreshold] = useState("80");
  const [criticalThreshold, setCriticalThreshold] = useState("60");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [actions, setActions] = useState<KpiAction[]>([]);
  const [actionsLoading, setActionsLoading] = useState(false);
  const [actionTitle, setActionTitle] = useState("");
  const [actionDescription, setActionDescription] = useState("");
  const [actionTargetId, setActionTargetId] = useState("");
  const [actionPriority, setActionPriority] = useState("normal");
  const [actionAssignee, setActionAssignee] = useState("");
  const [actionDueDate, setActionDueDate] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");

  const activeTargets = targets.filter(target => target.is_active);
  const activeStaff = staff.filter(person => person.grant_status === "active" && !person.revoked_at);
  const filteredTargets = useMemo(() => targets.filter(target =>
    (showInactive || target.is_active) &&
    (target.display_name.toLowerCase().includes(search.toLowerCase()) ||
      target.metric_key.toLowerCase().includes(search.toLowerCase()) ||
      target.period.toLowerCase().includes(search.toLowerCase()) ||
      (target.owner_team ?? "").toLowerCase().includes(search.toLowerCase()))
  ), [targets, search, showInactive]);
  const scored = activeTargets.map(target => ({ target, result: score(target, actuals.find(item => item.metric_key === target.metric_key && item.period === target.period)) }));
  const liveCount = scored.filter(item => item.result.severity !== "no_data").length;
  const criticalCount = scored.filter(item => item.result.severity === "critical").length;
  const warningCount = scored.filter(item => item.result.severity === "warning").length;
  const achievedCount = scored.filter(item => item.result.achieved).length;
  const openActions = actions.filter(action => action.status !== "completed");
  const overdueActions = openActions.filter(action => action.due_date && action.due_date < localDateKey());

  async function loadActions() {
    setActionsLoading(true);
    setActionError("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("list_lokli_company_kpi_actions", { p_target_id: null });
      if (rpcError) throw rpcError;
      setActions((data ?? []) as KpiAction[]);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "KPI corrective actions could not be loaded.");
    } finally {
      setActionsLoading(false);
    }
  }
  useEffect(() => { void loadActions(); }, []);

  function selectMetric(key: string) {
    const definition = metrics.find(metric => metric.key === key);
    if (!definition) return;
    setMetricKey(key); setDisplayName(definition.name); setDescription(definition.description); setUnit(definition.unit);
  }
  function editTarget(target: KpiTarget) {
    if (!metrics.some(metric => metric.key === target.metric_key)) {
      setError("This older custom KPI is not in the supported live metric catalogue and cannot be edited here.");
      return;
    }
    setEditingId(target.id); setMetricKey(target.metric_key); setDisplayName(target.display_name);
    setDescription(target.description); setTargetValue(String(target.target_value)); setUnit(target.unit);
    setPeriod(target.period); setOwnerUserId(target.owner_user_id ?? ""); setOwnerTeam(target.owner_team ?? "");
    setWarningThreshold(String(target.warning_threshold_pct ?? 80)); setCriticalThreshold(String(target.critical_threshold_pct ?? 60));
    setError(""); setNotice("");
  }
  function resetForm() {
    setEditingId(null); setMetricKey(metrics[0].key); setDisplayName(metrics[0].name);
    setDescription(metrics[0].description); setTargetValue(""); setUnit(metrics[0].unit);
    setPeriod("monthly"); setOwnerUserId(""); setOwnerTeam(""); setWarningThreshold("80"); setCriticalThreshold("60");
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice("");
    const value = Number(targetValue), warning = Number(warningThreshold), critical = Number(criticalThreshold);
    if (!Number.isFinite(value) || value < 0) return setError("Enter a valid target value greater than or equal to zero.");
    if (!Number.isFinite(warning) || !Number.isFinite(critical) || critical < 0 || warning > 200 || critical >= warning) return setError("Critical threshold must be lower than warning threshold; both must be between 0 and 200%.");
    setBusy(true);
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("upsert_lokli_company_kpi_target", {
        p_metric_key: metricKey, p_display_name: displayName.trim(), p_description: description.trim(),
        p_target_value: value, p_unit: unit.trim(), p_period: period, p_is_active: true,
        p_owner_user_id: ownerUserId || null, p_owner_team: ownerTeam.trim() || null,
        p_warning_threshold_pct: warning, p_critical_threshold_pct: critical,
      });
      if (rpcError) throw rpcError;
      setNotice("KPI target, owner and alert thresholds saved to the audit trail.");
      resetForm(); await onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save KPI target."); }
    finally { setBusy(false); }
  }
  async function setTargetActive(target: KpiTarget, active: boolean) {
    setError(""); setNotice(""); setBusyId(target.id);
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("upsert_lokli_company_kpi_target", {
        p_metric_key: target.metric_key, p_display_name: target.display_name, p_description: target.description,
        p_target_value: Number(target.target_value), p_unit: target.unit, p_period: target.period,
        p_is_active: active, p_owner_user_id: target.owner_user_id, p_owner_team: target.owner_team,
        p_warning_threshold_pct: Number(target.warning_threshold_pct), p_critical_threshold_pct: Number(target.critical_threshold_pct),
      });
      if (rpcError) throw rpcError;
      setNotice(active ? "KPI target reactivated." : "KPI target paused. Historical configuration is preserved.");
      await onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update KPI target."); }
    finally { setBusyId(null); }
  }
  async function createAction(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setActionError(""); setActionNotice("");
    if (!actionTargetId) return setActionError("Select the KPI this action will improve.");
    setActionBusy(true);
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("upsert_lokli_company_kpi_action", {
        p_target_id: actionTargetId, p_title: actionTitle.trim(), p_description: actionDescription.trim(),
        p_priority: actionPriority, p_status: "open", p_assigned_to: actionAssignee || null,
        p_due_date: actionDueDate || null, p_action_id: null,
      });
      if (rpcError) throw rpcError;
      setActionNotice("Corrective action created and audit logged.");
      setActionTitle(""); setActionDescription(""); setActionDueDate(""); await loadActions();
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : "Could not save corrective action."); }
    finally { setActionBusy(false); }
  }
  async function changeActionStatus(action: KpiAction, status: string) {
    setActionError(""); setActionNotice(""); setBusyId(action.id);
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("upsert_lokli_company_kpi_action", {
        p_target_id: action.target_id, p_title: action.title, p_description: action.description,
        p_priority: action.priority, p_status: status, p_assigned_to: action.assigned_to,
        p_due_date: action.due_date, p_action_id: action.id,
      });
      if (rpcError) throw rpcError;
      setActionNotice("Corrective action status updated.");
      await loadActions();
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : "Could not update action status."); }
    finally { setBusyId(null); }
  }

  return <div className="mt-7 space-y-5">
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {[
        ["Active KPIs", activeTargets.length], ["Live measurements", liveCount],
        ["Targets achieved", achievedCount], ["Warnings", warningCount], ["Critical", criticalCount],
      ].map(([label,value]) => <article key={String(label)} className={card}>
        <p className="text-[10px] font-bold uppercase tracking-wide text-[#87948a]">{label}</p>
        <p className="mt-2 text-2xl font-semibold text-[#1d4932]">{number(Number(value))}</p>
      </article>)}
    </section>

    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-base font-semibold">KPI alerts & performance health</h2><p className="mt-1 text-xs text-[#87948a]">Live alert state is calculated from actual performance and each KPI's configured thresholds.</p></div>
        <span className="rounded-full bg-[#f1f5f0] px-3 py-1 text-[10px] font-semibold text-[#66806a]">{overdueActions.length} overdue actions</span>
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {scored.filter(item => item.result.severity === "critical" || item.result.severity === "warning").map(({target,result}) => {
          const actual = actuals.find(item => item.metric_key === target.metric_key && item.period === target.period);
          return <article key={target.id} className="rounded-xl border border-[#edf1ec] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{target.display_name} · {target.period}</p><span className={"rounded-full px-2.5 py-1 text-[9px] font-bold "+(result.severity === "critical" ? "bg-[#fff0ed] text-[#a33c2b]" : "bg-[#fff6e8] text-[#95621f]")}>{result.label}</span></div>
            <p className="mt-2 text-xs text-[#68776c]">Actual {actual?.actual_value === null || actual?.actual_value === undefined ? "—" : number(Number(actual.actual_value))} {actual?.actual_unit ?? ""} · Target {number(Number(target.target_value))} {target.unit}</p>
            <p className="mt-1 text-[10px] text-[#87948a]">Owner: {target.owner_team || (target.owner_user_id ? shortId(target.owner_user_id) : "Unassigned")} · Attainment {result.progress === null ? "—" : number(result.progress)+"%"}</p>
            <button type="button" onClick={() => { setActionTargetId(target.id); document.getElementById("kpi-action-form")?.scrollIntoView({behavior:"smooth",block:"center"}); }} className="mt-3 text-xs font-semibold text-[#356b45]">Create corrective action</button>
          </article>;
        })}
        {scored.every(item => item.result.severity !== "critical" && item.result.severity !== "warning") ? <p className="rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">No warning or critical KPI alerts from the currently configured live targets. Missing live measurements are shown separately, not treated as healthy.</p> : null}
      </div>
      {scored.some(item => item.result.severity === "no_data") ? <p className="mt-3 text-[10px] text-[#9a7b52]">{scored.filter(item => item.result.severity === "no_data").length} active KPI target(s) do not currently have a live measurement.</p> : null}
    </section>

    <div className="grid gap-4 2xl:grid-cols-[.9fr_1.1fr]">
      <form onSubmit={save} className={card}>
        <h2 className="text-base font-semibold">{editingId ? "Update KPI target" : "Create KPI target"}</h2>
        <p className="mt-1 text-xs text-[#87948a]">Set a measurable goal, accountable owner and warning/critical thresholds.</p>
        <label className="mt-5 block text-xs font-semibold">KPI metric
          <select required value={metricKey} onChange={event => selectMetric(event.target.value)} className={field}>{metrics.map(metric => <option key={metric.key} value={metric.key}>{metric.category} · {metric.name}</option>)}</select>
        </label>
        <label className="mt-3 block text-xs font-semibold">Display name<input required minLength={2} maxLength={120} value={displayName} onChange={event => setDisplayName(event.target.value)} className={field}/></label>
        <label className="mt-3 block text-xs font-semibold">Definition / calculation<textarea required maxLength={1000} rows={3} value={description} onChange={event => setDescription(event.target.value)} className={field}/></label>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block text-xs font-semibold">Target value<input required type="number" min="0" step="0.01" value={targetValue} onChange={event => setTargetValue(event.target.value)} placeholder="Enter target" className={field}/></label>
          <label className="block text-xs font-semibold">Unit<input required maxLength={32} value={unit} onChange={event => setUnit(event.target.value)} className={field}/></label>
        </div>
        <label className="mt-3 block text-xs font-semibold">Reporting period<select value={period} onChange={event => setPeriod(event.target.value)} className={field}>{periods.map(value => <option key={value} value={value}>{value.charAt(0).toUpperCase()+value.slice(1)}</option>)}</select></label>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block text-xs font-semibold">Warning at (%)<input required type="number" min="1" max="200" value={warningThreshold} onChange={event => setWarningThreshold(event.target.value)} className={field}/></label>
          <label className="block text-xs font-semibold">Critical at (%)<input required type="number" min="0" max="199" value={criticalThreshold} onChange={event => setCriticalThreshold(event.target.value)} className={field}/></label>
        </div>
        <p className="mt-1 text-[10px] text-[#87948a]">For all KPIs, thresholds use attainment against target. Lower-is-better KPIs reverse the calculation automatically.</p>
        <label className="mt-3 block text-xs font-semibold">Responsible team / department<input maxLength={100} value={ownerTeam} onChange={event => setOwnerTeam(event.target.value)} placeholder="e.g. Retail Operations" className={field}/></label>
        <label className="mt-3 block text-xs font-semibold">Accountable Admin owner
          <select value={ownerUserId} onChange={event => setOwnerUserId(event.target.value)} className={field}><option value="">Unassigned</option>{activeStaff.map(person => <option key={person.user_id} value={person.user_id}>{person.staff_role.replaceAll("_"," ")} · {shortId(person.user_id)}</option>)}</select>
        </label>
        {activeStaff.length === 0 ? <p className="mt-1 text-[10px] text-[#9a7b52]">No staff directory entries available to assign. The KPI can remain team-owned or unassigned.</p> : null}
        {error ? <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p> : null}
        {notice ? <p role="status" className="mt-3 rounded-xl bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p> : null}
        <div className="mt-5 flex gap-2"><button type="submit" disabled={busy} className="flex-1 rounded-xl bg-[#1d4932] px-5 py-3 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : editingId ? "Update target" : "Save target"}</button>{editingId ? <button type="button" onClick={resetForm} className="rounded-xl border border-[#dce3d8] px-4 py-3 text-xs font-semibold">Cancel</button> : null}</div>
      </form>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold">KPI scorecard & target library</h2><p className="mt-1 text-xs text-[#87948a]">Actuals are compared with the matching reporting-period target.</p></div><span className="rounded-full bg-[#f1f5f0] px-3 py-1 text-[10px] font-semibold text-[#66806a]">{activeTargets.length} active</span></div>
        <div className="mt-4 flex flex-wrap gap-2"><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search KPI, period or team…" className={field+" min-w-[180px] flex-1"}/><button type="button" onClick={() => setShowInactive(value => !value)} className="rounded-xl border border-[#dce3d8] px-3 py-2 text-xs font-semibold">{showInactive ? "Hide paused" : "Show paused"}</button></div>
        <div className="mt-4 space-y-3">
          {filteredTargets.map(target => {
            const actual = actuals.find(item => item.metric_key === target.metric_key && item.period === target.period);
            const result = score(target,actual);
            return <article key={target.id} className="rounded-xl border border-[#edf1ec] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="text-sm font-semibold">{target.display_name}</p><p className="mt-1 text-[10px] text-[#87948a]">{target.metric_key} · {target.period}</p></div><span className={"rounded-full px-2.5 py-1 text-[9px] font-semibold "+(result.severity==="critical"?"bg-[#fff0ed] text-[#a33c2b]":result.severity==="warning"?"bg-[#fff6e8] text-[#95621f]":result.severity==="no_data"?"bg-[#f3f4f1] text-[#788579]":"bg-[#edf6ee] text-[#3b7a4c]")}>{target.is_active ? result.label : "Paused"}</span></div>
              <p className="mt-2 text-xs text-[#53665a]">{target.description}</p>
              <p className="mt-2 text-[10px] text-[#87948a]">Owner: {target.owner_team || "No team"} · {target.owner_user_id ? shortId(target.owner_user_id) : "No individual owner"} · Warning {target.warning_threshold_pct}% / Critical {target.critical_threshold_pct}%</p>
              <div className="mt-3 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] text-[#87948a]">Actual / target</p><p className="mt-1 text-lg font-semibold text-[#315e45]">{actual?.actual_value === null || actual?.actual_value === undefined ? "—" : number(Number(actual.actual_value))} <span className="text-xs font-normal text-[#87948a]">/ {number(Number(target.target_value))} {target.unit}</span></p></div><div className="flex gap-2"><button type="button" onClick={() => editTarget(target)} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold">Edit</button><button type="button" disabled={busyId===target.id} onClick={() => void setTargetActive(target,!target.is_active)} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold disabled:opacity-50">{busyId===target.id?"Saving…":target.is_active?"Pause":"Reactivate"}</button></div></div>
              {result.progress !== null && target.is_active ? <div className="mt-3"><div className="mb-1 flex justify-between text-[9px] text-[#829087]"><span>Target attainment</span><span>{Math.round(result.progress)}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[#edf2ec]"><div className="h-full rounded-full bg-[#4d8b61]" style={{width:Math.min(100,result.progress)+"%"}}/></div></div> : null}
              {target.is_active && result.severity==="no_data" ? <p className="mt-2 text-[10px] text-[#9a7b52]">Live actual is not connected for this metric yet; no value is fabricated.</p> : null}
            </article>;
          })}
          {filteredTargets.length===0 ? <p className="rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">{targets.length===0?"No targets configured yet. Create the first KPI target to activate its live measurement.":"No KPI targets match this filter."}</p> : null}
        </div>
      </section>
    </div>

    <section id="kpi-action-form" className={card}>
      <div><h2 className="text-base font-semibold">Corrective action tracker</h2><p className="mt-1 text-xs text-[#87948a]">Create accountable follow-up tasks for KPI warnings and critical performance gaps.</p></div>
      <form onSubmit={createAction} className="mt-4 grid gap-3 lg:grid-cols-2">
        <label className="block text-xs font-semibold">Linked KPI<select required value={actionTargetId} onChange={event => setActionTargetId(event.target.value)} className={field}><option value="">Select KPI target</option>{activeTargets.map(target => <option key={target.id} value={target.id}>{target.display_name} · {target.period}</option>)}</select></label>
        <label className="block text-xs font-semibold">Action title<input required minLength={3} maxLength={160} value={actionTitle} onChange={event => setActionTitle(event.target.value)} placeholder="What needs to be improved?" className={field}/></label>
        <label className="block text-xs font-semibold lg:col-span-2">Action details<textarea rows={2} maxLength={2000} value={actionDescription} onChange={event => setActionDescription(event.target.value)} placeholder="Describe the corrective step and expected result…" className={field}/></label>
        <label className="block text-xs font-semibold">Priority<select value={actionPriority} onChange={event => setActionPriority(event.target.value)} className={field}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>
        <label className="block text-xs font-semibold">Assign to<select value={actionAssignee} onChange={event => setActionAssignee(event.target.value)} className={field}><option value="">Unassigned</option>{activeStaff.map(person => <option key={person.user_id} value={person.user_id}>{person.staff_role.replaceAll("_"," ")} · {shortId(person.user_id)}</option>)}</select></label>
        <label className="block text-xs font-semibold">Due date<input type="date" value={actionDueDate} onChange={event => setActionDueDate(event.target.value)} className={field}/></label>
        <div className="flex items-end"><button type="submit" disabled={actionBusy || activeTargets.length===0} className="w-full rounded-xl bg-[#1d4932] px-5 py-3 text-xs font-semibold text-white disabled:opacity-50">{actionBusy?"Saving…":"Create action"}</button></div>
      </form>
      {actionError ? <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-800">{actionError}</p> : null}
      {actionNotice ? <p role="status" className="mt-3 rounded-xl bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{actionNotice}</p> : null}
      <div className="mt-5 space-y-3">
        {actionsLoading ? <p className="text-xs text-[#87948a]">Loading actions…</p> : actions.map(action => {
          const target = targets.find(item => item.id===action.target_id);
          const overdue = action.status!=="completed" && action.due_date && action.due_date < new Date().toISOString().slice(0,10);
          return <article key={action.id} className="rounded-xl border border-[#edf1ec] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold">{action.title}</p><p className="mt-1 text-[10px] text-[#87948a]">{target?.display_name ?? "KPI target"} · {action.priority.toUpperCase()} · {action.due_date ? "Due "+action.due_date : "No due date"}</p></div><span className={"rounded-full px-2.5 py-1 text-[9px] font-semibold "+(overdue?"bg-[#fff0ed] text-[#a33c2b]":"bg-[#f3f4f1] text-[#788579]")}>{overdue?"Overdue":action.status.replaceAll("_"," ")}</span></div>
            {action.description ? <p className="mt-2 text-xs text-[#657568]">{action.description}</p> : null}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] text-[#87948a]">Assigned: {action.assigned_to ? shortId(action.assigned_to) : "Unassigned"}</p><div className="flex gap-2">{action.status!=="completed" ? <><button type="button" disabled={busyId===action.id} onClick={() => void changeActionStatus(action,"in_progress")} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold">In progress</button><button type="button" disabled={busyId===action.id} onClick={() => void changeActionStatus(action,"blocked")} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold">Blocked</button><button type="button" disabled={busyId===action.id} onClick={() => void changeActionStatus(action,"completed")} className="rounded-lg bg-[#edf6ee] px-3 py-2 text-[10px] font-semibold text-[#3b7a4c]">Complete</button></> : <button type="button" disabled={busyId===action.id} onClick={() => void changeActionStatus(action,"open")} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold">Reopen</button>}</div></div>
          </article>;
        })}
        {!actionsLoading && actions.length===0 ? <p className="rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">No corrective actions yet. Create one from a KPI alert or use the form above.</p> : null}
      </div>
    </section>

    <section className={card}>
      <h3 className="text-sm font-semibold">Available live KPI catalogue</h3>
      <p className="mt-1 text-xs text-[#87948a]">Only source-backed metrics are offered. KPI values are not fabricated.</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{metrics.map(metric => <article key={metric.key} className="rounded-xl border border-[#edf1ec] p-3"><p className="text-xs font-semibold">{metric.name}</p><p className="mt-1 text-[10px] text-[#87948a]">{metric.category} · {metric.unit}</p><p className="mt-2 text-[10px] leading-4 text-[#657568]">{metric.description}</p></article>)}</div>
    </section>
  </div>;
}
