import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Request } from "express";
import { createClient } from "@supabase/supabase-js";
import { authenticateSupabaseRequest } from "./supabase-auth";

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(),
}));

const env: NodeJS.ProcessEnv = {
  SUPABASE_URL: "https://lokli-test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key",
};

const user = { id: "verified-user-uuid", aud: "authenticated" };
const client = { auth: { getUser: vi.fn() } };
const fetchMock = vi.fn();

function request(token?: string | string[]): Pick<Request, "headers"> {
  return {
    headers: token === undefined ? {} : { "x-lokli-supabase-token": token },
  } as Pick<Request, "headers">;
}

describe("authenticateSupabaseRequest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createClient).mockReturnValue(client as never);
    fetchMock.mockResolvedValue({ ok: true, json: async () => user });
    vi.stubGlobal("fetch", fetchMock);
  });

  it("does not create a client when the token is missing", async () => {
    await expect(authenticateSupabaseRequest(request(), env)).resolves.toEqual({
      authUser: null,
      supabase: null,
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("does not authenticate when project configuration is missing", async () => {
    await expect(authenticateSupabaseRequest(request("valid-looking-token"), {})).resolves.toEqual({
      authUser: null,
      supabase: null,
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("rejects an invalid token returned by Supabase Auth", async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ message: "Invalid JWT" }) });
    await expect(authenticateSupabaseRequest(request("invalid-token"), env)).resolves.toEqual({
      authUser: null,
      supabase: null,
    });
  });

  it("rejects an expired token returned by Supabase Auth", async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ message: "JWT expired" }) });
    await expect(authenticateSupabaseRequest(request("expired-token"), env)).resolves.toEqual({
      authUser: null,
      supabase: null,
    });
  });

  it("verifies the token and returns a caller-scoped client", async () => {
    const result = await authenticateSupabaseRequest(request("verified-access-token"), env);
    expect(result).toEqual({ authUser: user, supabase: client });
    expect(createClient).toHaveBeenCalledWith(
      env.SUPABASE_URL,
      env.SUPABASE_PUBLISHABLE_KEY,
      expect.objectContaining({
        global: { headers: { Authorization: "Bearer verified-access-token" } },
        auth: expect.objectContaining({
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        }),
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      new URL("/auth/v1/user", env.SUPABASE_URL),
      expect.objectContaining({
        method: "GET",
        headers: {
          apikey: env.SUPABASE_PUBLISHABLE_KEY,
          Authorization: "Bearer verified-access-token",
        },
        cache: "no-store",
      }),
    );
  });

  it("supports the Vite-prefixed server environment fallback", async () => {
    const viteEnv = {
      VITE_SUPABASE_URL: env.SUPABASE_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: env.SUPABASE_PUBLISHABLE_KEY,
    };
    const result = await authenticateSupabaseRequest(request("vite-fallback-token"), viteEnv);
    expect(result.authUser).toEqual(user);
    expect(createClient).toHaveBeenCalledWith(
      env.SUPABASE_URL,
      env.SUPABASE_PUBLISHABLE_KEY,
      expect.any(Object),
    );
  });

  it("fails closed if client creation or token verification throws", async () => {
    fetchMock.mockRejectedValue(new Error("Auth service unavailable"));
    await expect(authenticateSupabaseRequest(request("token"), env)).resolves.toEqual({
      authUser: null,
      supabase: null,
    });
  });
});
