import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("legacy supplier adjustment RPC access", () => {
  const migration = readFileSync(
    "supabase/migrations/20261210170000_revoke_legacy_supplier_adjustment_note_rpc.sql",
    "utf8",
  );

  it("revokes direct authenticated access to the aggregate-only legacy RPC", () => {
    expect(migration).toMatch(/revoke\s+execute\s+on\s+function\s+public\.create_lokli_supplier_adjustment_note\s*\(/i);
    expect(migration).toMatch(/revoke\s+execute\s+on\s+function\s+private\.create_lokli_supplier_adjustment_note\s*\(/i);
    expect(migration).toMatch(/from\s+authenticated/i);
  });

  it("keeps the SKU-wise v2 RPC as the supported entry point", () => {
    expect(migration).not.toMatch(/revoke\s+execute\s+on\s+function\s+(public|private)\.create_lokli_supplier_adjustment_note_v2/i);
  });
});
