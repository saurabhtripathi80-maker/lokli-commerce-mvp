import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("inventory batch untracked quantity reconciliation", () => {
  const migration = readFileSync(
    "supabase/migrations/20261210180000_inventory_batch_untracked_reconciliation.sql",
    "utf8",
  );

  it("adds a nullable movement-level quantity so historical rows remain unknown", () => {
    expect(migration).toMatch(
      /add column if not exists batch_untracked_quantity numeric\(14,3\)/i,
    );
    expect(migration).not.toMatch(
      /batch_untracked_quantity numeric\(14,3\) not null/i,
    );
  });

  it("bounds the untracked quantity by the movement's negative stock delta", () => {
    expect(migration).toMatch(
      /batch_untracked_quantity\s*<=\s*greatest\(0,\s*-on_hand_delta\)/i,
    );
  });

  it("persists the quantity left after eligible FEFO batches are consumed", () => {
    expect(migration).toMatch(
      /set batch_untracked_quantity\s*=\s*v_remaining\s+where id\s*=\s*new\.id/is,
    );
    expect(migration).toMatch(
      /order by b\.expires_on asc nulls last, b\.created_at asc, b\.id\s+for update/i,
    );
  });

  it("preserves sale and fulfilment batch cost snapshots", () => {
    expect(migration).toMatch(
      /if new\.movement_type in \('sale', 'fulfilment'\) then\s+insert into public\.inventory_batch_consumptions/is,
    );
    expect(migration).toMatch(/cost_total_paise/i);
  });

  it("does not double-consume the dedicated batch expiry write-off path", () => {
    expect(migration).toMatch(/new\.reference_type = 'batch_expiry_writeoff'/i);
    expect(migration).toMatch(/set batch_untracked_quantity = 0/i);
  });
});
