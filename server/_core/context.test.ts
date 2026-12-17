import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { SupabaseClient, User as SupabaseUser } from "@supabase/supabase-js";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";
import { authenticateSupabaseRequest } from "./supabase-auth";
import { getUserById } from "../db";
import { createContext } from "./context";

vi.mock("./sdk", () => ({
  sdk: { authenticateRequest: vi.fn() },
}));

vi.mock("./supabase-auth", () => ({
  authenticateSupabaseRequest: vi.fn(),
}));

vi.mock("../db", () => ({
  getUserById: vi.fn(),
}));

const legacyUser = { id: 101 } as User;
const supabaseUser = {
  id: "supabase-user-uuid",
  aud: "authenticated",
} as SupabaseUser;
const supabaseRpc = vi.fn().mockResolvedValue({ data: null, error: null });
const supabaseClient = { rpc: supabaseRpc } as unknown as SupabaseClient;

function contextOptions(): CreateExpressContextOptions {
  return {
    req: { headers: {} } as never,
    res: {} as never,
    info: {} as never,
  };
}

describe("createContext authentication composition", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUserById).mockReset();
    supabaseRpc.mockReset().mockResolvedValue({ data: null, error: null });
    vi.mocked(sdk.authenticateRequest).mockResolvedValue(null);
    vi.mocked(authenticateSupabaseRequest).mockResolvedValue({
      authUser: null,
      supabase: null,
    });
  });

  it("exposes a verified Supabase identity without manufacturing a legacy user", async () => {
    vi.mocked(authenticateSupabaseRequest).mockResolvedValue({
      authUser: supabaseUser,
      supabase: supabaseClient,
    });

    const context = await createContext(contextOptions());

    expect(context.authUser).toBe(supabaseUser);
    expect(context.supabase).toBe(supabaseClient);
    expect(context.user).toBeNull();
  });

  it("fails closed for an invalid Supabase session while preserving an independently verified legacy user", async () => {
    vi.mocked(sdk.authenticateRequest).mockResolvedValue(legacyUser);
    vi.mocked(authenticateSupabaseRequest).mockResolvedValue({
      authUser: null,
      supabase: null,
    });

    const context = await createContext(contextOptions());

    expect(context.user).toBe(legacyUser);
    expect(context.authUser).toBeNull();
    expect(context.supabase).toBeNull();
  });

  it("keeps a verified Supabase session when legacy authentication fails", async () => {
    vi.mocked(sdk.authenticateRequest).mockRejectedValue(new Error("Legacy session unavailable"));
    vi.mocked(authenticateSupabaseRequest).mockResolvedValue({
      authUser: supabaseUser,
      supabase: supabaseClient,
    });

    const context = await createContext(contextOptions());

    expect(context.user).toBeNull();
    expect(context.authUser).toBe(supabaseUser);
    expect(context.supabase).toBe(supabaseClient);
  });

  it("returns an anonymous context when both authentication mechanisms fail", async () => {
    vi.mocked(sdk.authenticateRequest).mockRejectedValue(new Error("Invalid legacy session"));
    vi.mocked(authenticateSupabaseRequest).mockRejectedValue(new Error("Invalid Supabase session"));

    const context = await createContext(contextOptions());

    expect(context.user).toBeNull();
    expect(context.authUser).toBeNull();
    expect(context.supabase).toBeNull();
  });

  it("resolves a Supabase-only session through its private legacy identity link", async () => {
    vi.mocked(sdk.authenticateRequest).mockRejectedValue(new Error("No legacy cookie"));
    supabaseRpc.mockResolvedValue({ data: { legacy_user_id: 101 }, error: null });
    vi.mocked(getUserById).mockResolvedValue(legacyUser);

    vi.mocked(authenticateSupabaseRequest).mockResolvedValue({
      authUser: supabaseUser,
      supabase: supabaseClient,
    });

    const context = await createContext(contextOptions());

    expect(context.user).toBe(legacyUser);
    expect(getUserById).toHaveBeenCalledWith(101);
    expect(supabaseRpc).toHaveBeenCalledWith("get_lokli_legacy_identity_link");
  });

  it("uses the verified Supabase mapping instead of a different legacy cookie identity", async () => {
    const cookieUser = { id: 303 } as User;
    const mappedUser = { id: 202 } as User;
    vi.mocked(sdk.authenticateRequest).mockResolvedValue(cookieUser);
    supabaseRpc.mockResolvedValue({ data: { legacy_user_id: 202 }, error: null });
    vi.mocked(getUserById).mockResolvedValue(mappedUser);
    vi.mocked(authenticateSupabaseRequest).mockResolvedValue({
      authUser: supabaseUser,
      supabase: supabaseClient,
    });

    const context = await createContext(contextOptions());

    expect(context.user).toBe(mappedUser);
    expect(context.user).not.toBe(cookieUser);
  });

  it("does not map a Company Admin identity into a participant legacy account", async () => {
    vi.mocked(sdk.authenticateRequest).mockResolvedValue(legacyUser);
    const companyStaff = { ...supabaseUser, app_metadata: { lokli_identity_type: "company_staff" } } as SupabaseUser;
    vi.mocked(authenticateSupabaseRequest).mockResolvedValue({
      authUser: companyStaff,
      supabase: supabaseClient,
    });

    const context = await createContext(contextOptions());

    expect(context.user).toBeNull();
    expect(supabaseRpc).not.toHaveBeenCalled();
  });

  it("fails closed instead of inheriting a legacy cookie when the Supabase link lookup fails", async () => {
    const cookieUser = { id: 303 } as User;
    vi.mocked(sdk.authenticateRequest).mockResolvedValue(cookieUser);
    supabaseRpc.mockResolvedValue({ data: null, error: { message: "RPC unavailable" } });
    vi.mocked(authenticateSupabaseRequest).mockResolvedValue({
      authUser: supabaseUser,
      supabase: supabaseClient,
    });

    const context = await createContext(contextOptions());

    expect(context.user).toBeNull();
  });

  it("does not inherit a legacy cookie when a Supabase account has no identity link", async () => {
    const cookieUser = { id: 303 } as User;
    vi.mocked(sdk.authenticateRequest).mockResolvedValue(cookieUser);
    supabaseRpc.mockResolvedValue({ data: null, error: null });
    vi.mocked(authenticateSupabaseRequest).mockResolvedValue({
      authUser: supabaseUser,
      supabase: supabaseClient,
    });

    const context = await createContext(contextOptions());

    expect(context.user).toBeNull();
    expect(context.authUser).toBe(supabaseUser);
  });

  it("fails closed when a valid link points to a missing legacy user row", async () => {
    const cookieUser = { id: 303 } as User;
    vi.mocked(sdk.authenticateRequest).mockResolvedValue(cookieUser);
    supabaseRpc.mockResolvedValue({ data: { legacy_user_id: 202 }, error: null });
    vi.mocked(getUserById).mockResolvedValue(undefined);
    vi.mocked(authenticateSupabaseRequest).mockResolvedValue({
      authUser: supabaseUser,
      supabase: supabaseClient,
    });

    const context = await createContext(contextOptions());

    expect(context.user).toBeNull();
  });

  it("runs legacy and Supabase authentication independently", async () => {
    await createContext(contextOptions());

    expect(sdk.authenticateRequest).toHaveBeenCalledOnce();
    expect(authenticateSupabaseRequest).toHaveBeenCalledOnce();
  });
});
