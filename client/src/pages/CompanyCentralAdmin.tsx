import React, { useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, LockKeyhole, ShieldCheck, Target, Users, ClipboardList, RefreshCw, MessageCircle } from "lucide-react";
import { LokliMark } from "@/components/LokliMark";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { trpc } from "@/lib/trpc";
import { getSupabaseClient } from "@/lib/supabase";

type KpiTarget = {
  id: string;
  metric_key: string;
  display_name: string;
  description: string;
  target_value: number;
  unit: string;
  period: "daily" | "weekly" | "monthly" | "quarterly" | "yearly";
  is_active: boolean;
  updated_at: string;
};

type StaffGrant = {
  user_id: string;
  staff_role: string;
  permissions: string[];
  grant_status: string;
  grant_reason: string;
  granted_at: string;
  revoked_at: string | null;
};

type AuditEvent = {
  id: string;
  actor_user_id: string | null;
  target_user_id: string | null;
  action: string;
  reason: string;
  created_at: string;
};

type PlatformDispute = {
  id: string;
  case_number: string;
  claimant_user_id: string;
  claimant_role: string;
  claimant_organization_id: string | null;
  claimant_organization_name: string | null;
  respondent_user_id: string | null;
  respondent_organization_id: string | null;
  respondent_organization_name: string | null;
  category: string;
  subject: string;
  description: string;
  reference_type: string | null;
  reference_id: string | null;
  source_dispute_id: string | null;
  status: "open" | "under_review" | "awaiting_response" | "resolved" | "closed";
  priority: "low" | "normal" | "high" | "urgent";
  assigned_admin_user_id: string | null;
  resolution_note: string | null;
  created_at: string;
  updated_at: string;
};

type PlatformDisputeMessage = {
  id: string;
  author_user_id: string | null;
  author_role: string;
  visibility: "participants" | "internal";
  body: string;
  created_at: string;
};

type KpiActual = {
  metric_key: string;
  actual_value: number | string | null;
  actual_unit: string | null;
  source_status: "live" | "not_supported";
  period_start: string;
  period_end: string;
};

const companyPermissionGroups = [
  {
    title: "Company governance",
    items: [
      { key: "staff.manage", label: "Manage staff access", detail: "Grant and revoke delegated Company Admin roles." },
      { key: "audit.read", label: "Read audit trail", detail: "View recorded Company Admin actions." },
    ],
  },
  {
    title: "KPI governance",
    items: [
      { key: "kpi.read", label: "Read KPI targets", detail: "View company KPI definitions and targets." },
      { key: "kpi.manage", label: "Manage KPI targets", detail: "Create and update company KPI targets." },
    ],
  },
  {
    title: "Support & disputes",
    items: [
      { key: "support.disputes.read", label: "Read dispute cases", detail: "View participant cases and conversations." },
      { key: "support.disputes.manage", label: "Manage dispute cases", detail: "Assign, update, reply and add internal case notes." },
    ],
  },
] as const;

const emptyStaffGrantForm = {
  userId: "",
  staffRole: "operations_admin" as const,
  permissions: [] as string[],
  reason: "",
};

const emptyKpiForm = {
  metricKey: "",
  displayName: "",
  description: "",
  targetValue: "",
  unit: "count",
  period: "monthly" as KpiTarget["period"],
  isActive: true,
};

