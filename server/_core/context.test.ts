import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { SupabaseClient, User as SupabaseUser } from "@supabase/supabase-js";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";
import { authenticateSupabaseRequest } from "./supabase-auth";
import { createContext } from "./context";

vi.mock("./sdk", () => ({
  sdk: { authenticateRequest: vi.fn() },
}));

vi.mock("./supabase-auth", () => ({
  authenticateSupabaseRequest: vi.fn(),
}));

const legacyUser = { id: 101 } as User;
const supabaseUser = {
  id: "supabase-user-uuid",
  aud: "authenticated",
} as SupabaseUser;
const supabaseClient = {} as SupabaseClient;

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

  it("runs legacy and Supabase authentication independently", async () => {
    await createContext(contextOptions());

    expect(sdk.authenticateRequest).toHaveBeenCalledOnce();
    expect(authenticateSupabaseRequest).toHaveBeenCalledOnce();
  });
});
