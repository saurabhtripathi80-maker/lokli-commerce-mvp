import { describe, expect, it } from "vitest";
import fs from "node:fs";

const implementation = fs.readFileSync(
  new URL("../supabase/migrations/20261210121000_multi_invoice_cod_partial_billing.sql", import.meta.url),
  "utf8",
);
const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261210123000_partial_billing_rpc_security_wrapper.sql", import.meta.url),
  "utf8",
);

describe("partial billing RPC exposure", () => {
  it("keeps the privileged implementation in the private schema", () => {
    expect(implementation).toContain("create or replace function private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)");
    expect(implementation).toContain("security definer");
    expect(implementation).toContain("set search_path = ''");
    expect(migration).toContain("revoke all on function private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)");
    expect(migration).toContain("grant execute on function private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)");
    expect(migration).not.toContain("alter function public.create_lokli_order_pos_partial_sale");
  });

  it("exposes only an invoker wrapper to authenticated clients", () => {
    expect(migration).toContain("security invoker");
    expect(migration).toContain("revoke all on function public.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)");
    expect(migration).toContain("from public, anon");
    expect(migration).toContain("grant execute on function public.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)");
    expect(migration).toContain("to authenticated");
  });
});
