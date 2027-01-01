import React, { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type StaffRow = {
  user_id: string;
  staff_role: string;
  permissions: string[];
  grant_status: string;
  grant_reason: string;
};

type AuditRow = {
  id: string;
  actor_user_id: string | null;
  target_user_id: string | null;
  action: string;
  reason: string;
  created_at: string;
};
type StaffCandidate = {
  user_id: string;
  email: string | null;
  created_at: string;
  last_sign_in_at: string | null;
};

const roles = [
  ["operations_admin", "Operations Admin"],
  ["support_disputes_admin", "Support & Disputes Admin"],
  ["finance_admin", "Finance Admin"],
  ["catalogue_admin", "Catalogue Admin"],
  ["analytics_kpi_admin", "Analytics & KPI Admin"],
  ["auditor", "Read-only Auditor"],
] as const;

export default function CompanyAdminStaffAccess({
  staff,
  onChanged,
}: {
  staff: StaffRow[];
  onChanged: () => Promise<void>;
}) {
  const [rolesByUser, setRolesByUser] = useState<Record<string, string>>({});
  const [reasonsByUser, setReasonsByUser] = useState<Record<string, string>>({});
  const [busyUser, setBusyUser] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState("");
  const [candidates, setCandidates] = useState<StaffCandidate[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(true);
  const [candidateError, setCandidateError] = useState("");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  async function loadAudit() {
    setAuditLoading(true);
    setAuditError("");
    try {
      const { data, error: rpcError } = await getSupabaseClient()
        .rpc("list_lokli_company_admin_audit_events", { p_limit: 100 });
      if (rpcError) throw rpcError;
      setAudit((data ?? []) as AuditRow[]);
    } catch (cause) {
      setAuditError(cause instanceof Error ? cause.message : "Audit history could not be loaded.");
    } finally {
      setAuditLoading(false);
    }
  }

  async function loadCandidates() {
    setCandidatesLoading(true);
    setCandidateError("");
    try {
      const { data: grant, error: grantError } = await getSupabaseClient().rpc("get_lokli_company_admin_grant");
      if (grantError) throw grantError;
      if (grant?.staff_role !== "super_admin") {
        setIsSuperAdmin(false);
        setCandidates([]);
        return;
      }
      setIsSuperAdmin(true);
      const { data, error: invokeError } = await getSupabaseClient().functions.invoke(
        "lokli-company-admin-staff",
        { body: { action: "list" } },
      );
      if (invokeError) throw invokeError;
      if (data?.error) throw new Error(data.detail ? `${data.error}: ${data.detail}` : data.error);
      setCandidates((data?.candidates ?? []) as StaffCandidate[]);
    } catch (cause) {
      setCandidateError(cause instanceof Error ? cause.message : "Eligible staff identities could not be loaded.");
    } finally {
      setCandidatesLoading(false);
    }
  }

  useEffect(() => {
    void loadAudit();
    void loadCandidates();
  }, []);

  async function act(userId: string, action: "grant" | "revoke") {
    setError("");
    setNotice("");
    if (!isSuperAdmin) {
      setError("Super Admin access is required to change Company Staff permissions.");
      return;
    }
    const reason = (reasonsByUser[userId] ?? "").trim();
    if (reason.length < 5) {
      setError("Enter a reason with at least 5 characters before changing access.");
      return;
    }
    setBusyUser(userId);
    try {
      const { data, error: invokeError } = await getSupabaseClient().functions.invoke(
        "lokli-company-admin-staff",
        {
          body: action === "grant"
            ? { action, targetUserId: userId, staffRole: rolesByUser[userId] ?? "auditor", reason }
            : { action, targetUserId: userId, reason },
        },
      );
      if (invokeError) throw invokeError;
      if (data?.error) throw new Error(data.detail ? `${data.error}: ${data.detail}` : data.error);
      setNotice(action === "grant" ? "Staff permissions updated and audit logged." : "Staff access revoked and audit logged.");
      await onChanged();
      await loadAudit();
      await loadCandidates();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Staff access update failed.");
    } finally {
      setBusyUser("");
    }
  }

  return <section className="mb-4 rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-base font-semibold">Staff access control</h2><p className="mt-1 text-xs text-[#87948a]">Grant access to eligible existing Company Staff identities, change roles or revoke access. Every change requires a reason and is audit logged. This does not create accounts or change the sign-in flow.</p></div>
      <span className="rounded-full bg-[#eef4ed] px-3 py-1 text-[10px] font-semibold text-[#47704e]">Super Admin only</span>
    </div>
    {error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p> : null}
    {notice ? <p role="status" className="mt-4 rounded-xl bg-[#f0f7ef] p-3 text-xs text-[#315e45]">{notice}</p> : null}
    <div className="mt-4 space-y-3">
      {staff.map(member => <article key={member.user_id} className="grid gap-3 rounded-xl border border-[#edf1ec] p-3 lg:grid-cols-[minmax(0,1fr)_190px_minmax(190px,.8fr)_auto_auto] lg:items-center">
        <div className="min-w-0"><p className="break-all font-mono text-[11px] font-semibold text-[#435648]">{member.user_id}</p><p className="mt-1 text-[10px] capitalize text-[#849087]">{member.staff_role.replaceAll("_", " ")} · {member.grant_status}</p>
          <p className="mt-1 text-[10px] leading-5 text-[#849087]">{member.permissions.join(" · ") || "No additional permissions"}</p></div>
        <select aria-label="Staff role" value={rolesByUser[member.user_id] ?? (roles.some(([value]) => value === member.staff_role) ? member.staff_role : "auditor")} onChange={event => setRolesByUser(current => ({ ...current, [member.user_id]: event.target.value }))} className="rounded-lg border border-[#dfe7df] bg-white px-2.5 py-2 text-xs">
          {roles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <input aria-label="Reason for access change" value={reasonsByUser[member.user_id] ?? ""} onChange={event => setReasonsByUser(current => ({ ...current, [member.user_id]: event.target.value }))} placeholder="Reason (required)" maxLength={1000} className="rounded-lg border border-[#dfe7df] px-3 py-2 text-xs"/>
        <button type="button" disabled={Boolean(busyUser) || !isSuperAdmin} onClick={() => void act(member.user_id, "grant")} className="rounded-lg bg-[#1d4932] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busyUser === member.user_id ? "Saving…" : "Apply role"}</button>
        <button type="button" disabled={Boolean(busyUser) || !isSuperAdmin || member.grant_status !== "active"} onClick={() => void act(member.user_id, "revoke")} className="rounded-lg border border-[#efd8d4] px-3 py-2 text-xs font-semibold text-[#a04b40] disabled:opacity-40">Revoke</button>
      </article>)}
      {staff.length === 0 ? <p className="rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#89958b]">No staff grants are available to manage.</p> : null}
    </div>

    {isSuperAdmin ? <div className="mt-7 border-t border-[#edf1ec] pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-sm font-semibold">Eligible Company Staff identities</h3><p className="mt-1 text-xs text-[#87948a]">Existing development identities marked as Company Staff that do not yet have an Admin grant. No account or invitation is created here.</p></div>
        <button type="button" onClick={() => void loadCandidates()} disabled={candidatesLoading} className="rounded-lg border border-[#dfe7df] px-3 py-2 text-xs font-semibold disabled:opacity-50">{candidatesLoading ? "Loading…" : "Refresh candidates"}</button>
      </div>
      {candidateError ? <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Eligible staff directory unavailable: {candidateError}</p> : null}
      {candidatesLoading ? <p className="mt-3 text-xs text-[#87948a]">Loading eligible identities…</p> : candidates.length === 0 ? <p className="mt-3 rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#89958b]">No unassigned Company Staff identities are available. Existing grants remain manageable above.</p> : (
        <div className="mt-3 space-y-3">
          {candidates.map(member => <article key={member.user_id} className="grid gap-3 rounded-xl border border-[#edf1ec] p-3 lg:grid-cols-[minmax(0,1fr)_190px_minmax(190px,.8fr)_auto] lg:items-center">
            <div className="min-w-0"><p className="break-all text-xs font-semibold text-[#435648]">{member.email || "Email unavailable"}</p><p className="mt-1 break-all font-mono text-[10px] text-[#849087]">{member.user_id}</p><p className="mt-1 text-[10px] text-[#9aa69c]">Created {new Date(member.created_at).toLocaleDateString("en-IN")} · {member.last_sign_in_at ? "Last sign-in " + new Date(member.last_sign_in_at).toLocaleDateString("en-IN") : "Never signed in"}</p></div>
            <select aria-label="New staff role" value={rolesByUser[member.user_id] ?? "auditor"} onChange={event => setRolesByUser(current => ({ ...current, [member.user_id]: event.target.value }))} className="rounded-lg border border-[#dfe7df] bg-white px-2.5 py-2 text-xs">
              {roles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <input aria-label="Reason for granting staff access" value={reasonsByUser[member.user_id] ?? ""} onChange={event => setReasonsByUser(current => ({ ...current, [member.user_id]: event.target.value }))} placeholder="Reason (required)" maxLength={1000} className="rounded-lg border border-[#dfe7df] px-3 py-2 text-xs"/>
            <button type="button" disabled={Boolean(busyUser) || !isSuperAdmin || (reasonsByUser[member.user_id] ?? "").trim().length < 5} onClick={() => void act(member.user_id, "grant")} className="rounded-lg bg-[#1d4932] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busyUser === member.user_id ? "Saving…" : "Grant access"}</button>
          </article>)}
        </div>
      )}
    </div> : null}

    <div className="mt-7 border-t border-[#edf1ec] pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-sm font-semibold">Staff access audit history</h3><p className="mt-1 text-xs text-[#87948a]">Latest 100 privileged access events. Records are read-only and append-only.</p></div>
        <button type="button" onClick={() => void loadAudit()} disabled={auditLoading} className="rounded-lg border border-[#dfe7df] px-3 py-2 text-xs font-semibold disabled:opacity-50">{auditLoading ? "Loading…" : "Refresh history"}</button>
      </div>
      {auditError ? <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Audit history unavailable: {auditError}</p> : null}
      {auditLoading ? <p className="mt-3 text-xs text-[#87948a]">Loading audit history…</p> : audit.length === 0 ? <p className="mt-3 rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#89958b]">No access events recorded yet.</p> : (
        <div className="mt-3 max-h-96 space-y-2 overflow-y-auto">
          {audit.map(event => <article key={event.id} className="rounded-xl border border-[#edf1ec] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#435648]">{event.action.replaceAll(".", " · ").replaceAll("_", " ")}</p>
              <time className="text-[10px] text-[#87948a]" dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
            </div>
            <p className="mt-1 break-all text-[10px] text-[#68766c]">Actor: {event.actor_user_id ?? "System"} · Target: {event.target_user_id ?? "—"}</p>
            <p className="mt-1 text-xs text-[#526156]">Reason: {event.reason}</p>
          </article>)}
        </div>
      )}
    </div>
  </section>;
}
