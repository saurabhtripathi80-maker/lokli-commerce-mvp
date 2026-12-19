import React, { useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type KpiActual = {
  metric_key: string;
  display_name: string;
  period: string;
  target_value: number;
  target_unit: string;
  actual_value: number | null;
  actual_unit: string | null;
  source_status: string;
};
type KpiTarget = {
  id: string;
  metric_key: string;
  display_name: string;
  description: string;
  target_value: number;
  unit: string;
  period: string;
  is_active: boolean;
  updated_at?: string;
};
type MetricDefinition = {
  key: string;
  name: string;
  unit: string;
  category: string;
  description: string;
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

function evaluate(target: KpiTarget, actual: KpiActual | undefined) {
  if (!actual || actual.actual_value === null || actual.source_status !== "live") {
    return { label: "Awaiting live data", tone: "bg-[#f3f4f1] text-[#788579]", progress: null as number | null, achieved: false };
  }
  const definition = metrics.find(metric => metric.key === target.metric_key);
  const value = Number(actual.actual_value);
  const goal = Number(target.target_value);
  if (definition?.direction === "lower") {
    const achieved = value <= goal;
    const progress = value === 0 ? 100 : goal === 0 ? 0 : Math.min(100, goal / value * 100);
    return { label: achieved ? "Within target" : "Above limit", tone: achieved ? "bg-[#edf6ee] text-[#3b7a4c]" : "bg-[#fff3e8] text-[#a55b22]", progress, achieved };
  }
  const progress = goal > 0 ? Math.min(100, value / goal * 100) : null;
  const achieved = goal > 0 && value >= goal;
  return { label: achieved ? "Target achieved" : "In progress", tone: achieved ? "bg-[#edf6ee] text-[#3b7a4c]" : "bg-[#f3f4f1] text-[#788579]", progress, achieved };
}

export default function CompanyAdminKpiManagement({
  targets, actuals, onSaved,
}: {
  targets: KpiTarget[];
  actuals: KpiActual[];
  onSaved: () => Promise<void> | void;
}) {
  const [metricKey, setMetricKey] = useState(metrics[0].key);
  const [displayName, setDisplayName] = useState(metrics[0].name);
  const [description, setDescription] = useState(metrics[0].description);
  const [targetValue, setTargetValue] = useState("");
  const [unit, setUnit] = useState(metrics[0].unit);
  const [period, setPeriod] = useState("monthly");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);

  const filteredTargets = useMemo(() => targets.filter(target =>
    (showInactive || target.is_active) &&
    (target.display_name.toLowerCase().includes(search.toLowerCase()) ||
      target.metric_key.toLowerCase().includes(search.toLowerCase()) ||
      target.period.toLowerCase().includes(search.toLowerCase()))
  ), [targets, search, showInactive]);
  const activeTargets = targets.filter(target => target.is_active);
  const liveTargets = activeTargets.filter(target => {
    const actual = actuals.find(item => item.metric_key === target.metric_key && item.period === target.period);
    return actual?.source_status === "live" && actual.actual_value !== null;
  });
  const achievedTargets = activeTargets.filter(target => {
    const actual = actuals.find(item => item.metric_key === target.metric_key && item.period === target.period);
    return evaluate(target, actual).achieved;
  });

  function selectMetric(key: string) {
    const definition = metrics.find(metric => metric.key === key);
    if (!definition) return;
    setMetricKey(key);
    setDisplayName(definition.name);
    setDescription(definition.description);
    setUnit(definition.unit);
  }

  function editTarget(target: KpiTarget) {
    const definition = metrics.find(metric => metric.key === target.metric_key);
    if (!definition) {
      setError("This older custom KPI is not in the supported live metric catalogue and cannot be edited in this screen.");
      return;
    }
    setEditingId(target.id);
    setMetricKey(target.metric_key);
    setDisplayName(target.display_name);
    setDescription(target.description);
    setTargetValue(String(target.target_value));
    setUnit(target.unit);
    setPeriod(target.period);
    setError("");
    setNotice("");
  }

  function resetForm() {
    setEditingId(null);
    setMetricKey(metrics[0].key);
    setDisplayName(metrics[0].name);
    setDescription(metrics[0].description);
    setTargetValue("");
    setUnit(metrics[0].unit);
    setPeriod("monthly");
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const value = Number(targetValue);
    if (!Number.isFinite(value) || value < 0) {
      setError("Enter a valid target value greater than or equal to zero.");
      return;
    }
    setBusy(true);
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("upsert_lokli_company_kpi_target", {
        p_metric_key: metricKey,
        p_display_name: displayName.trim(),
        p_description: description.trim(),
        p_target_value: value,
        p_unit: unit.trim(),
        p_period: period,
        p_is_active: true,
      });
      if (rpcError) throw rpcError;
      setNotice("KPI target saved and audit logged.");
      resetForm();
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save KPI target.");
    } finally {
      setBusy(false);
    }
  }

  async function setTargetActive(target: KpiTarget, active: boolean) {
    setError("");
    setNotice("");
    setBusyId(target.id);
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("upsert_lokli_company_kpi_target", {
        p_metric_key: target.metric_key,
        p_display_name: target.display_name,
        p_description: target.description,
        p_target_value: Number(target.target_value),
        p_unit: target.unit,
        p_period: target.period,
        p_is_active: active,
      });
      if (rpcError) throw rpcError;
      setNotice(active ? "KPI target reactivated." : "KPI target paused. Historical configuration is preserved.");
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update KPI target.");
    } finally {
      setBusyId(null);
    }
  }

  return <div className="mt-7 space-y-5">
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[
        ["Configured targets", activeTargets.length],
        ["Live measurements", liveTargets.length],
        ["Targets achieved", achievedTargets.length],
        ["Need data connection", activeTargets.length - liveTargets.length],
      ].map(([label, value]) => <article key={String(label)} className={card}>
        <p className="text-[10px] font-bold uppercase tracking-wide text-[#87948a]">{label}</p>
        <p className="mt-2 text-2xl font-semibold text-[#1d4932]">{number(Number(value))}</p>
      </article>)}
    </section>

    <div className="grid gap-4 2xl:grid-cols-[.85fr_1.15fr]">
      <form onSubmit={save} className={card}>
        <div className="flex items-center gap-2"><h2 className="text-base font-semibold">{editingId ? "Update KPI target" : "Create KPI target"}</h2></div>
        <p className="mt-1 text-xs text-[#87948a]">Choose a supported Lokli metric, set its target and reporting period. Each period is saved separately.</p>
        <label className="mt-5 block text-xs font-semibold">KPI metric
          <select required value={metricKey} onChange={event => selectMetric(event.target.value)} className={field}>
            {metrics.map(metric => <option key={metric.key} value={metric.key}>{metric.category} · {metric.name}</option>)}
          </select>
        </label>
        <label className="mt-3 block text-xs font-semibold">Display name
          <input required minLength={2} maxLength={120} value={displayName} onChange={event => setDisplayName(event.target.value)} className={field}/>
        </label>
        <label className="mt-3 block text-xs font-semibold">Definition / calculation
          <textarea required maxLength={1000} rows={3} value={description} onChange={event => setDescription(event.target.value)} className={field}/>
        </label>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block text-xs font-semibold">Target value
            <input required type="number" min="0" step="0.01" value={targetValue} onChange={event => setTargetValue(event.target.value)} placeholder="Enter target" className={field}/>
          </label>
          <label className="block text-xs font-semibold">Unit
            <input required maxLength={32} value={unit} onChange={event => setUnit(event.target.value)} className={field}/>
          </label>
        </div>
        <label className="mt-3 block text-xs font-semibold">Reporting period
          <select value={period} onChange={event => setPeriod(event.target.value)} className={field}>
            {periods.map(value => <option key={value} value={value}>{value.charAt(0).toUpperCase()+value.slice(1)}</option>)}
          </select>
        </label>
        {error ? <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p> : null}
        {notice ? <p role="status" className="mt-3 rounded-xl bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p> : null}
        <div className="mt-5 flex gap-2">
          <button type="submit" disabled={busy} className="flex-1 rounded-xl bg-[#1d4932] px-5 py-3 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : editingId ? "Update target" : "Save target"}</button>
          {editingId ? <button type="button" onClick={resetForm} className="rounded-xl border border-[#dce3d8] px-4 py-3 text-xs font-semibold">Cancel</button> : null}
        </div>
      </form>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-base font-semibold">KPI scorecard & target library</h2><p className="mt-1 text-xs text-[#87948a]">Live actuals are compared with the matching reporting-period target.</p></div>
          <span className="rounded-full bg-[#f1f5f0] px-3 py-1 text-[10px] font-semibold text-[#66806a]">{activeTargets.length} active</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search KPI or period…" className={field+" min-w-[180px] flex-1"}/>
          <button type="button" onClick={() => setShowInactive(value => !value)} className="rounded-xl border border-[#dce3d8] px-3 py-2 text-xs font-semibold">{showInactive ? "Hide paused" : "Show paused"}</button>
        </div>
        <div className="mt-4 space-y-3">
          {filteredTargets.map(target => {
            const actual = actuals.find(item => item.metric_key === target.metric_key && item.period === target.period);
            const state = evaluate(target, actual);
            const metric = metrics.find(item => item.key === target.metric_key);
            return <article key={target.id} className="rounded-xl border border-[#edf1ec] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0"><p className="text-sm font-semibold">{target.display_name}</p><p className="mt-1 text-[10px] text-[#87948a]">{target.metric_key} · {target.period} · {metric?.category ?? "Custom KPI"}</p></div>
                <span className={"rounded-full px-2.5 py-1 text-[9px] font-semibold "+(target.is_active ? state.tone : "bg-[#f3f4f1] text-[#879187]")}>{target.is_active ? state.label : "Paused"}</span>
              </div>
              <p className="mt-2 text-xs text-[#53665a]">{target.description || metric?.description || "No definition provided."}</p>
              <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                <div><p className="text-[10px] text-[#87948a]">Actual / target</p><p className="mt-1 text-lg font-semibold text-[#315e45]">{actual?.actual_value === null || actual?.actual_value === undefined ? "—" : number(Number(actual.actual_value))} <span className="text-xs font-normal text-[#87948a]">/ {number(Number(target.target_value))} {target.unit}</span></p></div>
                <div className="flex gap-2"><button type="button" onClick={() => editTarget(target)} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold">Edit</button><button type="button" disabled={busyId === target.id} onClick={() => void setTargetActive(target, !target.is_active)} className="rounded-lg border border-[#dce3d8] px-3 py-2 text-[10px] font-semibold disabled:opacity-50">{busyId === target.id ? "Saving…" : target.is_active ? "Pause" : "Reactivate"}</button></div>
              </div>
              {state.progress !== null && target.is_active ? <div className="mt-3"><div className="mb-1 flex justify-between text-[9px] text-[#829087]"><span>Target progress</span><span>{Math.round(state.progress)}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[#edf2ec]"><div className="h-full rounded-full bg-[#4d8b61]" style={{width: state.progress+"%"}}/></div></div> : null}
              {target.is_active && (!actual || actual.actual_value === null || actual.source_status !== "live") ? <p className="mt-2 text-[10px] text-[#9a7b52]">Live actual is not connected for this metric yet; no value is fabricated.</p> : null}
            </article>;
          })}
          {filteredTargets.length === 0 ? <p className="rounded-xl bg-[#f6f8f5] p-5 text-xs text-[#89958b]">{targets.length === 0 ? "No targets configured yet. Create the first KPI target to activate its live measurement." : "No KPI targets match this filter."}</p> : null}
        </div>
      </section>
    </div>

    <section className={card}>
      <h3 className="text-sm font-semibold">Available live KPI catalogue</h3>
      <p className="mt-1 text-xs text-[#87948a]">These metrics currently have source-backed calculations in Lokli. Custom/manual KPIs can be added in a later phase once a reliable measurement source is defined.</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map(metric => <article key={metric.key} className="rounded-xl border border-[#edf1ec] p-3"><p className="text-xs font-semibold">{metric.name}</p><p className="mt-1 text-[10px] text-[#87948a]">{metric.category} · {metric.unit}</p><p className="mt-2 text-[10px] leading-4 text-[#657568]">{metric.description}</p></article>)}
      </div>
    </section>
  </div>;
}
