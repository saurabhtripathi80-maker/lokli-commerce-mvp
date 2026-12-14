import { useState, type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Redirect, Route, Switch } from "wouter";
import { Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { startLogin } from "./const";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import AdminHub from "./pages/AdminHub";
import AuthPage from "./pages/AuthPage";
import AdminControls from "./pages/AdminControls";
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
import SupabaseRetailerProductRequest from "./components/SupabaseRetailerProductRequest";
import SupabaseAdminCatalogueReview from "./components/SupabaseAdminCatalogueReview";
import SupabaseAdminCatalogueImport from "./components/SupabaseAdminCatalogueImport";
import SupabaseAdminCatalogueImportReview from "./components/SupabaseAdminCatalogueImportReview";

function AdminRouteGate({ children }: { children: ReactNode }) {
  const [loginError, setLoginError] = useState("");
  const adminSession = trpc.auth.me.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });

  if (adminSession.isLoading) {
    return <main className="grid min-h-screen place-items-center bg-[#f5f4f9] p-6 text-[#2d2a42]"><div className="flex items-center gap-3 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Verifying administrator access…</div></main>;
  }

  if (adminSession.isError || !adminSession.data) {
    return <main className="grid min-h-screen place-items-center bg-[#f5f4f9] p-6 text-[#2d2a42]"><section className="w-full max-w-md rounded-3xl border border-[#dfdae9] bg-white p-7 text-center shadow-sm"><ShieldCheck className="mx-auto h-9 w-9 text-[#514978]" /><h1 className="mt-4 text-2xl font-semibold">Admin Login required</h1><p className="mt-3 text-sm leading-6 text-[#706d7c]">Use the platform Login below. This is separate from the Customer, Retailer and Supplier account login. After Login, your account must already have the platform Admin role.</p><button type="button" onClick={() => { const started = startLogin("/admin"); if (!started) setLoginError("Platform Login is not configured in this deployment. Please check the OAuth portal URL and App ID settings."); }} className="mt-6 rounded-full bg-[#4f4873] px-5 py-3 text-sm font-semibold text-white">Admin Login</button>{loginError && <p role="alert" className="mt-3 text-sm text-red-700">{loginError}</p>}<a href="/" className="mt-4 block text-sm font-medium text-[#625b7f]">Return to home</a></section></main>;
  }

  if (adminSession.data.role !== "admin") {
    return <main className="grid min-h-screen place-items-center bg-[#f5f4f9] p-6 text-[#2d2a42]"><section className="w-full max-w-md rounded-3xl border border-[#dfdae9] bg-white p-7 text-center shadow-sm"><ShieldAlert className="mx-auto h-9 w-9 text-[#a34b42]" /><h1 className="mt-4 text-2xl font-semibold">Admin access denied</h1><p className="mt-3 text-sm leading-6 text-[#706d7c]">You are logged in, but this account does not have the platform Admin role yet. Ask an existing platform owner to assign Admin access. A normal account cannot grant this permission to itself.{adminSession.data.email ? ` Logged in as ${adminSession.data.email}.` : ""}</p><a href="/" className="mt-6 inline-block rounded-full border border-[#cbc4dc] px-5 py-3 text-sm font-semibold text-[#4f4873]">Return to home</a></section></main>;
  }

  return <>{children}</>;
}

function Router() {
  return <Switch>
    <Route path="/" component={Home} />
    <Route path="/access" component={() => <Redirect to="/" />} />
    <Route path="/auth" component={AuthPage} />
    <Route path="/retailer/onboarding" component={RetailerOnboarding} />
    {/* Legacy manufacturer URLs now route into the retailer-owned Supplier Network and insights. */}
    <Route path="/manufacturer/ai-forecasts" component={() => <Redirect to="/retailer/analytics" />} />
    <Route path="/manufacturer" component={() => <Redirect to="/retailer/suppliers" />} />
    <Route path="/retailer/inventory" component={() => <RetailerHub params={{}} initialView="Inventory" />} />
    <Route path="/retailer/transactions" component={() => <RetailerHub params={{}} initialView="Transactions" />} />
    <Route path="/retailer/cash-register" component={() => <RetailerHub params={{}} initialView="Cash Register" />} />
    <Route path="/retailer/pos" component={() => <RetailerHub params={{}} initialView="POS / Billing" />} />
    <Route path="/retailer/orders" component={() => <RetailerHub params={{}} initialView="Orders" />} />
    <Route path="/retailer/products" component={() => <RetailerWorkspaceRouteFrame><SupabaseRetailerCataloguePage /></RetailerWorkspaceRouteFrame>} />
    <Route path="/retailer/catalogue-request" component={SupabaseRetailerProductRequest} />
    <Route path="/admin/catalogue" component={SupabaseAdminCatalogueReview} />
    <Route path="/admin/catalogue/import" component={SupabaseAdminCatalogueImport} />
    <Route path="/admin/catalogue/import/review" component={SupabaseAdminCatalogueImportReview} />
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
    <Route path="/admin" component={() => <AdminRouteGate><AdminHub /></AdminRouteGate>} />
    <Route path="/admin/controls" component={() => <AdminRouteGate><AdminControls /></AdminRouteGate>} />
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
