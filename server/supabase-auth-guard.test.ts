import { describe, expect, it } from "vitest";
import { router, protectedProcedure, supabaseProtectedProcedure, adminProcedure } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";

const testRouter = router({
  legacy: protectedProcedure.query(({ ctx }) => ctx.user.id),
  supabase: supabaseProtectedProcedure.query(({ ctx }) => ctx.authUser.id),
  admin: adminProcedure.query(({ ctx }) => ctx.user.id),
});

function context(overrides: Partial<TrpcContext> = {}): TrpcContext {
  return {
    req: { ip: "127.0.0.1", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
    user: null,
    authUser: null,
    supabase: null,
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

  it("keeps legacy Admin endpoints fail-closed even for a signed-in legacy admin", async () => {
    const caller = testRouter.createCaller(context({
      user: { id: 1, openId: "legacy-admin", role: "admin", name: "Admin", email: "admin@test.local" } as TrpcContext["user"],
    }));
    await expect(caller.admin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("does not treat a Supabase identity as a legacy administrator", async () => {
    const caller = testRouter.createCaller(context({
      authUser: { id: "supabase-admin-looking-uuid" } as TrpcContext["authUser"],
      supabase: {} as NonNullable<TrpcContext["supabase"]>,
    }));
    await expect(caller.admin()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
