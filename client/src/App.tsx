import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Switch } from "wouter";
import { CartDrawer } from "./components/CartDrawer";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import AdminHub from "./pages/AdminHub";
import AuthPage from "./pages/AuthPage";
import AdminControls from "./pages/AdminControls";
import CustomerBenefits from "./pages/CustomerBenefits";
import CustomerHome, { CustomerSettings } from "./pages/CustomerHome";
import CustomerLoyalty from "./pages/CustomerLoyalty";
import Home from "./pages/Home";
import NotFound from "./pages/NotFound";
import OrderStatus from "./pages/OrderStatus";
import CustomerOrders from "./components/SupabaseCustomerOrders";
import CustomerGroupBuying from "./pages/CustomerGroupBuying";
import SupplierGroupBuying from "./pages/SupplierGroupBuying";
import ProductDetail from "./pages/ProductDetail";
import RetailerHub from "./pages/RetailerHub";
import RetailerOnboarding from "./pages/RetailerOnboarding";
import RoleSelect from "./pages/RoleSelect";
import Shop from "./pages/Shop";

function Router() {
  return <Switch>
    <Route path="/" component={Home} />
    <Route path="/access" component={RoleSelect} />
    <Route path="/auth" component={AuthPage} />
    <Route path="/retailer/onboarding" component={RetailerOnboarding} />
    {/* Legacy manufacturer URLs now route into the retailer-owned Supplier Network and insights. */}
    <Route path="/manufacturer/ai-forecasts" component={() => <RetailerHub params={{}} initialView="Business insights" />} />
    <Route path="/manufacturer" component={() => <RetailerHub params={{}} initialView="Suppliers" />} />
    <Route path="/retailer/inventory" component={() => <RetailerHub params={{}} initialView="Inventory" />} />
    <Route path="/retailer/transactions" component={() => <RetailerHub params={{}} initialView="Transactions" />} />
    <Route path="/retailer/pos" component={() => <RetailerHub params={{}} initialView="POS / Billing" />} />
    <Route path="/retailer/orders" component={() => <RetailerHub params={{}} initialView="Orders" />} />
    <Route path="/retailer/products" component={() => <RetailerHub params={{}} initialView="Products" />} />
    <Route path="/retailer/brands" component={() => <RetailerHub params={{}} initialView="Brand Discovery" />} />
    <Route path="/retailer/purchasing" component={() => <RetailerHub params={{}} initialView="Purchasing" />} />
    <Route path="/retailer/group-buying" component={() => <RetailerHub params={{}} initialView="Group Buying" />} />
    <Route path="/retailer/supplier-group-buying" component={() => <SupplierGroupBuying mode="retailer" />} />
    <Route path="/supplier/group-buying" component={() => <SupplierGroupBuying mode="supplier" />} />
    <Route path="/retailer/suppliers" component={() => <RetailerHub params={{}} initialView="Suppliers" />} />
    <Route path="/retailer/ledger" component={() => <RetailerHub params={{}} initialView="Khata / Credit" />} />
    <Route path="/retailer/customers" component={() => <RetailerHub params={{}} initialView="Customers" />} />
    <Route path="/retailer/reports" component={() => <RetailerHub params={{}} initialView="Reports" />} />
    <Route path="/retailer/payments" component={() => <RetailerHub params={{}} initialView="Payments" />} />
    <Route path="/retailer/delivery" component={() => <RetailerHub params={{}} initialView="Delivery" />} />
    <Route path="/retailer/analytics" component={() => <RetailerHub params={{}} initialView="Business insights" />} />
    <Route path="/retailer/settings" component={() => <RetailerHub params={{}} initialView="Settings" />} />
    <Route path="/retailer/promotions" component={() => <RetailerHub params={{}} initialView="Offers" />} />
    <Route path="/retailer" component={RetailerHub} />
    <Route path="/customer/settings" component={CustomerSettings} />
    <Route path="/customer/loyalty" component={CustomerLoyalty} />
    <Route path="/customer/group-buying" component={CustomerGroupBuying} />
    <Route path="/customer/orders" component={CustomerOrders} />
    <Route path="/customer" component={CustomerHome} />
    <Route path="/admin" component={AdminHub} />
    <Route path="/admin/controls" component={AdminControls} />
    <Route path="/shop" component={Shop} />
    <Route path="/customer/benefits" component={CustomerBenefits} />
    <Route path="/shop/:handle" component={ProductDetail} />
    <Route path="/order-status" component={OrderStatus} />
    <Route path="/404" component={NotFound} />
    <Route component={NotFound} />
  </Switch>;
}

export default function App() {
  return <ErrorBoundary><ThemeProvider defaultTheme="light"><TooltipProvider><Toaster /><Router /><CartDrawer /></TooltipProvider></ThemeProvider></ErrorBoundary>;
}
