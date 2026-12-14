import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context";
import { authRouter } from "./auth";

const getServiceClientMock = vi.hoisted(() => vi.fn());
vi.mock("../_core/supabaseService", () => ({
  getSupabaseServiceClient: getServiceClientMock,
}));

const supabaseUser = {
  id: "supabase-user-uuid",
  app_metadata: {},
} as TrpcContext["authUser"];
const legacyUser = {
  id: 321,
  openId: "legacy-open-id",
  name: "Verified Legacy Account",
  email: "legacy@example.test",
  role: "user",
} as TrpcContext["user"];

function callerFor(input: {
  user?: TrpcContext["user"];
  appMetadata?: Record<string, unknown>;
  rpcData?: unknown;
  rpcError?: unknown;
}) {
  const rpc = vi.fn().mockResolvedValue({ data: input.rpcData ?? null, error: input.rpcError ?? null });
  const ctx = {
    req: { ip: "127.0.0.1", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
    user: input.user === undefined ? legacyUser : input.user,
    authUser: { ...supabaseUser, app_metadata: input.appMetadata ?? {} } as TrpcContext["authUser"],
    supabase: { rpc } as unknown as NonNullable<TrpcContext["supabase"]>,
    companyAdminGrant: null,
  } satisfies TrpcContext;
  return { caller: authRouter.createCaller(ctx), rpc };
}

describe("verified legacy identity link API", () => {
  beforeEach(() => {
    getServiceClientMock.mockReset();
    getServiceClientMock.mockReturnValue(null);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("reports an unlinked Supabase account without exposing another user's mapping", async () => {
    const { caller, rpc } = callerFor({ rpcData: null });
    await expect(caller.legacyLinkStatus()).resolves.toEqual({ linked: false, legacyUserId: null });
    expect(rpc).toHaveBeenCalledWith("get_lokli_legacy_identity_link");
  });

  it("reports only the current user's verified legacy link", async () => {
    const { caller } = callerFor({ rpcData: { legacy_user_id: 321, link_method: "dual_session_verified" } });
    await expect(caller.legacyLinkStatus()).resolves.toEqual({ linked: true, legacyUserId: 321 });
  });

  it("exposes only the current verified legacy session's display information", async () => {
    const { caller } = callerFor({});
    await expect(caller.legacyLinkSession()).resolves.toEqual({
      hasLegacySession: true,
      legacyDisplayName: "Verified Legacy Account",
      legacyEmail: "legacy@example.test",
    });
  });

  it("creates a link from the two server-verified sessions without accepting caller-supplied IDs", async () => {
    const serviceRpc = vi.fn().mockResolvedValue({
      data: { auth_user_id: "supabase-user-uuid", legacy_user_id: 321 },
      error: null,
    });
    getServiceClientMock.mockReturnValue({ rpc: serviceRpc });
    const { caller } = callerFor({});
    await expect(caller.linkLegacyIdentity()).resolves.toEqual({ linked: true, legacyUserId: 321 });
    expect(serviceRpc).toHaveBeenCalledWith("link_lokli_legacy_identity", {
      p_auth_user_id: "supabase-user-uuid",
      p_legacy_user_id: 321,
      p_actor_auth_user_id: "supabase-user-uuid",
      p_reason: "User confirmed simultaneously authenticated Supabase and existing Lokli account sessions.",
    });
  });

  it("requires a separately verified legacy session before linking", async () => {
    const { caller } = callerFor({ user: null });
    await expect(caller.linkLegacyIdentity()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(getServiceClientMock).not.toHaveBeenCalled();
  });

  it("keeps Company Admin identities separate from participant legacy accounts", async () => {
    const { caller } = callerFor({ appMetadata: { lokli_identity_type: "company_staff" } });
    await expect(caller.linkLegacyIdentity()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getServiceClientMock).not.toHaveBeenCalled();
  });

  it("fails closed when the server-only Supabase service credential is absent", async () => {
    const { caller } = callerFor({});
    await expect(caller.linkLegacyIdentity()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("does not silently relink an identity already used by another account", async () => {
    const serviceRpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "23505", message: "This Supabase or legacy account is already linked" },
    });
    getServiceClientMock.mockReturnValue({ rpc: serviceRpc });
    const { caller } = callerFor({});
    await expect(caller.linkLegacyIdentity()).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
