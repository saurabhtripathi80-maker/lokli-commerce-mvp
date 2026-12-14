import { describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context";
import { authRouter } from "./auth";

function callerFor() {
  const clearCookie = vi.fn();
  const ctx = {
    req: { ip: "127.0.0.1", headers: {} } as TrpcContext["req"],
    res: { clearCookie } as unknown as TrpcContext["res"],
    user: null,
    authUser: null,
    supabase: null,
    companyAdminGrant: null,
  } satisfies TrpcContext;
  return { caller: authRouter.createCaller(ctx), clearCookie };
}

describe("participant auth API", () => {
  it("registers only the supported session procedures and no account-linking operations", () => {
    const procedures = Object.keys(authRouter._def.record).sort();
    expect(procedures).toEqual(["logout", "me"]);
    expect(procedures).not.toContain("legacyLinkStatus");
    expect(procedures).not.toContain("legacyLinkSession");
    expect(procedures).not.toContain("linkLegacyIdentity");
  });

  it("returns the current legacy session identity without requiring participant account linking", async () => {
    const { caller } = callerFor();
    await expect(caller.me()).resolves.toBeNull();
  });

  it("clears the legacy session cookie on logout", async () => {
    const { caller, clearCookie } = callerFor();
    await expect(caller.logout()).resolves.toEqual({ success: true });
    expect(clearCookie).toHaveBeenCalledOnce();
  });
});
