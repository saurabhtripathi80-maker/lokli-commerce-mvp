import { afterEach, describe, expect, it, vi } from "vitest";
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
    if (name === "upsert_lokli_company_kpi_target") return { data: "kpi-target-uuid", error: null };
    if (name === "list_lokli_company_admin_staff") return { data: [], error: null };
    if (name === "list_lokli_company_admin_audit_events") return { data: [], error: null };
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

  it("does not allow delegated staff.manage users to revoke staff", async () => {
    const { caller } = callerFor("operations_admin", ["staff.manage"]);
    await expect(caller.revokeStaff({
      userId: "22222222-2222-4222-8222-222222222222",
      reason: "Access no longer required",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

});
