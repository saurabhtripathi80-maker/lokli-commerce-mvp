import { lazy, Suspense, useEffect } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Redirect, Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

const AuthPage = lazy(() => import("./pages/AuthPage"));
const CompanyCentralAdmin = lazy(() => import("./pages/CompanyCentralAdmin"));
const CompanyAdminDemo = lazy(() => import("./pages/CompanyAdminDemo"));
const PlatformSupportCenter = lazy(() => import("./pages/PlatformSupportCenter"));
const CustomerHome = lazy(() => import("./pages/CustomerHome"));
const CustomerOffers = lazy(() => import("./pages/CustomerOffers"));
const SupabaseCustomerSettings = lazy(() => import("./components/SupabaseCustomerSettings"));
const CustomerLoyalty = lazy(() => import("./pages/CustomerLoyalty"));
const Home = lazy(() => import("./pages/Home"));
const NotFound = lazy(() => import("./pages/NotFound"));
const CustomerOrders = lazy(() => import("./components/SupabaseCustomerOrders"));
const CustomerCheckout = lazy(() => import("./components/CustomerCheckout"));
const CustomerGroupBuying = lazy(() => import("./pages/CustomerGroupBuying"));
const SupplierGroupBuying = lazy(() => import("./pages/SupplierGroupBuying"));
const RetailerManufacturerBulkOffers = lazy(() => import("./components/RetailerManufacturerBulkOffers"));
const RetailerHub = lazy(() => import("./pages/RetailerHub"));
const RetailerWorkspaceRouteFrame = lazy(() =>
  import("@/components/RetailerWorkspaceShell").then(module => ({
    default: module.RetailerWorkspaceRouteFrame,
  })),
);
const RetailerOnboarding = lazy(() => import("./pages/RetailerOnboarding"));
const SupabaseRetailerCataloguePage = lazy(() =>
  import("./components/SupabaseRetailerCataloguePage").then(module => ({
    default: module.SupabaseRetailerCataloguePage,
  })),
);
const RetailerProductsWorkspace = lazy(() => import("./components/RetailerProductsWorkspace"));
const SupabaseRetailerProductRequest = lazy(() => import("./components/SupabaseRetailerProductRequest"));

