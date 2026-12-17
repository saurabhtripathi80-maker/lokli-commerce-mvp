import { useCallback, useState } from "react";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { CustomerDeliveryLocation, type CustomerDeliveryLocationValue } from "@/components/CustomerDeliveryLocation";
import { CustomerGlobalSearch } from "@/components/CustomerGlobalSearch";
import { NativeMarketplaceSection } from "@/components/NativeMarketplaceSection";
import { CustomerMobileNav } from "@/components/CustomerMobileNav";
import { CustomerInstallPrompt } from "@/components/CustomerInstallPrompt";
import { CustomerHomeHighlights } from "@/components/CustomerHomeHighlights";
import { Link } from "wouter";
import { demoProducts } from "@/data/demoCatalog";
import type { DemoProduct } from "@/data/demoCatalog";
import { ArrowUpRight, BadgePercent, Box, MapPin, PackageCheck, Sparkles, Store, WalletCards } from "lucide-react";

type LocalStore = { name: string; area: string; distance: string; eta: string; minimum: string; closing: string; status: "Open" | "Closed"; trust: string; tag: string; region: string };
const stores: LocalStore[] = [
  { name: "Sharma General Store", area: "Golghar", distance: "1.2 km", eta: "15–25 min", minimum: "₹99 minimum", closing: "Closes 10 PM", status: "Open", trust: "Demo listing · not verified", tag: "Local essentials available", region: "Gorakhpur" },
  { name: "Anand Daily Needs", area: "Civil Lines", distance: "2.1 km", eta: "18–28 min", minimum: "₹149 minimum", closing: "Closes 9:30 PM", status: "Open", trust: "Demo listing · not verified", tag: "Local essentials available", region: "Gorakhpur" },
  { name: "Fresh Basket Local", area: "Gorakhpur East", distance: "2.8 km", eta: "20–30 min", minimum: "₹199 minimum", closing: "Closes 10 PM", status: "Open", trust: "Demo listing · not verified", tag: "Local essentials available", region: "Gorakhpur" },
];
type StoreOffer = { storeName: string; price: number; eta: string; stock: "In stock" | "Low stock" | "Unavailable" };
const nearbyStoreOffers: Record<string, StoreOffer[]> = {
  "surf-matic-2kg": [{ storeName: "Sharma General Store", price: 345, eta: "25 min", stock: "In stock" }, { storeName: "Kumar Daily Mart", price: 349, eta: "15 min", stock: "In stock" }, { storeName: "Fresh Basket Local", price: 352, eta: "20 min", stock: "Unavailable" }],
  "maggi-70g": [{ storeName: "Sharma General Store", price: 12, eta: "15 min", stock: "In stock" }, { storeName: "Anand Daily Needs", price: 12, eta: "18 min", stock: "In stock" }, { storeName: "Fresh Basket Local", price: 13, eta: "20 min", stock: "In stock" }],
};
export const getNearbyStoreOffers = (productId: string, price: number): StoreOffer[] => nearbyStoreOffers[productId] ?? stores.map((store, index) => ({ storeName: store.name, price: price + (index === 0 ? 0 : index), eta: store.eta.split("–")[0].trim() + " min", stock: index === 2 ? "Low stock" : "In stock" }));
export const storeRegions = ["All local", "Gorakhpur", "Lucknow", "Varanasi", "UP", "Bihar"] as const;
export const rapidSearchTerms = ["Milk", "Bread", "Eggs", "Noodles", "Tea", "Biscuits"];
const customerSearchAliases: Record<string, string[]> = { atta: ["aata", "ashirwad", "aashirvaad", "flour"], aata: ["atta", "aashirvaad"], milk: ["doodh", "taaza"], doodh: ["milk", "taaza"], salt: ["namak"], biscuits: ["biscuit", "biskit"], noodles: ["noodles", "noodle"], oil: ["tel"], tea: ["chai"], snacks: ["namkeen"] };
export const normalizeCustomerSearch = (query: string) => query.toLowerCase().trim().replace(/\s+/g, " ").replace(/ashirwad/g, "aashirvaad").replace(/biskit/g, "biscuit");
export const customerSearchMatch = (product: DemoProduct, query: string) => { const normalized = normalizeCustomerSearch(query); if (!normalized) return true; const searchText = normalizeCustomerSearch(`${product.name} ${product.brand} ${product.category} ${product.pack}`).replace(/[^a-z0-9]+/g, " "); const compactText = searchText.replace(/\s+/g, ""); return normalized.split(" ").filter(Boolean).every(token => { const aliases = customerSearchAliases[token] ?? []; return searchText.includes(token) || compactText.includes(token.replace(/[^a-z0-9]/g, "")) || aliases.some(alias => searchText.includes(alias) || compactText.includes(alias)); }); };
export const customerSearchSuggestions = (query: string) => query.trim().length < 2 ? [] : demoProducts.filter(product => customerSearchMatch(product, query)).slice(0, 5);
export const getCustomerQuickReorderProducts = (favorites: string[], recentlyViewed: string[]) => [...favorites, ...recentlyViewed].filter((id, index, list) => list.indexOf(id) === index).map(id => demoProducts.find(product => product.id === id)).filter((product): product is DemoProduct => Boolean(product)).slice(0, 8);

