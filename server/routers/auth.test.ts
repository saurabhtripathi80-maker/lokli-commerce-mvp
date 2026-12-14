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
  it("exposes only the supported session endpoints and no account-linking operations", () => {
    const { caller } = callerFor();
    expect(Object.keys(caller).sort()).toEqual(["logout", "me"]);
    expect("legacyLinkStatus" in caller).toBe(false);
    expect("legacyLinkSession" in caller).toBe(false);
    expect("linkLegacyIdentity" in caller).toBe(false);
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
