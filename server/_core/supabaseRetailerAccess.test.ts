import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TRPCError } from "@trpc/server";
import {
  listSupabaseRetailerScopes,
  requireSupabaseRetailerScope,
} from "./supabaseRetailerAccess";

type QueryResult = { data: unknown[] | null; error: unknown | null };

function makeSupabase(responses: Record<string, QueryResult>) {
  const calls: Array<{ table: string; filters: Array<[string, string, unknown]> }> = [];
  const from = vi.fn((table: string) => {
    const call = { table, filters: [] as Array<[string, string, unknown]> };
    calls.push(call);
    const result = responses[table] ?? { data: [], error: null };
    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn((column: string, value: unknown) => {
        call.filters.push(["eq", column, value]);
        return builder;
      }),
      in: vi.fn((column: string, value: unknown) => {
        call.filters.push(["in", column, value]);
        return builder;
      }),
      then: (resolve: (value: QueryResult) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject),
    };
    return builder;
  });

  return { client: { from } as unknown as SupabaseClient, calls };
}

const organizationMembership = {
  organization_id: "org-1",
  role: "owner",
};
const organization = {
  id: "org-1",
  name: "ABC Retail",
  organization_type: "retailer",
  status: "active",
};
const stores = [
  { id: "store-1", organization_id: "org-1", name: "Main Mart", status: "active" },
  { id: "store-2", organization_id: "org-1", name: "Second Mart", status: "active" },
  { id: "store-draft", organization_id: "org-1", name: "Draft Mart", status: "draft" },
];

describe("Supabase retailer scope resolver", () => {
  it("returns only active stores in an active retailer organization", async () => {
    const { client, calls } = makeSupabase({
      organization_memberships: { data: [organizationMembership], error: null },
      organizations: { data: [organization], error: null },
      stores: { data: stores, error: null },
    });

    const scopes = await listSupabaseRetailerScopes(client, "user-uuid");

    expect(scopes).toEqual([
      {
        organizationId: "org-1",
        organizationName: "ABC Retail",
        organizationRole: "owner",
        storeId: "store-1",
        storeName: "Main Mart",
      },
      {
        organizationId: "org-1",
        organizationName: "ABC Retail",
        organizationRole: "owner",
        storeId: "store-2",
        storeName: "Second Mart",
      },
    ]);
    expect(calls[0].filters).toContainEqual(["eq", "user_id", "user-uuid"]);
    expect(calls[0].filters).toContainEqual(["eq", "status", "active"]);
    expect(calls[1].filters).toContainEqual(["eq", "organization_type", "retailer"]);
    expect(calls[1].filters).toContainEqual(["eq", "status", "active"]);
    expect(calls[2].filters).toContainEqual(["eq", "status", "active"]);
  });

  it("requires the caller to select an authorized store explicitly", async () => {
    const { client } = makeSupabase({
      organization_memberships: { data: [organizationMembership], error: null },
      organizations: { data: [organization], error: null },
      stores: { data: [stores[0]], error: null },
    });

    await expect(requireSupabaseRetailerScope(client, "user-uuid", "store-other"))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(requireSupabaseRetailerScope(client, "user-uuid", "store-1"))
      .resolves.toMatchObject({ storeId: "store-1", organizationId: "org-1" });
  });

  it("returns no scope when there are no active organization memberships", async () => {
    const { client, calls } = makeSupabase({
      organization_memberships: { data: [], error: null },
    });

    await expect(listSupabaseRetailerScopes(client, "user-uuid")).resolves.toEqual([]);
    expect(calls.map((call) => call.table)).toEqual(["organization_memberships"]);
  });

  it("fails closed when membership verification returns a database error", async () => {
    const { client } = makeSupabase({
      organization_memberships: { data: null, error: new Error("RLS denied") },
    });

    await expect(listSupabaseRetailerScopes(client, "user-uuid"))
      .rejects.toBeInstanceOf(TRPCError);
  });

  it("does not return supplier organizations as retailer scopes", async () => {
    const { client } = makeSupabase({
      organization_memberships: { data: [organizationMembership], error: null },
      organizations: {
        data: [{ ...organization, organization_type: "supplier" }],
        error: null,
      },
      stores: { data: [stores[0]], error: null },
    });

    await expect(listSupabaseRetailerScopes(client, "user-uuid")).resolves.toEqual([]);
  });

  it("does not bypass the current organization RLS boundary for store-only memberships", async () => {
    // The current organizations SELECT policy does not expose organization
    // metadata to a store-only member. Until that policy is safely revised,
    // the resolver must not infer or grant an organization scope.
    const { client, calls } = makeSupabase({
      organization_memberships: { data: [], error: null },
    });

    await expect(listSupabaseRetailerScopes(client, "user-uuid")).resolves.toEqual([]);
    expect(calls.map((call) => call.table)).toEqual(["organization_memberships"]);
  });
});
