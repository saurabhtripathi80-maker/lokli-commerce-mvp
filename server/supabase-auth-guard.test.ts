import { describe, expect, it, vi } from "vitest";
import { router, protectedProcedure, supabaseProtectedProcedure, adminProcedure, companyAdminProcedure, companyAdminPermissionProcedure } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";

const testRouter = router({
  legacy: protectedProcedure.query(({ ctx }) => ctx.user.id),
  supabase: supabaseProtectedProcedure.query(({ ctx }) => ctx.authUser.id),
  admin: adminProcedure.query(({ ctx }) => ctx.user.id),
  companyAdmin: companyAdminProcedure.query(({ ctx }) => ctx.companyAdminGrant),
  companyAdminPermission: companyAdminPermissionProcedure("staff.manage").query(() => "allowed"),
});

function context(overrides: Partial<TrpcContext> = {}): TrpcContext {
  return {
    req: { ip: "127.0.0.1", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
    user: null,
    authUser: null,
    supabase: null,
    companyAdminGrant: null,
    ...overrides,
  };
}

describe("separate legacy and Supabase tRPC authorization", () => {
  it("rejects missing Supabase identity and client", async () => {
    const caller = testRouter.createCaller(context());
    await expect(caller.supabase()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("accepts only a verified Supabase context for Supabase procedures", async () => {
    const caller = testRouter.createCaller(context({
      authUser: { id: "supabase-user-uuid" } as TrpcContext["authUser"],
      supabase: {} as NonNullable<TrpcContext["supabase"]>,
    }));
    await expect(caller.supabase()).resolves.toBe("supabase-user-uuid");
  });

  it("does not treat a Supabase identity as a legacy Manus user", async () => {
    const caller = testRouter.createCaller(context({
      authUser: { id: "supabase-user-uuid" } as TrpcContext["authUser"],
      supabase: {} as NonNullable<TrpcContext["supabase"]>,
    }));
    await expect(caller.legacy()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("does not treat a Supabase identity as a legacy administrator", async () => {
    const caller = testRouter.createCaller(context({
      authUser: { id: "supabase-admin-looking-uuid" } as TrpcContext["authUser"],
      supabase: {} as NonNullable<TrpcContext["supabase"]>,
    }));
    await expect(caller.admin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("independent Company Admin authorization", () => {
  const signedIn = (grant: unknown, error: unknown = null) => {
    const rpc = vi.fn().mockResolvedValue({ data: grant, error });
    return {
      caller: testRouter.createCaller(context({
        authUser: { id: "company-staff-uuid" } as TrpcContext["authUser"],
        supabase: { rpc } as unknown as NonNullable<TrpcContext["supabase"]>,
      })),
      rpc,
    };
  };

  it("denies an ordinary participant with no private company grant", async () => {
    const { caller, rpc } = signedIn(null);
    await expect(caller.companyAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(rpc).toHaveBeenCalledWith("get_lokli_company_admin_grant");
  });

  it("denies a failed grant lookup instead of falling back to a profile role", async () => {
    const { caller } = signedIn({ user_id: "company-staff-uuid", staff_role: "super_admin", permissions: ["*"] }, { message: "RPC unavailable" });
    await expect(caller.companyAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("denies a grant bound to a different Supabase UUID", async () => {
    const { caller } = signedIn({ user_id: "different-user-uuid", staff_role: "super_admin", permissions: ["*"] });
    await expect(caller.companyAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("denies unknown company staff roles and malformed permissions", async () => {
    const { caller: unknownRole } = signedIn({ user_id: "company-staff-uuid", staff_role: "customer", permissions: ["*"] });
    await expect(unknownRole.companyAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { caller: malformed } = signedIn({ user_id: "company-staff-uuid", staff_role: "super_admin", permissions: [1] });
    await expect(malformed.companyAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("accepts only a valid private grant for the verified company UUID", async () => {
    const grant = { user_id: "company-staff-uuid", staff_role: "super_admin", permissions: ["platform.read", "staff.manage"] };
    const { caller } = signedIn(grant);
    await expect(caller.companyAdmin()).resolves.toEqual({
      userId: "company-staff-uuid",
      staffRole: "super_admin",
      permissions: ["platform.read", "staff.manage"],
    });
  });

  it("denies Company Admin access immediately after the private grant is revoked", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({
        data: { user_id: "company-staff-uuid", staff_role: "super_admin", permissions: ["staff.manage"] },
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null });
    const caller = testRouter.createCaller(context({
      authUser: { id: "company-staff-uuid" } as TrpcContext["authUser"],
      supabase: { rpc } as unknown as NonNullable<TrpcContext["supabase"]>,
    }));

    await expect(caller.companyAdmin()).resolves.toMatchObject({ staffRole: "super_admin" });
    await expect(caller.companyAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(1, "get_lokli_company_admin_grant");
    expect(rpc).toHaveBeenNthCalledWith(2, "get_lokli_company_admin_grant");
  });

  it("does not let a Supabase participant session become a company administrator through the legacy admin guard", async () => {
    const { caller } = signedIn({ user_id: "company-staff-uuid", staff_role: "super_admin", permissions: ["*"] });
    await expect(caller.admin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("Company Admin delegated permissions", () => {
  const callerFor = (staffRole: string, permissions: string[]) => {
    const rpc = vi.fn().mockResolvedValue({
      data: { user_id: "company-staff-uuid", staff_role: staffRole, permissions },
      error: null,
    });
    return testRouter.createCaller(context({
      authUser: { id: "company-staff-uuid" } as TrpcContext["authUser"],
      supabase: { rpc } as unknown as NonNullable<TrpcContext["supabase"]>,
    }));
  };

  it("denies a delegated staff role when the requested permission is absent", async () => {
    await expect(callerFor("support_disputes_admin", ["disputes.read"]).companyAdminPermission())
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("allows a delegated staff role only when the permission is explicitly granted", async () => {
    await expect(callerFor("support_disputes_admin", ["disputes.read", "staff.manage"]).companyAdminPermission())
      .resolves.toBe("allowed");
  });

  it("allows the company Super Admin role through the permission gate", async () => {
    await expect(callerFor("super_admin", []).companyAdminPermission()).resolves.toBe("allowed");
  });
});