const shortcuts = [
  { href: "/customer/group-buying", label: "Group deals", sub: "Save together", icon: BadgePercent, tone: "from-violet-500/20 to-fuchsia-400/10", iconTone: "text-violet-700" },
  { href: "/customer/orders", label: "Track orders", sub: "Live order updates", icon: PackageCheck, tone: "from-cyan-400/20 to-blue-400/10", iconTone: "text-cyan-800" },
  { href: "/customer/loyalty", label: "Rewards wallet", sub: "Your store benefits", icon: WalletCards, tone: "from-lime-400/25 to-emerald-300/10", iconTone: "text-emerald-800" },
];

export default function CustomerHome() {
  const [deliveryLocation, setDeliveryLocation] = useState<CustomerDeliveryLocationValue | null>(null);
  const handleDeliveryLocationChange = useCallback((value: CustomerDeliveryLocationValue | null) => {
    setDeliveryLocation(value);
  }, []);
  return <div className="min-h-screen overflow-x-hidden bg-[#f5f7fb] pb-24 text-[#10182b] sm:pb-10">
    <PlatformTopbar role="customer" mode="dark" />
    <CustomerGlobalSearch />
    <main className="mx-auto max-w-[1240px] px-4 pt-4 sm:px-7 sm:pt-7">
      <CustomerDeliveryLocation onLocationChange={handleDeliveryLocationChange} />
      <section className="relative isolate overflow-hidden rounded-[30px] bg-gradient-to-br from-[#4b13b5] via-[#6816d2] to-[#17105a] px-5 py-8 text-white shadow-[0_24px_70px_rgba(75,19,181,.28)] sm:rounded-[38px] sm:px-9 sm:py-11 lg:px-12">
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-28 h-80 w-80 rounded-full bg-[#ff54c8]/35 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-36 right-[24%] h-72 w-72 rounded-full bg-[#b7ff3c]/30 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute right-8 top-8 hidden h-40 w-40 rounded-full border border-white/10 sm:block" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.2fr_.8fr]">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/8 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-[#c9f99a] backdrop-blur">
              <Sparkles className="h-3.5 w-3.5" /> GROUP BUYING ON LOKLI
            </div>
            <h1 className="mt-5 max-w-xl text-[42px] font-black leading-[.98] tracking-[-.065em] sm:text-6xl lg:text-[68px]">
              Shop together.<br /><span className="bg-gradient-to-r from-[#d5ff54] via-[#b7ff3c] to-[#f7ff9d] bg-clip-text text-transparent">Save more.</span>
            </h1>
            <p className="mt-5 max-w-lg text-sm leading-6 text-[#c1cadb] sm:text-base sm:leading-7">
              Bring your neighbourhood together, unlock better local deals and shop everyday essentials from nearby marts.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href="/customer/group-buying" className="inline-flex items-center gap-2 rounded-full bg-[#c8ff3d] px-5 py-3 text-xs font-extrabold text-[#21104f] shadow-[0_8px_25px_rgba(185,255,70,.28)] transition hover:-translate-y-0.5 hover:bg-[#e0ff80]">
                Explore group deals <ArrowUpRight className="h-4 w-4" />
              </Link>
              <a href="#shop-local" className="rounded-full border border-white/25 bg-white/10 px-5 py-3 text-xs font-bold text-white transition hover:bg-white/15">Shop local marts</a>
              <CustomerInstallPrompt />
            </div>
            <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-[10px] font-medium text-[#aebbd0]">
              <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-[#c8ff83]" /> Local-first shopping</span>
              <span className="inline-flex items-center gap-1.5"><Store className="h-3.5 w-3.5 text-[#c8ff83]" /> Independent neighbourhood marts</span>
            </div>
          </div>
          <div className="relative mx-auto hidden h-[280px] w-full max-w-[390px] lg:block">
            <div className="absolute right-5 top-3 h-56 w-56 rotate-[-9deg] rounded-[36px] border border-white/10 bg-gradient-to-br from-[#a7ed78]/20 via-[#4a91a8]/15 to-[#7866da]/25 shadow-2xl backdrop-blur-sm" />
            <div className="absolute right-12 top-10 grid h-48 w-48 rotate-[7deg] place-items-center rounded-[34px] border border-white/15 bg-gradient-to-br from-[#c9ff89] to-[#80d6b0] text-[#183326] shadow-[0_25px_65px_rgba(0,0,0,.25)]">
              <div className="text-center"><div className="mx-auto grid h-16 w-16 place-items-center rounded-[22px] bg-white/50"><Box className="h-9 w-9" /></div><p className="mt-4 text-sm font-black tracking-tight">Buy more.</p><p className="text-[10px] font-semibold opacity-70">Save more together.</p></div>
            </div>
            <div className="absolute bottom-2 left-1 rounded-2xl border border-white/15 bg-[#202b43]/90 px-4 py-3 shadow-xl backdrop-blur">
              <p className="text-[9px] font-bold uppercase tracking-[.16em] text-[#c8ff83]">The Lokli way</p><p className="mt-1 text-sm font-bold">Your local. Your choice.</p>
            </div>
          </div>
        </div>
      </section>

      <CustomerHomeHighlights preferredLocation={deliveryLocation} />

      <section className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {shortcuts.map(item => <Link key={item.href} href={item.href} className={`group flex items-center gap-3 overflow-hidden rounded-[22px] border border-[#e5e9f1] bg-gradient-to-br ${item.tone} bg-white p-4 transition duration-200 hover:-translate-y-1 hover:shadow-[0_14px_35px_rgba(30,43,72,.08)]`}>
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white shadow-sm ${item.iconTone}`}><item.icon className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold tracking-tight text-[#17223a]">{item.label}</span><span className="mt-0.5 block text-[11px] text-[#748097]">{item.sub}</span></span>
          <ArrowUpRight className="h-4 w-4 text-[#7c879b] transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </Link>)}
      </section>

      <NativeMarketplaceSection preferredLocation={deliveryLocation} />

      <section className="mt-5 overflow-hidden rounded-[26px] border border-[#e4e8f0] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-[10px] font-extrabold uppercase tracking-[.17em] text-[#8994a9]">Made for local commerce</p><h2 className="mt-1 text-lg font-black tracking-tight text-[#17223a]">Big convenience. Local connection.</h2><p className="mt-1 max-w-xl text-xs leading-5 text-[#7a8598]">Compare live store offers, manage your orders and discover retailer-led deals in one simple place.</p></div>
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#f0f6e9] text-[#4b7c35]"><Store className="h-6 w-6" /></span>
        </div>
      </section>
    </main>

    <CustomerMobileNav active="home" />
  </div>;
}
