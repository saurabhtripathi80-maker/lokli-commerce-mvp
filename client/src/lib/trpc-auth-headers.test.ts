import { beforeEach, describe, expect, it, vi } from "vitest";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: () => ({ auth: { getSession } }),
}));

import { getTrpcAuthHeaders } from "./trpc-auth-headers";

describe("tRPC authentication headers", () => {
  beforeEach(() => getSession.mockReset());

  it("sends Supabase access token only in its dedicated header", async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: "supabase.jwt" } }, error: null });
    const headers = await getTrpcAuthHeaders({ readLegacyCookie: () => null });
    expect(headers).toEqual({ "x-lokli-supabase-token": "supabase.jwt" });
    expect(headers.Authorization).toBeUndefined();
  });

  it("preserves legacy Manus Authorization without mixing token types", async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: "supabase.jwt" } }, error: null });
    const headers = await getTrpcAuthHeaders({
      readLegacyCookie: () => "other=value; app_session_id=legacy.session",
    });
    expect(headers.Authorization).toBe("Bearer legacy.session");
    expect(headers["x-lokli-supabase-token"]).toBe("supabase.jwt");
  });

  it("continues with legacy auth when Supabase is unavailable", async () => {
    const headers = await getTrpcAuthHeaders({
      readLegacyCookie: () => "app_session_id=legacy.session",
      readSupabaseAccessToken: async () => {
        throw new Error("Supabase not configured");
      },
    });
    expect(headers).toEqual({ Authorization: "Bearer legacy.session" });
  });

  it("returns no credentials when both auth sources are unavailable", async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: null });
    const headers = await getTrpcAuthHeaders({
      readLegacyCookie: () => { throw new Error("storage unavailable"); },
    });
    expect(headers).toEqual({});
  });
});