function Router() {
  const [location] = useLocation();
  useEffect(() => {
    const isCustomerWorkspace = location === "/customer" || location.startsWith("/customer/");
    document.documentElement.dataset.lokliPlatformTheme = isCustomerWorkspace ? "customer" : "platform";
    return () => {
      delete document.documentElement.dataset.lokliPlatformTheme;
    };
  }, [location]);

  return <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Loading Lokli...</div>}>
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/access" component={() => <Redirect to="/" />} />
      <Route path="/auth" component={AuthPage} />
      <Route path="/support" component={PlatformSupportCenter} />
      <Route path="/retailer/onboarding" component={RetailerOnboarding} />
      {/* Legacy manufacturer URLs now route into the retailer-owned Supplier Network and insights. */}
      <Route path="/manufacturer/ai-forecasts" component={() => <Redirect to="/retailer/analytics" />} />
      <Route path="/manufacturer" component={() => <Redirect to="/retailer/suppliers" />} />
      <Route path="/retailer/inventory" component={() => <RetailerWorkspaceRouteFrame><RetailerProductsWorkspace /></RetailerWorkspaceRouteFrame>} />
      <Route path="/retailer/transactions" component={() => <RetailerHub params={{}} initialView="Transactions" />} />
      <Route path="/retailer/cash-register" component={() => <RetailerHub params={{}} initialView="Cash Register" />} />
      <Route path="/retailer/pos" component={() => <RetailerHub params={{}} initialView="POS / Billing" />} />
      <Route path="/retailer/orders" component={() => <RetailerHub params={{}} initialView="Orders" />} />
      <Route path="/retailer/products" component={() => <RetailerWorkspaceRouteFrame><RetailerProductsWorkspace /></RetailerWorkspaceRouteFrame>} />
      <Route path="/retailer/catalogue-request" component={SupabaseRetailerProductRequest} />
      <Route path="/retailer/brands" component={() => <RetailerWorkspaceRouteFrame><SupabaseRetailerCataloguePage /></RetailerWorkspaceRouteFrame>} />
      <Route path="/retailer/purchasing" component={() => <RetailerHub params={{}} initialView="Purchasing" />} />
      <Route path="/retailer/group-buying" component={() => <RetailerHub params={{}} initialView="Group Buying" />} />
      <Route path="/retailer/supplier-group-buying" component={() => <RetailerWorkspaceRouteFrame><SupplierGroupBuying mode="retailer" /></RetailerWorkspaceRouteFrame>} />
      <Route path="/retailer/supplier-offers" component={() => <RetailerWorkspaceRouteFrame><SupplierGroupBuying mode="retailer" /></RetailerWorkspaceRouteFrame>} />
      <Route path="/retailer/manufacturer-bulk-offers" component={() => <RetailerWorkspaceRouteFrame><RetailerManufacturerBulkOffers /></RetailerWorkspaceRouteFrame>} />
      <Route path="/supplier" component={() => <SupplierGroupBuying mode="supplier" view="dashboard" />} />
      <Route path="/supplier/profile" component={() => <SupplierGroupBuying mode="supplier" view="profile" />} />
      <Route path="/supplier/rfq" component={() => <SupplierGroupBuying mode="supplier" view="rfq" />} />
      <Route path="/supplier/catalogue" component={() => <SupplierGroupBuying mode="supplier" view="catalogue" />} />
      <Route path="/supplier/price-lists" component={() => <SupplierGroupBuying mode="supplier" view="price-lists" />} />
      <Route path="/supplier/trade-terms" component={() => <SupplierGroupBuying mode="supplier" view="trade-terms" />} />
      <Route path="/supplier/group-buying" component={() => <SupplierGroupBuying mode="supplier" view="group-buying" />} />
      <Route path="/supplier/purchase-orders" component={() => <SupplierGroupBuying mode="supplier" view="purchase-orders" />} />
      <Route path="/supplier/warehouse" component={() => <SupplierGroupBuying mode="supplier" view="warehouse" />} />
      <Route path="/supplier/quality" component={() => <SupplierGroupBuying mode="supplier" view="quality" />} />
      <Route path="/supplier/invoices" component={() => <SupplierGroupBuying mode="supplier" view="invoices" />} />
      <Route path="/supplier/returns" component={() => <SupplierGroupBuying mode="supplier" view="returns" />} />
      <Route path="/supplier/analytics" component={() => <SupplierGroupBuying mode="supplier" view="analytics" />} />
      <Route path="/supplier/retailers" component={() => <SupplierGroupBuying mode="supplier" view="retailers" />} />
      <Route path="/supplier/notifications" component={() => <SupplierGroupBuying mode="supplier" view="notifications" />} />
      <Route path="/retailer/suppliers" component={() => <RetailerHub params={{}} initialView="Suppliers" />} />
      <Route path="/retailer/ledger" component={() => <RetailerHub params={{}} initialView="Khata / Credit" />} />
      <Route path="/retailer/customers" component={() => <RetailerHub params={{}} initialView="Customers" />} />
      <Route path="/retailer/reports" component={() => <RetailerHub params={{}} initialView="Reports" />} />
      <Route path="/retailer/payments" component={() => <RetailerHub params={{}} initialView="Payments" />} />
      <Route path="/retailer/delivery" component={() => <RetailerHub params={{}} initialView="Delivery" />} />
      <Route path="/retailer/analytics" component={() => <RetailerHub params={{}} initialView="Business insights" />} />
      <Route path="/retailer/settings" component={() => <RetailerWorkspaceRouteFrame><RetailerOnboarding /></RetailerWorkspaceRouteFrame>} />
      <Route path="/retailer/promotions" component={() => <RetailerHub params={{}} initialView="Offers" />} />
      <Route path="/retailer" component={RetailerHub} />
      <Route path="/customer/offers" component={CustomerOffers} />
      <Route path="/customer/settings" component={SupabaseCustomerSettings} />
      <Route path="/customer/loyalty" component={CustomerLoyalty} />
      <Route path="/customer/group-buying" component={CustomerGroupBuying} />
      <Route path="/customer/orders" component={CustomerOrders} />
      <Route path="/customer/cart" component={CustomerCheckout} />
      <Route path="/customer/checkout" component={CustomerCheckout} />
      <Route path="/customer" component={CustomerHome} />
      <Route path="/company-admin/secure" component={CompanyCentralAdmin} />
      <Route path="/company-admin" component={CompanyCentralAdmin} />
      <Route path="/company-admin/demo" component={CompanyAdminDemo} />
      <Route path="/admin" component={() => <Redirect to="/company-admin" />} />
      <Route path="/admin/controls" component={() => <Redirect to="/company-admin" />} />
      <Route path="/admin/catalogue/import/review" component={() => <Redirect to="/company-admin" />} />
      <Route path="/admin/catalogue/import" component={() => <Redirect to="/company-admin" />} />
      <Route path="/admin/catalogue" component={() => <Redirect to="/company-admin" />} />
      <Route path="/shop" component={() => <Redirect to="/customer" />} />
      <Route path="/customer/benefits" component={() => <Redirect to="/customer/loyalty" />} />
      <Route path="/shop/:handle" component={() => <Redirect to="/customer" />} />
      <Route path="/order-status" component={() => <Redirect to="/customer/orders" />} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  </Suspense>;
}

export default function App() {
  return <ErrorBoundary><ThemeProvider defaultTheme="light"><TooltipProvider><Toaster /><Router /></TooltipProvider></ThemeProvider></ErrorBoundary>;
}
