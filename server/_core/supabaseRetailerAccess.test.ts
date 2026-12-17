import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TRPCError } from "@trpc/server";
import {
  listSupabaseRetailerScopes,
  requireSupabaseRetailerScope,
} from "./supabaseRetailerAccess";

function makeSupabase(data: unknown, error: unknown | null = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

const organizationScope = {
  organization_id: "org-1",
  organization_name: "ABC Retail",
  organization_role: "owner",
  store_id: "store-1",
  store_name: "Main Mart",
  store_role: "owner",
};

describe("Supabase retailer scope resolver", () => {
  it("returns the caller's active retailer store scope", async () => {
    const { client, rpc } = makeSupabase([organizationScope]);
    await expect(listSupabaseRetailerScopes(client)).resolves.toEqual([{
      organizationId: "org-1",
      organizationName: "ABC Retail",
      organizationRole: "owner",
      storeId: "store-1",
      storeName: "Main Mart",
      storeRole: "owner",
    }]);
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("get_lokli_retailer_store_scopes_v1");
  });

  it("supports a store-only member with an explicit null organization role", async () => {
    const { client } = makeSupabase([{
      ...organizationScope, organization_role: null, store_role: "cashier",
    }]);
    await expect(listSupabaseRetailerScopes(client)).resolves.toMatchObject([{
      organizationRole: null, storeRole: "cashier", storeId: "store-1",
    }]);
  });

  it("requires an explicit store selection", async () => {
    const { client } = makeSupabase([organizationScope]);
    await expect(requireSupabaseRetailerScope(client, "store-other"))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(requireSupabaseRetailerScope(client, "store-1"))
      .resolves.toMatchObject({ storeId: "store-1" });
  });

  it("fails closed on RPC errors", async () => {
    const { client } = makeSupabase(null, new Error("RLS denied"));
    await expect(listSupabaseRetailerScopes(client)).rejects.toBeInstanceOf(TRPCError);
  });

  it("returns no scopes when the caller has no active retailer store memberships", async () => {
    const { client } = makeSupabase([]);
    await expect(listSupabaseRetailerScopes(client)).resolves.toEqual([]);
  });

  it("drops malformed RPC rows rather than returning partial identities", async () => {
    const { client } = makeSupabase([{ ...organizationScope, store_id: null }]);
    await expect(listSupabaseRetailerScopes(client)).resolves.toEqual([]);
  });

  it("fails closed when the RPC returns a non-array payload", async () => {
    const { client } = makeSupabase({ store_id: "store-1" });
    await expect(listSupabaseRetailerScopes(client)).resolves.toEqual([]);
  });

  it("drops null, arrays and invalid organization roles", async () => {
    const { client } = makeSupabase([
      null, ["unexpected"],
      { ...organizationScope, organization_role: "superuser" },
      organizationScope,
    ]);
    await expect(listSupabaseRetailerScopes(client)).resolves.toHaveLength(1);
  });

  it("rejects a missing organization_role instead of treating it as store-only", async () => {
    const { organization_role: _ignored, ...incomplete } = organizationScope;
    const { client } = makeSupabase([incomplete]);
    await expect(listSupabaseRetailerScopes(client)).resolves.toEqual([]);
  });

  it("rejects blank identifiers and names", async () => {
    const { client } = makeSupabase([
      { ...organizationScope, store_id: " " },
      { ...organizationScope, organization_name: "" },
    ]);
    await expect(listSupabaseRetailerScopes(client)).resolves.toEqual([]);
  });
});
