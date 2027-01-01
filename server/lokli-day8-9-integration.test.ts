import { describe, expect, it } from "vitest";
import fs from "node:fs";

const source = (path: string) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

const app = source("../client/src/App.tsx");
const supplierWorkspace = source("../client/src/pages/SupplierGroupBuying.tsx");
const supplierProcurement = source("../client/src/components/SupplierProcurementPanel.tsx");
const retailerPurchasing = source("../client/src/components/SupabaseRetailerPurchasing.tsx");
const retailerOrders = source("../client/src/components/SupabaseOrderManagement.tsx");
const retailerHub = source("../client/src/pages/RetailerHub.tsx");
const customerCheckout = source("../client/src/components/CustomerCheckout.tsx");
const customerOrders = source("../client/src/components/SupabaseCustomerOrders.tsx");

describe("Lokli Day 8 cross-workspace integration contracts", () => {
  it("connects supplier catalogue, trade terms, purchase orders, dispatch, invoices and GRN", () => {
    expect(app).toContain('<Route path="/supplier/purchase-orders" component={() => <SupplierGroupBuying mode="supplier" view="purchase-orders" />} />');
    expect(supplierWorkspace).toContain("<SupplierProductSubmission orgs={orgs}/>");
    expect(supplierWorkspace).toContain('<SupplierTradeTermsPanel mode="supplier" orgs={orgs}/>');
    expect(supplierWorkspace).toContain('<SupplierProcurementPanel mode={mode} orgs={orgs} view={view}/>');
    expect(supplierProcurement).toContain('rpc("respond_lokli_purchase_order"');
    expect(supplierProcurement).toContain('rpc("dispatch_lokli_purchase_order"');
    expect(supplierProcurement).toContain('rpc("receive_lokli_purchase_order"');
    expect(supplierProcurement).toContain("SupplierInvoiceReconciliation");
    expect(supplierProcurement).toContain("SupplierInvoicePayments");
  });

  it("connects retailer replenishment to the supplier directory and purchase-order workflow", () => {
    expect(retailerPurchasing).toContain('rpc("list_lokli_retailer_procurement_partners_v1"');
    expect(retailerPurchasing).toContain('partner_type==="manufacturer"');
    expect(retailerPurchasing).toContain('rpc("create_lokli_manual_purchase_order"');
    expect(retailerPurchasing).toContain("<SupplierProcurementPanel mode=\"retailer\"");
    expect(supplierProcurement).toContain('rpc("set_lokli_purchase_order_delivery_store"');
    expect(supplierProcurement).toContain('rpc("receive_lokli_purchase_order"');
    expect(retailerOrders).toContain('.eq("store_id", storeId)');
  });

  it("connects customer checkout to store-wise orders and order tracking", () => {
    expect(app).toContain('<Route path="/customer/checkout" component={CustomerCheckout} />');
    expect(app).toContain('<Route path="/customer/orders" component={CustomerOrders} />');
    expect(customerCheckout).toContain('rpc("place_lokli_checkout_with_coupon"');
    expect(customerCheckout).toContain('rpc("preview_lokli_platform_coupon"');
    expect(customerCheckout).toContain("p_coupon_code: couponPreview?.code ?? null");
    expect(customerCheckout).toContain("p_address_id: selectedAddress");
    expect(customerCheckout).toContain("p_request_id: requestId");
    expect(customerOrders).toContain('.eq("customer_id", user.id)');
    expect(customerOrders).toContain('rpc("get_lokli_order_timeline"');
    expect(customerOrders).toContain("store_order_substitution_proposals");
  });

  it("keeps retailer and supplier operations behind authenticated workspace boundaries", () => {
    expect(retailerHub).toContain("if (!authLoading && !supabaseUser) setLocation(\"/auth?next=/retailer\")");
    expect(retailerHub).toContain("membership.role");
    expect(supplierWorkspace).toContain('.eq("user_id",user.id)');
    expect(supplierWorkspace).toContain('.eq("status","active")');
    expect(supplierProcurement).toContain(".in(field,orgs.map(o=>o.id))");
  });
});

describe("Lokli Day 9 responsive and permission acceptance contracts", () => {
  it("keeps supplier procurement forms usable at mobile and larger breakpoints", () => {
    expect(supplierProcurement).toContain("grid gap-2 sm:grid-cols-2");
    expect(supplierProcurement).toContain("grid gap-2 sm:grid-cols-2 lg:grid-cols-4");
    expect(supplierProcurement).toContain("flex flex-wrap");
  });

  it("keeps retailer purchasing and customer checkout responsive", () => {
    expect(retailerPurchasing).toContain("grid gap-3 sm:grid-cols-3");
    expect(retailerPurchasing).toContain("grid gap-4 xl:grid-cols");
    expect(customerCheckout).toContain("sm:grid-cols-2");
    expect(customerCheckout).toContain("max-w-");
  });

  it("scopes retailer order data to the selected store and customer history to the signed-in customer", () => {
    expect(retailerOrders).toContain('.eq("store_id", storeId)');
    expect(customerOrders).toContain('.eq("customer_id", user.id)');
    expect(customerOrders).toContain('.eq("recipient_user_id", user.id)');
  });
});