function Panel({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#dce3d8] bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e8efe5] text-[#315e45]">{icon}</div>
        <h2 className="text-lg font-semibold text-[#203e31]">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export default function CompanyCentralAdmin() {
  const { configured, loading, user } = useSupabaseAuth();
  const access = trpc.companyAdmin.access.useQuery(undefined, { enabled: configured && Boolean(user), retry: false });
  const canAccess = Boolean(access.data);
  const role = access.data?.staffRole ?? "";
  const permissions = access.data?.permissions ?? [];
  const canManageKpis = role === "super_admin" || permissions.includes("kpi.manage");
  const canReadKpis = role === "super_admin" || permissions.includes("kpi.read") || canManageKpis;
  const canManageStaff = role === "super_admin" || permissions.includes("staff.manage");
  const canReadAudit = role === "super_admin" || permissions.includes("audit.read");
  const canReadDisputes = role === "super_admin" || permissions.includes("support.disputes.read") || permissions.includes("support.disputes.manage");
  const canManageDisputes = role === "super_admin" || permissions.includes("support.disputes.manage");

  const targets = trpc.companyAdmin.kpiTargets.useQuery(undefined, { enabled: canAccess && canReadKpis, retry: false });
  const kpiActuals = trpc.companyAdmin.kpiActuals.useQuery(undefined, { enabled: canAccess && canReadKpis, retry: false });
  const staff = trpc.companyAdmin.staff.useQuery(undefined, { enabled: canAccess && canManageStaff, retry: false });
  const audit = trpc.companyAdmin.auditEvents.useQuery({ limit: 50 }, { enabled: canAccess && canReadAudit, retry: false });
  const disputes = trpc.companyAdmin.disputes.useQuery({ limit: 100 }, { enabled: canAccess && canReadDisputes, retry: false });
  const [selectedDisputeId, setSelectedDisputeId] = useState("");
  const selectedDispute = (disputes.data as PlatformDispute[] | undefined)?.find(item => item.id === selectedDisputeId)
    ?? (disputes.data as PlatformDispute[] | undefined)?.[0]
    ?? null;
  const disputeMessages = trpc.companyAdmin.disputeMessages.useQuery(
    { disputeId: selectedDispute?.id ?? "" },
    { enabled: canAccess && canReadDisputes && Boolean(selectedDispute?.id), retry: false },
  );
  const [disputeStatus, setDisputeStatus] = useState<PlatformDispute["status"]>("open");
  const [disputePriority, setDisputePriority] = useState<PlatformDispute["priority"]>("normal");
  const [disputeAssignee, setDisputeAssignee] = useState("");
  const [disputeResolutionNote, setDisputeResolutionNote] = useState("");
  const [disputeInternalNote, setDisputeInternalNote] = useState("");
  const [disputeReply, setDisputeReply] = useState("");
  const [disputeReplyVisibility, setDisputeReplyVisibility] = useState<"participants" | "internal">("participants");
  const [disputeMessage, setDisputeMessage] = useState("");
  const utils = trpc.useUtils();
  const grantStaff = trpc.companyAdmin.grantStaff.useMutation({
    onSuccess: async () => {
      await Promise.all([utils.companyAdmin.staff.invalidate(), utils.companyAdmin.auditEvents.invalidate()]);
      setStaffGrantForm(emptyStaffGrantForm);
      setStaffMessage("Company staff grant saved and audited.");
    },
    onError: error => setStaffMessage(error.message),
  });
  const revokeStaff = trpc.companyAdmin.revokeStaff.useMutation({
    onSuccess: async () => {
      await Promise.all([utils.companyAdmin.staff.invalidate(), utils.companyAdmin.auditEvents.invalidate()]);
      setStaffMessage("Company staff access revoked and audited.");
    },
    onError: error => setStaffMessage(error.message),
  });
  const updateDispute = trpc.companyAdmin.updateDispute.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.companyAdmin.disputes.invalidate(),
        utils.companyAdmin.disputeMessages.invalidate(),
        utils.companyAdmin.auditEvents.invalidate(),
      ]);
      setDisputeInternalNote("");
      setDisputeMessage("Case updated. The action and internal note are audited.");
    },
    onError: error => setDisputeMessage(error.message),
  });
  const addDisputeMessage = trpc.companyAdmin.addDisputeMessage.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.companyAdmin.disputes.invalidate(),
        utils.companyAdmin.disputeMessages.invalidate(),
        utils.companyAdmin.auditEvents.invalidate(),
      ]);
      setDisputeReply("");
      setDisputeMessage("Case message added and audited.");
    },
    onError: error => setDisputeMessage(error.message),
  });
  const saveTarget = trpc.companyAdmin.saveKpiTarget.useMutation({
    onSuccess: async () => {
      await Promise.all([utils.companyAdmin.kpiTargets.invalidate(), utils.companyAdmin.kpiActuals.invalidate()]);
      setForm(emptyKpiForm);
      setEditingMetricKey(null);
      setFormMessage("KPI target saved and audit event recorded.");
    },
    onError: (error) => setFormMessage(error.message),
  });

  const [bootstrapPassword, setBootstrapPassword] = useState("");
  const [bootstrapPasswordConfirm, setBootstrapPasswordConfirm] = useState("");
  const [bootstrapMessage, setBootstrapMessage] = useState("");
  const [bootstrapBusy, setBootstrapBusy] = useState(false);
  const [staffGrantForm, setStaffGrantForm] = useState(emptyStaffGrantForm);
  const [staffMessage, setStaffMessage] = useState("");
  const [form, setForm] = useState(emptyKpiForm);
  const [editingMetricKey, setEditingMetricKey] = useState<string | null>(null);
  const [formMessage, setFormMessage] = useState("");

  useEffect(() => {
    if (!selectedDispute) return;
    setDisputeStatus(selectedDispute.status);
    setDisputePriority(selectedDispute.priority);
    setDisputeAssignee(selectedDispute.assigned_admin_user_id ?? "");
    setDisputeResolutionNote(selectedDispute.resolution_note ?? "");
    setDisputeInternalNote("");
    setDisputeMessage("");
  }, [selectedDispute?.id, selectedDispute?.status, selectedDispute?.priority, selectedDispute?.assigned_admin_user_id, selectedDispute?.resolution_note]);

  const submitFirstAdminSetup = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBootstrapMessage("");
    if (bootstrapPassword.length < 12 || bootstrapPassword !== bootstrapPasswordConfirm) {
      setBootstrapMessage("Use a password of at least 12 characters and confirm it correctly.");
      return;
    }
    setBootstrapBusy(true);
    try {
      const supabase = getSupabaseClient();
      const { error: prepareError } = await supabase.rpc("prepare_lokli_company_admin_bootstrap", { p_email: "admin@lokli.com" });
      if (prepareError) throw new Error(prepareError.message);
      const { data, error } = await supabase.auth.signUp({
        email: "admin@lokli.com",
        password: bootstrapPassword,
        options: {
          emailRedirectTo: `${window.location.origin}/company-admin`,
          data: { full_name: "Lokli Company Admin" },
        },
      });
      if (error) throw error;
      setBootstrapPassword("");
      setBootstrapPasswordConfirm("");
      if (data.session && data.user?.email_confirmed_at) {
        const { error: claimError } = await supabase.rpc("claim_lokli_company_admin_bootstrap");
        if (claimError) throw new Error(claimError.message);
        await access.refetch();
        setBootstrapMessage("Company Super Admin account activated successfully.");
      } else {
        setBootstrapMessage("Verification email sent to admin@lokli.com. Verify the mailbox, then sign in here to activate Company Admin.");
      }
    } catch (error) {
      setBootstrapMessage(error instanceof Error ? error.message : "Company Admin setup could not be completed.");
    } finally {
      setBootstrapBusy(false);
    }
  };

  const claimFirstAdmin = async () => {
    setBootstrapMessage("");
    setBootstrapBusy(true);
    try {
      const { error } = await getSupabaseClient().rpc("claim_lokli_company_admin_bootstrap");
      if (error) throw error;
      await access.refetch();
      setBootstrapMessage("Company Super Admin account activated successfully.");
    } catch (error) {
      setBootstrapMessage(error instanceof Error ? error.message : "Company Admin activation failed.");
    } finally {
      setBootstrapBusy(false);
    }
  };

  const resendFirstAdminVerification = async () => {
    setBootstrapMessage("");
    setBootstrapBusy(true);
    try {
      const { error } = await getSupabaseClient().auth.resend({
        type: "signup",
        email: "admin@lokli.com",
        options: { emailRedirectTo: `${window.location.origin}/company-admin` },
      });
      if (error) throw error;
      setBootstrapMessage("A fresh verification email was requested for admin@lokli.com. Check the company mailbox and spam folder.");
    } catch (error) {
      setBootstrapMessage(error instanceof Error ? error.message : "Verification email could not be resent. Please try again later.");
    } finally {
      setBootstrapBusy(false);
    }
  };

  const submitDisputeUpdate = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedDispute) return;
    setDisputeMessage("");
    updateDispute.mutate({
      disputeId: selectedDispute.id,
      status: disputeStatus,
      priority: disputePriority,
      assignedAdminUserId: disputeAssignee.trim() || null,
      resolutionNote: disputeResolutionNote.trim(),
      internalNote: disputeInternalNote.trim() || undefined,
    });
  };

  const submitDisputeMessage = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedDispute || !disputeReply.trim()) return;
    setDisputeMessage("");
    addDisputeMessage.mutate({
      disputeId: selectedDispute.id,
      message: disputeReply.trim(),
      visibility: disputeReplyVisibility,
    });
  };

  const editTarget = (target: KpiTarget) => {
    setEditingMetricKey(target.metric_key);
    setForm({
      metricKey: target.metric_key,
      displayName: target.display_name,
      description: target.description ?? "",
      targetValue: String(target.target_value),
      unit: target.unit,
      period: target.period,
      isActive: target.is_active,
    });
    setFormMessage("");
  };

  const submitStaffGrant = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStaffMessage("");
    grantStaff.mutate({
      userId: staffGrantForm.userId.trim(),
      staffRole: staffGrantForm.staffRole,
      permissions: staffGrantForm.permissions,
      reason: staffGrantForm.reason.trim(),
    });
  };

  const submitTarget = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormMessage("");
    saveTarget.mutate({
      metricKey: form.metricKey.trim(),
      displayName: form.displayName.trim(),
      description: form.description,
      targetValue: Number(form.targetValue),
      unit: form.unit.trim(),
      period: form.period,
      isActive: form.isActive,
    });
  };

  return (
    <main className="min-h-screen bg-[#f7f8f2] px-4 py-8 text-[#203e31] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex items-center justify-between">
          <LokliMark />
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-[#617267]">
            <ArrowLeft className="h-4 w-4" /> Home
          </Link>
        </header>

        <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mono-face text-[10px] uppercase tracking-[.18em] text-[#66806a]">Lokli company workspace</p>
            <h1 className="display-face mt-2 text-4xl tracking-[-.05em] sm:text-5xl">Central Admin</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#657067]">
              Company-owned control centre for platform governance, KPI targets, staff access and audit.
            </p>
          </div>
          {canAccess && (
            <div className="rounded-xl border border-[#dce3d8] bg-white px-4 py-3 text-sm">
              <span className="text-[#788279]">Signed-in role</span>
              <p className="font-semibold capitalize text-[#315e45]">{role.replaceAll("_", " ")}</p>
            </div>
          )}
        </div>

        {loading || (Boolean(user) && access.isLoading) ? (
          <div className="mt-8 rounded-2xl border border-[#dce3d8] bg-white p-6 text-sm text-[#657067]">Verifying company authorization…</div>
        ) : !configured ? (
          <div className="mt-8 rounded-2xl border border-[#eadfc8] bg-[#fbf7ed] p-6">
            <div className="flex items-center gap-2 font-semibold text-[#775c28]"><LockKeyhole className="h-4 w-4" /> Supabase is not configured</div>
            <p className="mt-2 text-sm text-[#746b5a]">Company Admin requires the configured Supabase authentication service.</p>
          </div>
        ) : (!user || access.error || !canAccess) ? (
          <div className="mt-8 rounded-2xl border border-[#eadfc8] bg-[#fbf7ed] p-6">
            <div className="flex items-center gap-2 font-semibold text-[#775c28]"><LockKeyhole className="h-4 w-4" /> Sign-in required</div>
            <p className="mt-2 text-sm text-[#746b5a]">Sign-in alone does not grant Company Admin permissions. First Admin activation is restricted to the verified company mailbox and can happen only once.</p>
            <Link href="/auth?next=/company-admin" className="mt-5 inline-flex rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white">Sign in to Lokli</Link>
            {user?.email?.toLowerCase() === "admin@lokli.com" && user.email_confirmed_at && user.app_metadata?.lokli_identity_type === "company_staff" ? (
              <div className="mt-6 rounded-xl border border-[#dce3d8] bg-white p-4">
                <p className="text-sm font-semibold text-[#315e45]">Company mailbox identity verified</p>
                <p className="mt-2 text-xs leading-5 text-[#788279]">Activate the first Super Admin grant for this company identity. The database permits this only once.</p>
                <button type="button" disabled={bootstrapBusy} onClick={claimFirstAdmin} className="mt-4 rounded-full bg-[#203e31] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{bootstrapBusy ? "Activating…" : "Activate Company Super Admin"}</button>
                {bootstrapMessage && <p role="status" className="mt-3 text-xs text-[#617267]">{bootstrapMessage}</p>}
              </div>
            ) : user?.email?.toLowerCase() === "admin@lokli.com" && user.app_metadata?.lokli_identity_type === "company_staff" ? (
              <p role="status" className="mt-6 rounded-xl border border-[#dce3d8] bg-white p-4 text-xs leading-5 text-[#617267]">Please verify admin@lokli.com from the verification email before activating Company Admin access.</p>
            ) : user ? (
              <p role="status" className="mt-6 rounded-xl border border-[#dce3d8] bg-white p-4 text-xs leading-5 text-[#617267]">You are signed in with another Lokli account. Sign out first, then create the separate Company Admin identity using admin@lokli.com.</p>
            ) : (
              <details open className="mt-6 rounded-xl border border-[#dce3d8] bg-white p-4">
                <summary className="cursor-pointer text-sm font-semibold text-[#315e45]">First-time company setup</summary>
                <p className="mt-3 text-xs leading-5 text-[#788279]">This one-time setup is reserved for the Lokli company mailbox. The email is fixed to admin@lokli.com. Set your password here; Supabase sends a verification email. No bootstrap token is needed. Other Lokli accounts cannot claim this role.</p>
                <form onSubmit={submitFirstAdminSetup} className="mt-4 space-y-3">
                  <label className="block text-xs font-medium text-[#617267]">Company Admin email
                    <input readOnly value="admin@lokli.com" className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-[#f7f8f2] px-3 py-2 text-sm text-[#203e31]" />
                  </label>
                  <label className="block text-xs font-medium text-[#617267]">Set password (minimum 12 characters)
                    <input required type="password" autoComplete="new-password" minLength={12} maxLength={128} value={bootstrapPassword} onChange={event => setBootstrapPassword(event.target.value)} placeholder="Create a strong password" className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-sm text-[#203e31]" />
                  </label>
                  <label className="block text-xs font-medium text-[#617267]">Confirm password
                    <input required type="password" autoComplete="new-password" minLength={12} maxLength={128} value={bootstrapPasswordConfirm} onChange={event => setBootstrapPasswordConfirm(event.target.value)} placeholder="Enter the same password again" className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-sm text-[#203e31]" />
                  </label>
                  <button disabled={bootstrapBusy || bootstrapPassword.length < 12 || bootstrapPassword !== bootstrapPasswordConfirm} type="submit" className="rounded-full bg-[#203e31] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{bootstrapBusy ? "Creating secure Admin account…" : "Create first Company Admin account"}</button>
                  {bootstrapMessage && <p role="status" className="text-xs text-[#617267]">{bootstrapMessage}</p>}
                </form>
                <button type="button" disabled={bootstrapBusy} onClick={resendFirstAdminVerification} className="mt-3 rounded-full border border-[#dce3d8] px-4 py-2 text-xs font-semibold text-[#315e45] disabled:opacity-50">
                  {bootstrapBusy ? "Requesting…" : "Resend company verification email"}
                </button>
              </details>
            )}
          </div>
        ) : (
          <div className="mt-8 space-y-6">
            <div className="rounded-2xl border border-[#dce3d8] bg-[#edf4e9] p-4 text-sm text-[#315e45]">
              <div className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4" /> Private company authorization verified</div>
              <p className="mt-1 text-xs leading-5">This workspace is separate from participant profiles and store/organization memberships. Every protected API checks the private grant.</p>
            </div>

            {canReadKpis ? (
              <Panel title="KPI target management" icon={<Target className="h-5 w-5" />}>
                <p className="mb-4 text-xs leading-5 text-[#788279]">These are company-set targets. Live actual-versus-target metrics still require the remaining source-system integrations.</p>
                {canManageKpis && (
                  <form onSubmit={submitTarget} className="mb-6 grid grid-cols-1 gap-3 rounded-xl bg-[#f7f8f2] p-4 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="text-xs font-medium text-[#617267]">Metric key
                      <input required pattern="[a-z][a-z0-9_.-]{1,79}" disabled={Boolean(editingMetricKey)} value={form.metricKey} onChange={event => setForm(value => ({ ...value, metricKey: event.target.value }))} placeholder="retailers.active" className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-sm text-[#203e31]" />
                      <span className="mt-1 block text-[10px] leading-4 text-[#8a948b]">Live keys and units: orders.count (orders), gmv.inr (INR), customers.active (customers), retailers.active (retailers), suppliers.active (suppliers), disputes.open/resolved (cases), orders.delivered/cancelled (orders). Other keys remain target-only.</span>
                    </label>
                    <label className="text-xs font-medium text-[#617267]">Display name
                      <input required minLength={2} maxLength={120} value={form.displayName} onChange={event => setForm(value => ({ ...value, displayName: event.target.value }))} placeholder="Active retailers" className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-sm text-[#203e31]" />
                    </label>
                    <label className="text-xs font-medium text-[#617267]">Target value
                      <input required type="number" min="0" step="0.01" value={form.targetValue} onChange={event => setForm(value => ({ ...value, targetValue: event.target.value }))} placeholder="100" className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-sm text-[#203e31]" />
                    </label>
                    <label className="text-xs font-medium text-[#617267]">Unit
                      <input required maxLength={32} value={form.unit} onChange={event => setForm(value => ({ ...value, unit: event.target.value }))} placeholder="retailers" className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-sm text-[#203e31]" />
                    </label>
                    <label className="text-xs font-medium text-[#617267] sm:col-span-2">Description
                      <input maxLength={1000} value={form.description} onChange={event => setForm(value => ({ ...value, description: event.target.value }))} placeholder="How this KPI is defined" className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-sm text-[#203e31]" />
                    </label>
                    <label className="text-xs font-medium text-[#617267]">Period
                      <select value={form.period} onChange={event => setForm(value => ({ ...value, period: event.target.value as KpiTarget["period"] }))} className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-sm text-[#203e31]">
                        {["daily", "weekly", "monthly", "quarterly", "yearly"].map(period => <option key={period} value={period}>{period}</option>)}
                      </select>
                    </label>
                    <label className="flex items-center gap-2 self-end pb-2 text-xs text-[#617267]">
                      <input type="checkbox" checked={form.isActive} onChange={event => setForm(value => ({ ...value, isActive: event.target.checked }))} /> Active target
                    </label>
                    <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4">
                      <button disabled={saveTarget.isPending} type="submit" className="rounded-full bg-[#203e31] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saveTarget.isPending ? "Saving…" : editingMetricKey ? "Update target" : "Save target"}</button>
                      {(editingMetricKey || formMessage) && <button type="button" onClick={() => { setForm(emptyKpiForm); setEditingMetricKey(null); setFormMessage(""); }} className="rounded-full border border-[#dce3d8] px-4 py-2.5 text-sm text-[#617267]">Clear</button>}
                      {formMessage && <span role="status" className="text-xs text-[#617267]">{formMessage}</span>}
                    </div>
                  </form>
                )}
                {targets.isLoading ? <p className="text-sm text-[#788279]">Loading KPI targets…</p> : targets.error ? <p className="text-sm text-red-700">{targets.error.message}</p> : targets.data?.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-left text-sm">
                      <thead className="text-xs text-[#788279]"><tr><th className="pb-2">KPI</th><th className="pb-2">Actual</th><th className="pb-2">Target</th><th className="pb-2">Progress</th><th className="pb-2">Period</th><th className="pb-2">Status</th>{canManageKpis && <th className="pb-2">Action</th>}</tr></thead>
                      <tbody>{(targets.data as KpiTarget[]).map(target => {
                        const actual = (kpiActuals.data as KpiActual[] | undefined)?.find(item => item.metric_key === target.metric_key);
                        const actualValue = actual?.actual_value === null || actual?.actual_value === undefined ? null : Number(actual.actual_value);
                        const unitsMatch = Boolean(actual?.actual_unit && target.unit.trim().toLowerCase() === actual.actual_unit.toLowerCase());
                        const progress = actualValue !== null && unitsMatch && Number(target.target_value) > 0 ? Math.round((actualValue / Number(target.target_value)) * 100) : null;
                        return <tr key={target.id} className="border-t border-[#edf0e9]">
                          <td className="py-3"><p className="font-medium text-[#203e31]">{target.display_name}</p><p className="text-xs text-[#788279]">{target.metric_key}</p></td>
                          <td className="py-3 tabular-nums">{actual?.source_status === "live" && actualValue !== null ? `${actualValue.toLocaleString(undefined,{maximumFractionDigits:2})} ${actual.actual_unit ?? ""}` : actual?.source_status === "not_supported" ? <span className="text-[10px] text-[#8a948b]">No live source</span> : kpiActuals.isLoading ? "Loading…" : "—"}</td>
                          <td className="py-3 tabular-nums">{Number(target.target_value).toLocaleString()} {target.unit}</td>
                          <td className="py-3 tabular-nums">{progress !== null ? `${progress}%` : actualValue !== null && !unitsMatch ? <span className="text-[10px] text-[#8a948b]">Unit mismatch</span> : "—"}</td>
                          <td className="py-3 capitalize">{target.period}</td>
                          <td className="py-3">{target.is_active ? "Active" : "Paused"}</td>
                          {canManageKpis && <td className="py-3"><button type="button" onClick={() => editTarget(target)} className="text-xs font-semibold text-[#315e45] underline">Edit</button></td>}
                        </tr>;
                      })}</tbody>
                    </table>
                  </div>
                ) : <p className="text-sm text-[#788279]">No KPI targets have been configured yet.</p>}
              </Panel>
            ) : (
              <Panel title="KPI targets" icon={<Target className="h-5 w-5" />}><p className="text-sm text-[#788279]">Your staff grant does not include KPI read access.</p></Panel>
            )}

            {canManageStaff && (
              <Panel title="Company staff access" icon={<Users className="h-5 w-5" />}>
                {staff.isLoading ? <p className="text-sm text-[#788279]">Loading staff grants…</p> : staff.error ? <p className="text-sm text-red-700">{staff.error.message}</p> : (staff.data as StaffGrant[] | undefined)?.length ? (
                  <div className="space-y-3">{(staff.data as StaffGrant[]).map(grant => <div key={grant.user_id} className="flex flex-col gap-1 rounded-xl border border-[#edf0e9] p-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold capitalize">{grant.staff_role.replaceAll("_", " ")}</p><p className="font-mono text-xs text-[#788279]">{grant.user_id}</p></div><div className="flex items-center gap-3"><span className="text-xs text-[#617267]">{grant.grant_status} · {grant.permissions.join(", ") || "No delegated permissions"}</span>{role === "super_admin" && grant.grant_status === "active" && <button type="button" disabled={revokeStaff.isPending} onClick={() => { const reason = window.prompt("Reason for revoking this staff access (minimum 5 characters):"); if (reason && reason.trim().length >= 5) { setStaffMessage(""); revokeStaff.mutate({ userId: grant.user_id, reason: reason.trim() }); } }} className="text-xs font-semibold text-red-700 underline disabled:opacity-50">Revoke</button>}</div></div>)}</div>
                ) : <p className="text-sm text-[#788279]">No staff grants found.</p>}
                {role === "super_admin" && (
                  <form onSubmit={submitStaffGrant} className="mt-5 grid grid-cols-1 gap-3 rounded-xl bg-[#f7f8f2] p-4 sm:grid-cols-2">
                    <label className="text-xs font-medium text-[#617267] sm:col-span-2">Existing company staff Auth UUID
                      <input required type="text" pattern="[0-9a-fA-F-]{36}" value={staffGrantForm.userId} onChange={event => setStaffGrantForm(value => ({ ...value, userId: event.target.value }))} placeholder="UUID of a pre-provisioned company_staff identity" className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 font-mono text-sm text-[#203e31]" />
                    </label>
                    <label className="text-xs font-medium text-[#617267]">Staff role
                      <select value={staffGrantForm.staffRole} onChange={event => setStaffGrantForm(value => ({ ...value, staffRole: event.target.value as typeof emptyStaffGrantForm.staffRole }))} className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-sm text-[#203e31]">
                        <option value="operations_admin">Operations Admin</option>
                        <option value="support_disputes_admin">Support &amp; Disputes Admin</option>
                        <option value="finance_admin">Finance Admin</option>
                        <option value="catalogue_admin">Catalogue Admin</option>
                        <option value="analytics_kpi_admin">Analytics &amp; KPI Admin</option>
                        <option value="auditor">Auditor</option>
                      </select>
                    </label>
                    <div className="sm:col-span-2">
                      <p className="text-xs font-semibold text-[#526258]">Company permission matrix</p>
                      <p className="mt-1 text-[10px] leading-5 text-[#788279]">Only permissions backed by a working API are selectable. Super Admin retains full access and is not granted through this delegated staff form.</p>
                      <div className="mt-3 grid gap-3 md:grid-cols-3">
                        {companyPermissionGroups.map(group => (
                          <fieldset key={group.title} className="rounded-xl border border-[#e7ece4] p-3">
                            <legend className="px-1 text-[10px] font-semibold text-[#315e45]">{group.title}</legend>
                            <div className="space-y-3">
                              {group.items.map(permission => (
                                <label key={permission.key} className="flex items-start gap-2 text-xs text-[#526258]">
                                  <input type="checkbox" checked={staffGrantForm.permissions.includes(permission.key)} onChange={event => setStaffGrantForm(value => ({
                                    ...value,
                                    permissions: event.target.checked
                                      ? [...value.permissions, permission.key]
                                      : value.permissions.filter(item => item !== permission.key),
                                  }))} className="mt-0.5 accent-[#315e45]" />
                                  <span><span className="block font-semibold">{permission.label}</span><span className="mt-0.5 block text-[10px] leading-4 text-[#788279]">{permission.detail}</span><code className="mt-1 block text-[9px] text-[#8a948b]">{permission.key}</code></span>
                                </label>
                              ))}
                            </div>
                          </fieldset>
                        ))}
                      </div>
                      <p className="mt-3 rounded-lg bg-[#f7f8f2] p-3 text-[10px] leading-5 text-[#788279]">Finance settlement, catalogue governance, platform configuration and direct module-control permissions remain unavailable until their corresponding APIs and audit controls are implemented. They cannot be granted from this screen.</p>
                    </div>
                    <label className="text-xs font-medium text-[#617267] sm:col-span-2">Reason
                      <input required minLength={5} maxLength={1000} value={staffGrantForm.reason} onChange={event => setStaffGrantForm(value => ({ ...value, reason: event.target.value }))} placeholder="Why this staff access is required" className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-sm text-[#203e31]" />
                    </label>
                    <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                      <button disabled={grantStaff.isPending} type="submit" className="rounded-full bg-[#203e31] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{grantStaff.isPending ? "Saving…" : "Grant staff access"}</button>
                      {staffMessage && <span role="status" className="text-xs text-[#617267]">{staffMessage}</span>}
                    </div>
                  </form>
                )}
                <p className="mt-3 text-xs leading-5 text-[#788279]">The target UUID must already belong to an Auth identity created by the trusted server with <code>app_metadata.lokli_identity_type=company_staff</code>. This form cannot convert a Customer, Retailer or Supplier account. The first-company invitation flow is implemented but still requires owner-controlled server configuration.</p>
              </Panel>
            )}

            {canReadDisputes && (
              <Panel title="Platform disputes & support cases" icon={<MessageCircle className="h-5 w-5" />}>
                <p className="mb-4 text-xs leading-5 text-[#788279]">Customer, Retailer and Supplier cases appear here. Supplier invoice disputes are mirrored from the existing financial workflow; this queue does not bypass invoice payment locks or retailer/supplier settlement.</p>
                {disputes.isLoading ? <p className="text-sm text-[#788279]">Loading platform cases…</p> : disputes.error ? <p role="alert" className="text-sm text-red-700">{disputes.error.message}</p> : (disputes.data as PlatformDispute[] | undefined)?.length ? (
                  <div className="grid gap-4 xl:grid-cols-[.8fr_1.2fr]">
                    <div className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
                      {(disputes.data as PlatformDispute[]).map(item => (
                        <button key={item.id} type="button" onClick={() => setSelectedDisputeId(item.id)} className={`w-full rounded-xl border p-3 text-left transition ${selectedDispute?.id === item.id ? "border-[#6c9275] bg-[#edf4e9]" : "border-[#e7ece4] bg-white hover:bg-[#f7f8f2]"}`}>
                          <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-[10px] text-[#788279]">{item.case_number}</span><span className="rounded-full bg-[#f2f4ef] px-2 py-1 text-[10px] capitalize text-[#617267]">{item.status.replaceAll("_"," ")}</span></div>
                          <p className="mt-2 text-sm font-semibold text-[#203e31]">{item.subject}</p>
                          <p className="mt-1 text-[11px] capitalize text-[#788279]">{item.claimant_role} · {item.category.replaceAll("_"," ")} · {item.priority}</p>
                          <p className="mt-1 text-[10px] text-[#8a948b]">{item.claimant_organization_name ?? "Customer"}{item.respondent_organization_name ? ` ↔ ${item.respondent_organization_name}` : ""}</p>
                        </button>
                      ))}
                    </div>
                    {selectedDispute ? (
                      <div className="min-w-0 rounded-xl border border-[#e7ece4] p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div><p className="font-mono text-[10px] text-[#788279]">{selectedDispute.case_number}</p><h3 className="mt-1 text-base font-semibold text-[#203e31]">{selectedDispute.subject}</h3></div>
                          <span className="rounded-full bg-[#f2f4ef] px-2.5 py-1 text-[10px] capitalize">{selectedDispute.status.replaceAll("_"," ")}</span>
                        </div>
                        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#526258]">{selectedDispute.description}</p>
                        <div className="mt-3 grid gap-2 rounded-lg bg-[#f7f8f2] p-3 text-[10px] text-[#617267] sm:grid-cols-2">
                          <p>From: {selectedDispute.claimant_role} · {selectedDispute.claimant_organization_name ?? "Customer"}</p>
                          <p>To: {selectedDispute.respondent_organization_name ?? (selectedDispute.respondent_user_id ? "Customer account" : "Lokli Support")}</p>
                          <p>Reference: {selectedDispute.reference_type ?? "General"} {selectedDispute.reference_id ? `· ${selectedDispute.reference_id}` : ""}</p>
                          <p>Assigned: {selectedDispute.assigned_admin_user_id ?? "Unassigned"}</p>
                        </div>
                        <div className="mt-4">
                          <p className="mb-2 text-xs font-semibold text-[#526258]">Conversation & internal notes</p>
                          {disputeMessages.isLoading ? <p className="text-xs text-[#788279]">Loading messages…</p> : disputeMessages.error ? <p className="text-xs text-red-700">{disputeMessages.error.message}</p> : (disputeMessages.data as PlatformDisputeMessage[] | undefined)?.length ? (
                            <div className="max-h-64 space-y-2 overflow-y-auto">
                              {(disputeMessages.data as PlatformDisputeMessage[]).map(message => (
                                <div key={message.id} className={`rounded-lg p-3 ${message.visibility === "internal" ? "border border-dashed border-[#d7c7a2] bg-[#fff9eb]" : "bg-[#f7f8f2]"}`}>
                                  <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] font-semibold capitalize text-[#617267]">{message.author_role.replaceAll("_"," ")} · {message.visibility === "internal" ? "Internal note" : "Participant message"}</span><time className="text-[10px] text-[#8a948b]">{new Date(message.created_at).toLocaleString()}</time></div>
                                  <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[#526258]">{message.body}</p>
                                </div>
                              ))}
                            </div>
                          ) : <p className="text-xs text-[#788279]">No case messages yet.</p>}
                        </div>
                        {canManageDisputes && (
                          <>
                            <form onSubmit={submitDisputeUpdate} className="mt-4 grid gap-3 rounded-lg bg-[#f7f8f2] p-3 sm:grid-cols-2">
                              <label className="text-[10px] font-semibold text-[#617267]">Case status
                                <select value={disputeStatus} onChange={event => setDisputeStatus(event.target.value as PlatformDispute["status"])} className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white p-2 text-xs">
                                  <option value="open">Open</option><option value="under_review">Under review</option><option value="awaiting_response">Awaiting response</option><option value="resolved">Resolved</option><option value="closed">Closed</option>
                                </select>
                              </label>
                              <label className="text-[10px] font-semibold text-[#617267]">Priority
                                <select value={disputePriority} onChange={event => setDisputePriority(event.target.value as PlatformDispute["priority"])} className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white p-2 text-xs">
                                  <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
                                </select>
                              </label>
                              <label className="text-[10px] font-semibold text-[#617267] sm:col-span-2">Assigned Company Admin UUID (optional)
                                <input value={disputeAssignee} onChange={event => setDisputeAssignee(event.target.value)} placeholder="Active Company Admin staff UUID" className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white p-2 font-mono text-xs" />
                              </label>
                              <label className="text-[10px] font-semibold text-[#617267] sm:col-span-2">Resolution note (required to resolve or close)
                                <textarea rows={2} maxLength={2000} value={disputeResolutionNote} onChange={event => setDisputeResolutionNote(event.target.value)} className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white p-2 text-xs" />
                              </label>
                              <label className="text-[10px] font-semibold text-[#617267] sm:col-span-2">Internal note (not visible to participants)
                                <textarea rows={2} maxLength={5000} value={disputeInternalNote} onChange={event => setDisputeInternalNote(event.target.value)} className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white p-2 text-xs" />
                              </label>
                              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                                <button type="submit" disabled={updateDispute.isPending} className="rounded-full bg-[#203e31] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{updateDispute.isPending ? "Saving…" : "Save case update"}</button>
                              </div>
                            </form>
                            <form onSubmit={submitDisputeMessage} className="mt-3 space-y-2">
                              <label className="block text-[10px] font-semibold text-[#617267]">Send a message or internal note
                                <textarea required minLength={2} maxLength={5000} rows={2} value={disputeReply} onChange={event => setDisputeReply(event.target.value)} className="mt-1 w-full rounded-lg border border-[#dce3d8] bg-white p-2 text-xs" />
                              </label>
                              <div className="flex flex-wrap items-center gap-2">
                                <select value={disputeReplyVisibility} onChange={event => setDisputeReplyVisibility(event.target.value as "participants" | "internal")} className="rounded-lg border border-[#dce3d8] bg-white p-2 text-xs"><option value="participants">Visible to participants</option><option value="internal">Internal only</option></select>
                                <button type="submit" disabled={addDisputeMessage.isPending || !disputeReply.trim()} className="rounded-full border border-[#dce3d8] px-4 py-2 text-xs font-semibold text-[#315e45] disabled:opacity-50">{addDisputeMessage.isPending ? "Sending…" : "Add message"}</button>
                                {disputeMessage && <span role="status" className="text-[10px] text-[#617267]">{disputeMessage}</span>}
                              </div>
                            </form>
                          </>
                        )}
                        {!canManageDisputes && disputeMessage ? <p role="status" className="mt-2 text-xs text-[#617267]">{disputeMessage}</p> : null}
                      </div>
                    ) : null}
                  </div>
                ) : <p className="text-sm text-[#788279]">No platform support cases have been filed.</p>}
              </Panel>
            )}

            {canReadAudit && (
              <Panel title="Company audit trail" icon={<ClipboardList className="h-5 w-5" />}>
                {audit.isLoading ? <p className="text-sm text-[#788279]">Loading audit events…</p> : audit.error ? <p className="text-sm text-red-700">{audit.error.message}</p> : (audit.data as AuditEvent[] | undefined)?.length ? (
                  <div className="space-y-3">{(audit.data as AuditEvent[]).map(event => <div key={event.id} className="rounded-xl border border-[#edf0e9] p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-[#203e31]">{event.action}</p><time className="text-xs text-[#788279]">{new Date(event.created_at).toLocaleString()}</time></div><p className="mt-1 text-xs text-[#617267]">{event.reason}</p><p className="mt-1 font-mono text-[10px] text-[#8a948b]">Actor: {event.actor_user_id ?? "Bootstrap"} · Target: {event.target_user_id ?? "—"}</p></div>)}</div>
                ) : <p className="text-sm text-[#788279]">No audit events yet.</p>}
              </Panel>
            )}

            <div className="flex items-center justify-between rounded-xl border border-[#dce3d8] bg-white p-4 text-xs text-[#788279]">
              <span>Live KPI actuals and the complete platform module matrix remain in the next integration stage.</span>
              <button type="button" onClick={() => { void access.refetch(); void targets.refetch(); void staff.refetch(); void audit.refetch(); }} className="inline-flex items-center gap-2 font-semibold text-[#315e45]"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
            </div>
          </div>
        )}

        <p className="mt-8 text-xs leading-6 text-[#788279]">
          Company Central Admin is a separate company-owned identity—not a Customer, Retailer or Supplier account. It receives no store or organization membership. Participant accounts cannot enter or promote themselves into this workspace.
        </p>
      </div>
    </main>
  );
}
