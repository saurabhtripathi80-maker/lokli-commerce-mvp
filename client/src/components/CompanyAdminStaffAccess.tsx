import React, { useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type StaffRow = {
  user_id: string;
  staff_role: string;
  permissions: string[];
  grant_status: string;
  grant_reason: string;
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

  async function act(userId: string, action: "grant" | "revoke") {
    setError("");
    setNotice("");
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
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Staff access update failed.");
    } finally {
      setBusyUser("");
    }
  }

  return <section className="mb-4 rounded-2xl border border-[#e3eae2] bg-white p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-base font-semibold">Staff access control</h2><p className="mt-1 text-xs text-[#87948a]">Change or revoke existing company staff grants. Every action requires a reason and is audit logged.</p></div>
      <span className="rounded-full bg-[#eef4ed] px-3 py-1 text-[10px] font-semibold text-[#47704e]">Super Admin only</span>
    </div>
    {error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p> : null}
    {notice ? <p role="status" className="mt-4 rounded-xl bg-[#f0f7ef] p-3 text-xs text-[#315e45]">{notice}</p> : null}
    <div className="mt-4 space-y-3">
      {staff.map(member => <article key={member.user_id} className="grid gap-3 rounded-xl border border-[#edf1ec] p-3 lg:grid-cols-[minmax(0,1fr)_190px_minmax(190px,.8fr)_auto_auto] lg:items-center">
        <div className="min-w-0"><p className="break-all font-mono text-[11px] font-semibold text-[#435648]">{member.user_id}</p><p className="mt-1 text-[10px] capitalize text-[#849087]">{member.staff_role.replaceAll("_", " ")} · {member.grant_status}</p></div>
        <select aria-label="Staff role" value={rolesByUser[member.user_id] ?? (roles.some(([value]) => value === member.staff_role) ? member.staff_role : "auditor")} onChange={event => setRolesByUser(current => ({ ...current, [member.user_id]: event.target.value }))} className="rounded-lg border border-[#dfe7df] bg-white px-2.5 py-2 text-xs">
          {roles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <input aria-label="Reason for access change" value={reasonsByUser[member.user_id] ?? ""} onChange={event => setReasonsByUser(current => ({ ...current, [member.user_id]: event.target.value }))} placeholder="Reason (required)" maxLength={1000} className="rounded-lg border border-[#dfe7df] px-3 py-2 text-xs"/>
        <button type="button" disabled={Boolean(busyUser)} onClick={() => void act(member.user_id, "grant")} className="rounded-lg bg-[#1d4932] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busyUser === member.user_id ? "Saving…" : "Apply role"}</button>
        <button type="button" disabled={Boolean(busyUser) || member.grant_status !== "active"} onClick={() => void act(member.user_id, "revoke")} className="rounded-lg border border-[#efd8d4] px-3 py-2 text-xs font-semibold text-[#a04b40] disabled:opacity-40">Revoke</button>
      </article>)}
      {staff.length === 0 ? <p className="rounded-xl bg-[#f6f8f5] p-4 text-xs text-[#89958b]">No staff grants are available to manage.</p> : null}
    </div>
  </section>;
}
