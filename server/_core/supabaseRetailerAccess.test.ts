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

const organizationMembership = { organization_id: "org-1", role: "owner" };
const storeMembership = {
  store_id: "store-2",
  organization_id: "org-1",
  role: "cashier",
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
      store_memberships: { data: [storeMembership], error: null },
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
        storeRole: null,
      },
      {
        organizationId: "org-1",
        organizationName: "ABC Retail",
        organizationRole: "owner",
        storeId: "store-2",
        storeName: "Second Mart",
        storeRole: "cashier",
      },
    ]);
    expect(calls.find((call) => call.table === "organization_memberships")?.filters)
      .toContainEqual(["eq", "user_id", "user-uuid"]);
    expect(calls.find((call) => call.table === "organization_memberships")?.filters)
      .toContainEqual(["eq", "status", "active"]);
    expect(calls.find((call) => call.table === "organizations")?.filters)
      .toContainEqual(["eq", "organization_type", "retailer"]);
    expect(calls.find((call) => call.table === "stores")?.filters)
      .toContainEqual(["eq", "status", "active"]);
  });

  it("supports store-only membership without exposing sibling stores", async () => {
    const { client } = makeSupabase({
      organization_memberships: { data: [], error: null },
      store_memberships: { data: [storeMembership], error: null },
      // The caller's RLS-visible store result contains only the explicitly
      // assigned store. Organization metadata remains hidden by current RLS.
      stores: { data: [stores[1]], error: null },
    });

    await expect(listSupabaseRetailerScopes(client, "user-uuid")).resolves.toEqual([
      {
        organizationId: "org-1",
        organizationName: null,
        organizationRole: null,
        storeId: "store-2",
        storeName: "Second Mart",
        storeRole: "cashier",
      },
    ]);
  });

  it("requires the caller to select an authorized store explicitly", async () => {
    const { client } = makeSupabase({
      organization_memberships: { data: [organizationMembership], error: null },
      store_memberships: { data: [], error: null },
      organizations: { data: [organization], error: null },
      stores: { data: [stores[0]], error: null },
    });

    await expect(requireSupabaseRetailerScope(client, "user-uuid", "store-other"))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(requireSupabaseRetailerScope(client, "user-uuid", "store-1"))
      .resolves.toMatchObject({ storeId: "store-1", organizationId: "org-1" });
  });

  it("returns no scope when there are no active memberships", async () => {
    const { client } = makeSupabase({
      organization_memberships: { data: [], error: null },
      store_memberships: { data: [], error: null },
    });

    await expect(listSupabaseRetailerScopes(client, "user-uuid")).resolves.toEqual([]);
  });

  it("fails closed when either membership lookup returns a database error", async () => {
    const { client } = makeSupabase({
      organization_memberships: { data: [], error: null },
      store_memberships: { data: null, error: new Error("RLS denied") },
    });

    await expect(listSupabaseRetailerScopes(client, "user-uuid"))
      .rejects.toBeInstanceOf(TRPCError);
  });

  it("does not return supplier organizations as retailer scopes", async () => {
    const { client } = makeSupabase({
      organization_memberships: { data: [organizationMembership], error: null },
      store_memberships: { data: [], error: null },
      organizations: {
        data: [{ ...organization, organization_type: "supplier" }],
        error: null,
      },
      stores: { data: [stores[0]], error: null },
    });

    await expect(listSupabaseRetailerScopes(client, "user-uuid")).resolves.toEqual([]);
  });

  it("does not grant access from an inactive store membership", async () => {
    const { client } = makeSupabase({
      organization_memberships: { data: [], error: null },
      store_memberships: { data: [], error: null },
    });

    await expect(listSupabaseRetailerScopes(client, "user-uuid")).resolves.toEqual([]);
  });
});
