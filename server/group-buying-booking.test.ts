import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261207000200_group_buy_booking_hardening.sql", import.meta.url),
  "utf8",
);
const customerPage = fs.readFileSync(
  new URL("../client/src/pages/CustomerGroupBuying.tsx", import.meta.url),
  "utf8",
);
const supplierPage = fs.readFileSync(
  new URL("../client/src/pages/SupplierGroupBuying.tsx", import.meta.url),
  "utf8",
);

describe("Group Buying booking safeguards", () => {
  it("serializes customer bookings against the campaign row before checking capacity", () => {
    const booking = migration.split("create or replace function private.book_lokli_market_group_buy")[1]
      ?.split("create or replace function private.book_lokli_supplier_group_buy")[0] ?? "";
    expect(booking).toContain("auth.uid() is null");
    expect(booking).toMatch(/from public\.market_group_buy_campaigns where id=p_campaign_id for update/i);
    expect(booking).toContain("v_item.max_quantity_per_customer");
    expect(booking).toContain("v_item.max_total_quantity");
    expect(booking).toContain("b.status='booked'");
  });

  it("validates the selected campaign SKU and snapshots the current store offer price", () => {
    const booking = migration.split("create or replace function private.book_lokli_market_group_buy")[1]
      ?.split("create or replace function private.book_lokli_supplier_group_buy")[0] ?? "";
    expect(booking).toContain("v_item.selection_type='product'");
    expect(booking).toContain("v_item.selection_type='category'");
    expect(booking).toMatch(/from public\.store_product_offers[\s\S]*status='published' and available_for_sale/i);
    expect(booking).toContain("regular_price_paise,deal_price_paise");
    expect(booking).toContain("'payment_required',false");
  });

  it("requires an active retailer organisation membership for supplier bulk bookings", () => {
    const booking = migration.split("create or replace function private.book_lokli_supplier_group_buy")[1] ?? "";
    expect(booking).toContain("private.is_lokli_org_member(p_retailer_organization_id,'retailer')");
    expect(booking).toContain("p_retailer_organization_id");
    expect(supplierPage).toContain('p_retailer_organization_id:selectedOrg');
  });

  it("keeps the customer-facing booking promise explicit: no payment or stock reservation yet", () => {
    expect(customerPage).toContain("No payment or stock reservation is made here yet.");
    expect(customerPage).toContain('rpc("book_lokli_market_group_buy"');
  });
});
