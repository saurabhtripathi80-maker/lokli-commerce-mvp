import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Switch } from "wouter";
import { CartDrawer } from "./components/CartDrawer";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import NotFound from "./pages/NotFound";
import OrderStatus from "./pages/OrderStatus";
import ProductDetail from "./pages/ProductDetail";
import Shop from "./pages/Shop";
import Workspace from "./pages/Workspace";

function Router() {
  return <Switch>
    <Route path="/" component={Home} />
    <Route path="/shop" component={Shop} />
    <Route path="/shop/:handle" component={ProductDetail} />
    <Route path="/manufacturer"><Workspace role="manufacturer" /></Route>
    <Route path="/retailer"><Workspace role="retailer" /></Route>
    <Route path="/order-status" component={OrderStatus} />
    <Route path="/404" component={NotFound} />
    <Route component={NotFound} />
  </Switch>;
}

export default function App() {
  return <ErrorBoundary><ThemeProvider defaultTheme="light"><TooltipProvider><Toaster /><Router /><CartDrawer /></TooltipProvider></ThemeProvider></ErrorBoundary>;
}
