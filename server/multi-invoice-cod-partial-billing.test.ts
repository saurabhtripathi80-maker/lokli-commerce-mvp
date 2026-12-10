import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261210121000_multi_invoice_cod_partial_billing.sql", import.meta.url),
  "utf8",
);
const roundingMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261210074312_cap_partial_cod_invoice_rounding.sql", import.meta.url),
  "utf8",
);
const wrapperMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261210123000_partial_billing_rpc_security_wrapper.sql", import.meta.url),
  "utf8",
);
const cancellationGuardMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261210084940_prevent_order_cancellation_after_billing.sql", import.meta.url),
  "utf8",
);

describe("COD multi-invoice partial billing foundation", () => {
  it("blocks standard cancellation once an order has any billed quantity or invoice total", () => {
    expect(cancellationGuardMigration).toContain("create or replace function private.guard_lokli_order_cancellation_after_billing()");
    expect(cancellationGuardMigration).toContain("coalesce(old.billing_status, 'not_billed') <> 'not_billed'");
    expect(cancellationGuardMigration).toContain("coalesce(old.billed_total_paise, 0) > 0");
    expect(cancellationGuardMigration).toContain("oi.billed_quantity > 0");
    expect(cancellationGuardMigration).toContain("before update of status on public.store_orders");
    expect(cancellationGuardMigration).toContain("set search_path = ''");
    expect(cancellationGuardMigration).toContain("from public, anon, authenticated");
  });

  it("removes only the one-invoice-per-order restriction and preserves request/item uniqueness indexes", () => {
    expect(migration).toContain("drop index if exists public.pos_sales_one_sale_per_store_order");
    expect(migration).not.toContain("drop index if exists public.pos_sales_store_request_unique");
    expect(migration).not.toContain("drop index if exists public.pos_sale_items_one_order_item_per_invoice");
  });

  it("reconciles cumulative invoice totals and keeps delivery fee on the first invoice only", () => {
    expect(migration).toContain("sum(ps.grand_total_paise)");
    expect(migration).toContain("v_delivery_fee := 0");
    expect(migration).toContain("v_delivery_fee := v_order.delivery_fee_paise");
  });

  it("limits partial billing to authenticated COD orders", () => {
    expect(migration).toContain("v_order.payment_status <> 'cod_due'");
    expect(migration).toContain("create or replace function private.create_lokli_order_pos_partial_sale");
    expect(wrapperMigration).toContain("grant execute on function private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)");
    expect(wrapperMigration).toContain("grant execute on function public.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)");
    expect(wrapperMigration).toContain("from public, anon");
  });

  it("locks the order, order items, and inventory before consuming reserved quantities", () => {
    expect(migration).toContain("for update");
    expect(migration).toContain("for update of oi");
    expect(migration).toContain("on_hand_quantity = on_hand_quantity -");
    expect(migration).toContain("reserved_quantity = reserved_quantity -");
  });

  it("rejects duplicate, non-positive, cross-order, unreserved, and over-billed quantities", () => {
    expect(migration).toContain("v_item_count <> v_distinct_count");
    expect(migration).toContain("x.quantity <= 0");
    expect(migration).toContain("One or more selected items do not belong to this store order");
    expect(migration).toContain("Selected quantity exceeds the remaining reserved accepted quantity");
  });

  it("caps cumulative gross and tax rounding at the accepted line totals", () => {
    expect(roundingMigration).toContain("greatest(0, v_expected_gross - v_prior_gross)");
    expect(roundingMigration).toContain("greatest(0, v_expected_tax - v_prior_tax)");
  });

  it("keeps a private security-definer implementation behind a public invoker wrapper", () => {
    expect(migration).toContain("security definer");
    expect(migration).toContain("set search_path = ''");
    expect(wrapperMigration).toContain("security invoker");
    expect(wrapperMigration).toContain("set search_path = ''");
    expect(wrapperMigration).not.toContain("alter function public.create_lokli_order_pos_partial_sale");
  });
});
