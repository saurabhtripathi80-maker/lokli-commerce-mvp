import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Redirect, Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import AuthPage from "./pages/AuthPage";
import CompanyCentralAdmin from "./pages/CompanyCentralAdmin";
import CompanyAdminDemo from "./pages/CompanyAdminDemo";
import PlatformSupportCenter from "./pages/PlatformSupportCenter";
import CustomerHome from "./pages/CustomerHome";
import SupabaseCustomerSettings from "./components/SupabaseCustomerSettings";
import CustomerLoyalty from "./pages/CustomerLoyalty";
import Home from "./pages/Home";
import NotFound from "./pages/NotFound";
import CustomerOrders from "./components/SupabaseCustomerOrders";
import CustomerCheckout from "./components/CustomerCheckout";
import CustomerGroupBuying from "./pages/CustomerGroupBuying";
import SupplierGroupBuying from "./pages/SupplierGroupBuying";
import RetailerHub from "./pages/RetailerHub";
import { RetailerWorkspaceRouteFrame } from "@/components/RetailerWorkspaceShell";
import RetailerOnboarding from "./pages/RetailerOnboarding";
import RoleSelect from "./pages/RoleSelect";
import { SupabaseRetailerCataloguePage } from "./components/SupabaseRetailerCataloguePage";
import RetailerProductsWorkspace from "./components/RetailerProductsWorkspace";
import SupabaseRetailerProductRequest from "./components/SupabaseRetailerProductRequest";

function Router() {
  return <Switch>
    <Route path="/" component={Home} />
    <Route path="/access" component={() => <Redirect to="/" />} />
    <Route path="/auth" component={AuthPage} />
    <Route path="/support" component={PlatformSupportCenter} />
    <Route path="/retailer/onboarding" component={RetailerOnboarding} />
    {/* Legacy manufacturer URLs now route into the retailer-owned Supplier Network and insights. */}
    <Route path="/manufacturer/ai-forecasts" component={() => <Redirect to="/retailer/analytics" />} />
    <Route path="/manufacturer" component={() => <Redirect to="/retailer/suppliers" />} />
    <Route path="/retailer/inventory" component={() => <RetailerHub params={{}} initialView="Inventory" />} />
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
    <Route path="/supplier" component={() => <SupplierGroupBuying mode="supplier" />} />
    <Route path="/supplier/group-buying" component={() => <SupplierGroupBuying mode="supplier" />} />
    <Route path="/supplier/purchase-orders" component={() => <SupplierGroupBuying mode="supplier" />} />
    <Route path="/retailer/suppliers" component={() => <RetailerHub params={{}} initialView="Suppliers" />} />
    <Route path="/retailer/ledger" component={() => <RetailerHub params={{}} initialView="Khata / Credit" />} />
    <Route path="/retailer/customers" component={() => <RetailerHub params={{}} initialView="Customers" />} />
    <Route path="/retailer/reports" component={() => <RetailerHub params={{}} initialView="Reports" />} />
    <Route path="/retailer/payments" component={() => <RetailerHub params={{}} initialView="Payments" />} />
    <Route path="/retailer/delivery" component={() => <RetailerHub params={{}} initialView="Delivery" />} />
    <Route path="/retailer/analytics" component={() => <RetailerHub params={{}} initialView="Reports" />} />
    <Route path="/retailer/settings" component={() => <RetailerWorkspaceRouteFrame><RetailerOnboarding /></RetailerWorkspaceRouteFrame>} />
    <Route path="/retailer/promotions" component={() => <RetailerWorkspaceRouteFrame><SupabaseRetailerCataloguePage /></RetailerWorkspaceRouteFrame>} />
    <Route path="/retailer" component={RetailerHub} />
    <Route path="/customer/settings" component={SupabaseCustomerSettings} />
    <Route path="/customer/loyalty" component={CustomerLoyalty} />
    <Route path="/customer/group-buying" component={CustomerGroupBuying} />
    <Route path="/customer/orders" component={CustomerOrders} />
    <Route path="/customer/checkout" component={CustomerCheckout} />
    <Route path="/customer" component={CustomerHome} />
    <Route path="/company-admin/secure" component={CompanyCentralAdmin} />
    <Route path="/company-admin" component={CompanyAdminDemo} />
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
  </Switch>;
}

export default function App() {
  return <ErrorBoundary><ThemeProvider defaultTheme="light"><TooltipProvider><Toaster /><Router /></TooltipProvider></ThemeProvider></ErrorBoundary>;
}
