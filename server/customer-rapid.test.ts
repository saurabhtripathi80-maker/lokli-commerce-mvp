import { describe, expect, it } from "vitest";
import fs from "node:fs";

const read = (path: string) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const home = read("../client/src/pages/CustomerHome.tsx");
const search = read("../client/src/components/CustomerGlobalSearch.tsx");
const categories = read("../client/src/components/CustomerCategoryNav.tsx");
const marketplace = read("../client/src/components/NativeMarketplaceSection.tsx");
const highlights = read("../client/src/components/CustomerHomeHighlights.tsx");
const checkout = read("../client/src/components/CustomerCheckout.tsx");
const groupBuying = read("../client/src/pages/CustomerGroupBuying.tsx");
const loyalty = read("../client/src/pages/CustomerLoyalty.tsx");

describe("LOKLI rapid-commerce customer discovery", () => {
  it("composes the customer home from live location, search, category and marketplace modules", () => {
    expect(home).toContain("Shop together.");
    expect(home).toContain("Explore group deals");
    expect(home).toContain("<CustomerDeliveryLocation");
    expect(home).toContain("<CustomerGlobalSearch");
    expect(home).toContain("<CustomerCategoryNav");
    expect(home).toContain("<CustomerHomeHighlights");
    expect(home).toContain("<NativeMarketplaceSection");
    expect(home).toContain("<CustomerEmergingBrands");
  });

  it("searches real products and marts through the Supabase marketplace search RPC", () => {
    expect(search).toContain('rpc("search_lokli_customer_marketplace_v1"');
    expect(search).toContain("term.length < 2");
    expect(search).toContain('.replace(/\\s+/g, " ")');
    expect(search).toContain("setResults((searchResponse.data ?? []) as SearchResult[])");
    expect(search).toContain("Is naam ka live product ya mart nahi mila");
  });

  it("compares the same brand and pack across nearby stores using live location and price data", () => {
    expect(search).toContain('rpc("get_lokli_customer_nearby_retailers_v1"');
    expect(search).toContain('rpc("search_lokli_customer_marketplace_v1"');
    expect(search).toContain('type SortMode = "cheapest" | "nearest" | "fastest"');
    expect(search).toContain('type FulfilmentMode = "delivery" | "pickup"');
    expect(search).toContain('Number(distanceKm) <= 2 ? 2000 : 3500');
    expect(search).toContain('₹0 delivery');
    expect(search).toContain('Sabse Sasta');
    expect(search).toContain('Sabse Tez');
    expect(search).toContain('exact stock quantity shared nahi hai');
  });

  it("builds category filters from the live retailer product catalogue", () => {
    expect(categories).toContain('rpc("get_lokli_customer_all_retailer_products_v1"');
    expect(categories).toContain("new Set<string>");
    expect(categories).toContain("/customer?category=");
    expect(categories).not.toContain("demoProducts");
  });

  it("loads all nearby marts and retailer products from backend APIs", () => {
    expect(marketplace).toContain('rpc("get_lokli_customer_nearby_retailers_v1"');
    expect(marketplace).toContain('rpc("get_lokli_customer_all_retailer_products_v1"');
    expect(marketplace).toContain("See all retailers");
    expect(marketplace).toContain("Opening soon");
    expect(marketplace).toContain("Delivery time coming soon");
    expect(marketplace).toContain("View mart products");
  });

  it("adds products to the authenticated customer's persistent multi-store cart", () => {
    expect(marketplace).toContain('rpc("add_lokli_cart_item"');
    expect(marketplace).toContain('from("carts")');
    expect(marketplace).toContain('from("cart_items")');
    expect(marketplace).toContain("Sign in to add products to your live cart");
  });

  it("uses backend data for featured campaigns, group deals and discounted store offers", () => {
    expect(highlights).toContain('rpc("get_lokli_customer_platform_campaigns"');
    expect(highlights).toContain('rpc("get_lokli_marketplace_stores_v2"');
    expect(highlights).toContain('rpc("get_lokli_marketplace_store_catalog_v2"');
    expect(highlights).not.toContain("demoProducts");
    expect(groupBuying).toContain('rpc("book_lokli_market_group_buy"');
    expect(groupBuying).toContain('rpc("convert_lokli_market_group_buy_booking"');
  });

  it("routes top discounted product cards through the same quantity-selected live cart and checkout flow", () => {
    expect(highlights).toContain('rpc("add_lokli_cart_item"');
    expect(highlights).toContain("p_quantity:quantity");
    expect(highlights).toContain("Choose quantity");
    expect(highlights).toContain("Add selected quantity to cart");
    expect(highlights).toContain('href="#shop-local"');
    expect(highlights).toContain('window.dispatchEvent(new Event("lokli:cart-updated"))');
    expect(marketplace).toContain('window.addEventListener("lokli:cart-updated"');
  });

  it("shows the configured SKU quantity unit beside pack size on every customer product banner", () => {
    expect(highlights).toContain("quantity_unit:string");
    expect(highlights).toContain("{offer.quantity_unit}");
    expect(highlights).toContain("{quantityOffer.quantity_unit}");
    expect(marketplace).toContain("quantity_unit:string");
    expect(marketplace).toContain("{product.quantity_unit}");
    expect(marketplace).toContain("{quantityProduct.quantity_unit}");
  });

  it("exposes live customer offers and active campaigns through the dedicated Offers destination", () => {
    const offers = read("../client/src/pages/CustomerOffers.tsx");
    const app = read("../client/src/App.tsx");
    const nav = read("../client/src/components/CustomerMobileNav.tsx");
    expect(offers).toContain('rpc("get_lokli_customer_platform_campaigns")');
    expect(offers).toContain('rpc("get_lokli_marketplace_stores_v2")');
    expect(offers).toContain('rpc("get_lokli_marketplace_store_catalog_v2"');
    expect(offers).toContain('from("market_group_buy_campaigns")');
    expect(offers).toContain("track_lokli_platform_campaign_event");
    expect(offers).toContain('rpc("get_lokli_customer_available_coupons"');
    expect(offers).toContain("Use at checkout");
    expect(offers).toContain("minimum_order_paise");
    expect(checkout).toContain("lokli.customer.coupon");
    expect(checkout).toContain("prefilledCouponApplied");
    expect(offers).toContain('href="/customer/loyalty"');
    expect(app).toContain('path="/customer/offers" component={CustomerOffers}');
    expect(nav).toContain('href: "/customer/offers", label: "Offers"');
  });

  it("keeps the customer and retailer order lifecycle connected with realtime updates", () => {
    const customerOrders = read("../client/src/components/SupabaseCustomerOrders.tsx");
    const retailerOrders = read("../client/src/components/SupabaseOrderManagement.tsx");
    expect(customerOrders).toContain('table: "store_orders"');
    expect(customerOrders).toContain('filter: `customer_id=eq.${user.id}`');
    expect(customerOrders).toContain('rpc("get_lokli_order_timeline"');
    expect(retailerOrders).toContain('table: "store_orders"');
    expect(retailerOrders).toContain('filter: `store_id=eq.${storeId}`');
    expect(retailerOrders).toContain('rpc("manage_lokli_store_order"');
    expect(retailerOrders).toContain("const selected = filtered.find(order => order.id === selectedId) ?? filtered[0] ?? null;");
  });

  it("shows multi-store cart subtotals, delivery fees, combined total and only verified single-store savings", () => {
    expect(checkout).toContain('rpc("get_lokli_customer_nearby_retailers_v1"');
    expect(checkout).toContain('const deliveryFeeForDistance');
    expect(checkout).toContain('Number(distanceKm) <= 2 ? 2000 : 3500');
    expect(checkout).toContain('const extraStoreFee = index > 0 ? 1500 : 0');
    expect(checkout).toContain('aria-label="Store-wise cart totals"');
    expect(checkout).toContain('Estimated cart total');
    expect(checkout).toContain('Ek hi dukaan se lo');
    expect(checkout).toContain('same products aur pack size ek mart mein available hain');
    expect(checkout).toContain('Checkout order amount server-side confirm hota hai');
  });

  it("explains how to populate an empty live cart for a real test order", () => {
    expect(checkout).toContain('rpc("get_lokli_customer_cart_v1")');
    expect(checkout).not.toContain('from("cart_items")');
    expect(checkout).toContain("Your live Lokli cart is empty");
    expect(checkout).toContain("browse a published, in-stock product from a live local mart");
    expect(checkout).toContain('href="/customer#shop-local"');
  });

  it("connects delivered customer orders to the return-request workflow", () => {
    const customerOrders = read("../client/src/components/SupabaseCustomerOrders.tsx");
    const customerReturns = read("../client/src/components/CustomerOrderReturnPanel.tsx");
    const retailerReturns = read("../client/src/components/RetailerCustomerReturns.tsx");
    const retailerOrders = read("../client/src/components/SupabaseOrderManagement.tsx");
    const inventory = read("../client/src/components/SupabaseRetailerInventory.tsx");
    expect(customerOrders).toContain("<CustomerOrderReturnPanel");
    expect(customerReturns).toContain('rpc("create_lokli_customer_return_request"');
    expect(customerReturns).toContain('table:"customer_order_returns"');
    expect(retailerOrders).toContain("<RetailerCustomerReturns");
    expect(retailerReturns).toContain('rpc("respond_lokli_customer_return"');
    expect(retailerReturns).toContain('rpc("inspect_lokli_customer_return"');
    expect(retailerReturns).toContain("sealed_good");
    expect(retailerReturns).toContain("broken_seal");
    expect(inventory).toContain("<RetailerReturnQuarantinePanel");
  });

  it("loads customer wallet and store loyalty history from Supabase tables", () => {
    expect(loyalty).toContain('from("wallet_accounts")');
    expect(loyalty).toContain('from("wallet_transactions")');
    expect(loyalty).toContain('from("store_loyalty_accounts")');
    expect(loyalty).toContain('from("store_loyalty_transactions")');
  });
  it("keeps the cart review route separate from the direct checkout route and verifies the created order response", () => {
    expect(checkout).toContain('useState(() => location === "/customer/checkout")');
    expect(checkout).toContain('setCheckoutStarted(location === "/customer/checkout")');
    expect(checkout).toContain('navigate("/customer/checkout")');
    expect(checkout).toContain('navigate("/customer/cart")');
    expect(checkout).toContain("confirmedCheckout?.checkout_group_id");
    expect(checkout).toContain("confirmedOrderCount < 1");
    expect(highlights).toContain('href="/customer/cart"');
    expect(highlights).not.toContain('href="/customer/checkout"');
  });

});