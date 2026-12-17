import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TRPCError } from "@trpc/server";
import { listSupabaseRetailerOnboardingScopes } from "./supabaseRetailerOnboarding";

function makeSupabase(data: unknown, error: unknown | null = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

const onboardingScope = {
  organization_id: "org-abc",
  organization_name: "ABC MART",
  organization_role: "owner",
  organization_status: "pending",
  store_id: "store-abc",
  store_name: "ABC MART",
  store_role: "owner",
  store_status: "draft",
};

describe("Supabase retailer onboarding scopes", () => {
  it("returns pending/draft retailer scopes for setup", async () => {
    const { client, rpc } = makeSupabase([onboardingScope]);
    await expect(listSupabaseRetailerOnboardingScopes(client)).resolves.toEqual([{
      organizationId: "org-abc",
      organizationName: "ABC MART",
      organizationRole: "owner",
      organizationStatus: "pending",
      storeId: "store-abc",
      storeName: "ABC MART",
      storeRole: "owner",
      storeStatus: "draft",
    }]);
    expect(rpc).toHaveBeenCalledWith("get_lokli_retailer_onboarding_scopes_v1");
  });

  it("rejects staff and malformed payloads", async () => {
    const { client } = makeSupabase([{ ...onboardingScope, organization_role: "staff" }]);
    await expect(listSupabaseRetailerOnboardingScopes(client)).resolves.toEqual([]);
    const malformed = makeSupabase([{ ...onboardingScope, store_id: null }]);
    await expect(listSupabaseRetailerOnboardingScopes(malformed.client)).resolves.toEqual([]);
    const nonArray = makeSupabase({ store_id: "store-abc" });
    await expect(listSupabaseRetailerOnboardingScopes(nonArray.client)).resolves.toEqual([]);
  });

  it("fails closed when the RPC fails", async () => {
    const { client } = makeSupabase(null, new Error("denied"));
    await expect(listSupabaseRetailerOnboardingScopes(client)).rejects.toBeInstanceOf(TRPCError);
  });
});
