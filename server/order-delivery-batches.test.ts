import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261210024208_order_delivery_batch_foundation.sql", import.meta.url),
  "utf8",
);

describe("order delivery batch foundation", () => {
  it("creates separate order-level delivery batches and line-level quantities", () => {
    expect(migration).toContain("create table public.store_order_delivery_batches");
    expect(migration).toContain("create table public.store_order_delivery_batch_items");
    expect(migration).toContain("store_order_item_id uuid not null");
    expect(migration).toContain("quantity numeric(14,3) not null check (quantity > 0)");
    expect(migration).toContain("delivered_quantity numeric(14,3) not null default 0");
  });

  it("enforces store and order ownership through composite foreign keys", () => {
    expect(migration).toContain("foreign key (store_order_id, store_id)");
    expect(migration).toContain("foreign key (batch_id, store_order_id, store_id)");
    expect(migration).toContain("foreign key (store_order_item_id, store_order_id, store_id)");
    expect(migration).toContain("store_order_items_id_order_store_unique");
  });

  it("prevents invalid batch and delivered quantity states", () => {
    expect(migration).toContain("'staged','out_for_delivery','delivered','cancelled'");
    expect(migration).toContain("delivered_quantity <= quantity");
    expect(migration).toContain("status = 'delivered' and delivered_quantity = quantity");
    expect(migration).toContain("dispatched_at is not null and delivered_at is not null");
  });

  it("stores OTP verification per delivery batch, not once per full order", () => {
    expect(migration).toContain("create table public.store_order_delivery_batch_verifications");
    expect(migration).toContain("unique (batch_id)");
    expect(migration).toContain("otp_hash bytea not null");
    expect(migration).toContain("otp_attempt_count between 0 and 5");
  });

  it("keeps all batch ledgers private from direct client access", () => {
    expect(migration).toContain("alter table public.store_order_delivery_batches enable row level security");
    expect(migration).toContain("alter table public.store_order_delivery_batch_items enable row level security");
    expect(migration).toContain("alter table public.store_order_delivery_batch_verifications enable row level security");
    expect(migration).toContain("revoke all on public.store_order_delivery_batches from public, anon, authenticated");
    expect(migration).toContain("revoke all on public.store_order_delivery_batch_items from public, anon, authenticated");
    expect(migration).toContain("revoke all on public.store_order_delivery_batch_verifications from public, anon, authenticated");
  });
});
