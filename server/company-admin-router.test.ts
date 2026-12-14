import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const getServiceClientMock = vi.hoisted(() => vi.fn());
vi.mock("./_core/companyAdminService", () => ({
  getCompanyAdminServiceClient: getServiceClientMock,
}));
import { companyAdminRouter } from "./routers/companyAdmin";
import type { TrpcContext } from "./_core/context";

function callerFor(
  staffRole = "super_admin",
  permissions: string[] = [],
) {
  const rpc = vi.fn(async (name: string, args?: Record<string, unknown>) => {
    if (name === "get_lokli_company_admin_grant") {
      return { data: { user_id: "company-staff-uuid", staff_role: staffRole, permissions }, error: null };
    }
    if (name === "list_lokli_company_kpi_targets") return { data: [], error: null };
    if (name === "get_lokli_company_kpi_actuals") return { data: [{ metric_key: "retailers.active", actual_value: 2 }], error: null };
    if (name === "upsert_lokli_company_kpi_target") return { data: "kpi-target-uuid", error: null };
    if (name === "list_lokli_company_admin_staff") return { data: [], error: null };
    if (name === "list_lokli_company_admin_audit_events") return { data: [], error: null };
    if (name === "list_lokli_platform_disputes") return { data: [{ id: "case-uuid", status: "open" }], error: null };
    if (name === "get_lokli_platform_dispute_messages") return { data: [{ id: "message-uuid", visibility: "participants" }], error: null };
    if (name === "admin_update_lokli_platform_dispute") return { data: { id: "case-uuid", status: args?.p_status }, error: null };
    if (name === "admin_add_lokli_platform_dispute_message") return { data: "message-uuid", error: null };
    return { data: null, error: { code: "PGRST202", message: "Unknown RPC" } };
  });
  const ctx: TrpcContext = {
    req: { ip: "127.0.0.1", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
    user: null,
    authUser: { id: "company-staff-uuid" } as TrpcContext["authUser"],
    supabase: { rpc } as unknown as NonNullable<TrpcContext["supabase"]>,
    companyAdminGrant: null,
  };
  return { caller: companyAdminRouter.createCaller(ctx), rpc };
}

describe("Company Central Admin governance API", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("returns only the caller's verified private grant", async () => {
    const { caller } = callerFor("analytics_kpi_admin", ["kpi.read"]);
    await expect(caller.access()).resolves.toEqual({
      userId: "company-staff-uuid",
      staffRole: "analytics_kpi_admin",
      permissions: ["kpi.read"],
    });
  });

  it("loads source-backed KPI actuals for kpi.read staff", async () => {
    const { caller, rpc } = callerFor("analytics_kpi_admin", ["kpi.read"]);
    await expect(caller.kpiActuals()).resolves.toEqual([{ metric_key: "retailers.active", actual_value: 2 }]);
    expect(rpc).toHaveBeenCalledWith("get_lokli_company_kpi_actuals");
  });

  it("allows KPI managers to read actuals without a separate kpi.read permission", async () => {
    const { caller } = callerFor("analytics_kpi_admin", ["kpi.manage"]);
    await expect(caller.kpiActuals()).resolves.toHaveLength(1);
  });

  it("denies live KPI actuals when the private grant has no KPI permission", async () => {
    const { caller } = callerFor("support_disputes_admin", ["support.disputes.read"]);
    await expect(caller.kpiActuals()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("loads KPI targets only after the Company Admin grant is verified", async () => {
    const { caller, rpc } = callerFor("analytics_kpi_admin", ["kpi.read"]);
    await expect(caller.kpiTargets()).resolves.toEqual([]);
    expect(rpc).toHaveBeenCalledWith("list_lokli_company_kpi_targets");
  });

  it("saves a validated KPI target through the permission-checked database RPC", async () => {
    const { caller, rpc } = callerFor("analytics_kpi_admin", ["kpi.manage"]);
    await expect(caller.saveKpiTarget({
      metricKey: "retailer.activation",
      displayName: "Active retailers",
      description: "Retailers activated in the period",
      targetValue: 120,
      unit: "retailers",
      period: "monthly",
      isActive: true,
    })).resolves.toEqual({ id: "kpi-target-uuid" });
    expect(rpc).toHaveBeenCalledWith("upsert_lokli_company_kpi_target", expect.objectContaining({
      p_metric_key: "retailer.activation",
      p_target_value: 120,
      p_period: "monthly",
    }));
  });

  it("rejects KPI mutation when the private grant lacks kpi.manage", async () => {
    const { caller } = callerFor("analytics_kpi_admin", ["kpi.read"]);
    await expect(caller.saveKpiTarget({
      metricKey: "retailer.activation",
      displayName: "Active retailers",
      description: "",
      targetValue: 120,
      unit: "retailers",
      period: "monthly",
      isActive: true,
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires staff.manage to list company staff", async () => {
    const { caller } = callerFor("support_disputes_admin", ["disputes.read"]);
    await expect(caller.staff()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires audit.read to list privileged audit events", async () => {
    const { caller } = callerFor("support_disputes_admin", ["disputes.read"]);
    await expect(caller.auditEvents({ limit: 20 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("does not allow delegated staff.manage users to grant staff", async () => {
    const { caller } = callerFor("operations_admin", ["staff.manage"]);
    await expect(caller.grantStaff({
      userId: "22222222-2222-4222-8222-222222222222",
      staffRole: "support_disputes_admin",
      permissions: ["disputes.read"],
      reason: "Support team access",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("fails closed when the server-only Supabase service credential is absent", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const { caller } = callerFor("super_admin", []);
    await expect(caller.grantStaff({
      userId: "22222222-2222-4222-8222-222222222222",
      staffRole: "support_disputes_admin",
      permissions: ["disputes.read"],
      reason: "Support team access",
    })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("allows dispute readers to load the central case queue", async () => {
    const { caller, rpc } = callerFor("support_disputes_admin", ["support.disputes.read"]);
    await expect(caller.disputes({ limit: 25 })).resolves.toEqual([{ id: "case-uuid", status: "open" }]);
    expect(rpc).toHaveBeenCalledWith("list_lokli_platform_disputes", { p_status: null, p_limit: 25 });
  });

  it("allows dispute managers to load the queue without a separate read permission", async () => {
    const { caller } = callerFor("support_disputes_admin", ["support.disputes.manage"]);
    await expect(caller.disputes()).resolves.toHaveLength(1);
  });

  it("denies the central dispute queue when the staff grant has no dispute permission", async () => {
    const { caller } = callerFor("analytics_kpi_admin", ["kpi.read"]);
    await expect(caller.disputes()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("loads dispute conversation messages only for authorized dispute staff", async () => {
    const { caller, rpc } = callerFor("support_disputes_admin", ["support.disputes.read"]);
    await expect(caller.disputeMessages({ disputeId: "11111111-1111-4111-8111-111111111111" }))
      .resolves.toEqual([{ id: "message-uuid", visibility: "participants" }]);
    expect(rpc).toHaveBeenCalledWith("get_lokli_platform_dispute_messages", {
      p_dispute_id: "11111111-1111-4111-8111-111111111111",
    });
  });

  it("requires support.disputes.manage to update a case", async () => {
    const { caller } = callerFor("support_disputes_admin", ["support.disputes.read"]);
    await expect(caller.updateDispute({
      disputeId: "11111111-1111-4111-8111-111111111111",
      status: "under_review",
      priority: "high",
      assignedAdminUserId: null,
      resolutionNote: "",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("sends case updates through the audited database RPC", async () => {
    const { caller, rpc } = callerFor("support_disputes_admin", ["support.disputes.manage"]);
    await expect(caller.updateDispute({
      disputeId: "11111111-1111-4111-8111-111111111111",
      status: "under_review",
      priority: "high",
      assignedAdminUserId: null,
      resolutionNote: "",
      internalNote: "Review started",
    })).resolves.toEqual({ id: "case-uuid", status: "under_review" });
    expect(rpc).toHaveBeenCalledWith("admin_update_lokli_platform_dispute", expect.objectContaining({
      p_dispute_id: "11111111-1111-4111-8111-111111111111",
      p_status: "under_review",
      p_priority: "high",
      p_internal_note: "Review started",
    }));
  });

  it("requires support.disputes.manage to add a participant or internal message", async () => {
    const { caller } = callerFor("support_disputes_admin", ["support.disputes.read"]);
    await expect(caller.addDisputeMessage({
      disputeId: "11111111-1111-4111-8111-111111111111",
      message: "Lokli support has received your case.",
      visibility: "participants",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("adds a dispute message through the audited database RPC", async () => {
    const { caller, rpc } = callerFor("support_disputes_admin", ["support.disputes.manage"]);
    await expect(caller.addDisputeMessage({
      disputeId: "11111111-1111-4111-8111-111111111111",
      message: "Lokli support has received your case.",
      visibility: "participants",
    })).resolves.toEqual({ messageId: "message-uuid" });
    expect(rpc).toHaveBeenCalledWith("admin_add_lokli_platform_dispute_message", {
      p_dispute_id: "11111111-1111-4111-8111-111111111111",
      p_message: "Lokli support has received your case.",
      p_visibility: "participants",
    });
  });

  it("does not allow delegated staff.manage users to revoke staff", async () => {
    const { caller } = callerFor("operations_admin", ["staff.manage"]);
    await expect(caller.revokeStaff({
      userId: "22222222-2222-4222-8222-222222222222",
      reason: "Access no longer required",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

});

  it("requires a server-configured bootstrap email and high-entropy token", async () => {
    const ctx = {
      req: { ip: "127.0.0.1", headers: {} } as TrpcContext["req"],
      res: {} as TrpcContext["res"],
      user: null,
      authUser: null,
      supabase: null,
      companyAdminGrant: null,
    } satisfies TrpcContext;
    const caller = companyAdminRouter.createCaller(ctx);
    vi.stubEnv("LOKLI_COMPANY_ADMIN_BOOTSTRAP_EMAIL", "company@example.com");
    vi.stubEnv("LOKLI_COMPANY_ADMIN_BOOTSTRAP_TOKEN", "short");
    await expect(caller.bootstrapFirstSuperAdmin({ bootstrapToken: "x".repeat(40) }))
      .rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("rejects an invalid bootstrap token before calling Supabase", async () => {
    const ctx = {
      req: { ip: "127.0.0.1", headers: {} } as TrpcContext["req"],
      res: {} as TrpcContext["res"],
      user: null,
      authUser: null,
      supabase: null,
      companyAdminGrant: null,
    } satisfies TrpcContext;
    const caller = companyAdminRouter.createCaller(ctx);
    vi.stubEnv("LOKLI_COMPANY_ADMIN_BOOTSTRAP_EMAIL", "Lokli-Admin@example.com");
    vi.stubEnv("LOKLI_COMPANY_ADMIN_BOOTSTRAP_TOKEN", "expected-token-value-that-is-long-enough-123456");
    await expect(caller.bootstrapFirstSuperAdmin({ bootstrapToken: "wrong-token-value-that-is-long-enough-123456" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("invites only the configured company identity, marks it company_staff, then bootstraps Super Admin", async () => {
    const ctx = {
      req: { ip: "127.0.0.1", headers: {} } as TrpcContext["req"],
      res: {} as TrpcContext["res"],
      user: null,
      authUser: null,
      supabase: null,
      companyAdminGrant: null,
    } satisfies TrpcContext;
    const caller = companyAdminRouter.createCaller(ctx);
    const token = "company-admin-bootstrap-token-with-at-least-32-characters";
    vi.stubEnv("LOKLI_COMPANY_ADMIN_BOOTSTRAP_EMAIL", " Lokli-Admin@example.com ");
    vi.stubEnv("LOKLI_COMPANY_ADMIN_BOOTSTRAP_TOKEN", token);
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: "company-admin-user-uuid", error: null });
    const inviteUserByEmail = vi.fn().mockResolvedValue({
      data: { user: { id: "company-admin-user-uuid", app_metadata: { lokli_identity_type: "company_staff" } } },
      error: null,
    });
    getServiceClientMock.mockReturnValue({
      rpc,
      auth: { admin: { inviteUserByEmail } },
    });
    await expect(caller.bootstrapFirstSuperAdmin({ bootstrapToken: token })).resolves.toEqual({ inviteSent: true });
    expect(rpc).toHaveBeenNthCalledWith(1, "prepare_lokli_company_admin_bootstrap", { p_email: "lokli-admin@example.com" });
    expect(inviteUserByEmail).toHaveBeenCalledWith("lokli-admin@example.com", undefined);
    expect(rpc).toHaveBeenNthCalledWith(2, "grant_lokli_company_admin", expect.objectContaining({
      p_target_user_id: "company-admin-user-uuid",
      p_staff_role: "super_admin",
      p_actor_user_id: null,
    }));
  });

  it("does not grant Super Admin when the Auth invitation lacks the trusted company_staff marker", async () => {
    const ctx = {
      req: { ip: "127.0.0.1", headers: {} } as TrpcContext["req"],
      res: {} as TrpcContext["res"],
      user: null,
      authUser: null,
      supabase: null,
      companyAdminGrant: null,
    } satisfies TrpcContext;
    const caller = companyAdminRouter.createCaller(ctx);
    const token = "company-admin-bootstrap-token-with-at-least-32-characters";
    vi.stubEnv("LOKLI_COMPANY_ADMIN_BOOTSTRAP_EMAIL", "lokli-admin@example.com");
    vi.stubEnv("LOKLI_COMPANY_ADMIN_BOOTSTRAP_TOKEN", token);
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    getServiceClientMock.mockReturnValue({
      rpc,
      auth: { admin: { inviteUserByEmail: vi.fn().mockResolvedValue({
        data: { user: { id: "company-admin-user-uuid", app_metadata: {} } },
        error: null,
      }) } },
    });
    await expect(caller.bootstrapFirstSuperAdmin({ bootstrapToken: token }))
      .rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

