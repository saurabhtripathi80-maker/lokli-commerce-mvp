import { PlatformTopbar } from "@/components/PlatformTopbar";
import { NativeMarketplaceSection } from "@/components/NativeMarketplaceSection";
import { demoProducts } from "@/data/demoCatalog";
import type { DemoProduct } from "@/data/demoCatalog";
import { Link } from "wouter";

type LocalStore = { name: string; area: string; distance: string; eta: string; minimum: string; closing: string; status: "Open" | "Closed"; trust: string; tag: string; region: string };
const stores: LocalStore[] = [
  { name: "Sharma General Store", area: "Golghar", distance: "1.2 km", eta: "15–25 min", minimum: "₹99 minimum", closing: "Closes 10 PM", status: "Open", trust: "Demo listing · not verified", tag: "Local essentials available", region: "Gorakhpur" },
  { name: "Anand Daily Needs", area: "Civil Lines", distance: "2.1 km", eta: "18–28 min", minimum: "₹149 minimum", closing: "Closes 9:30 PM", status: "Open", trust: "Demo listing · not verified", tag: "Local essentials available", region: "Gorakhpur" },
  { name: "Fresh Basket Local", area: "Gorakhpur East", distance: "2.8 km", eta: "20–30 min", minimum: "₹199 minimum", closing: "Closes 10 PM", status: "Open", trust: "Demo listing · not verified", tag: "Local essentials available", region: "Gorakhpur" },
];

type StoreOffer = { storeName: string; price: number; eta: string; stock: "In stock" | "Low stock" | "Unavailable" };
const nearbyStoreOffers: Record<string, StoreOffer[]> = {
  "surf-matic-2kg": [
    { storeName: "Sharma General Store", price: 345, eta: "25 min", stock: "In stock" },
    { storeName: "Kumar Daily Mart", price: 349, eta: "15 min", stock: "In stock" },
    { storeName: "Fresh Basket Local", price: 352, eta: "20 min", stock: "Unavailable" },
  ],
  "maggi-70g": [
    { storeName: "Sharma General Store", price: 12, eta: "15 min", stock: "In stock" },
    { storeName: "Anand Daily Needs", price: 12, eta: "18 min", stock: "In stock" },
    { storeName: "Fresh Basket Local", price: 13, eta: "20 min", stock: "In stock" },
  ],
};
export const getNearbyStoreOffers = (productId: string, price: number): StoreOffer[] => nearbyStoreOffers[productId] ?? stores.map((store, index) => ({ storeName: store.name, price: price + (index === 0 ? 0 : index), eta: store.eta.split("–")[0].trim() + " min", stock: index === 2 ? "Low stock" : "In stock" }));
export const storeRegions = ["All local", "Gorakhpur", "Lucknow", "Varanasi", "UP", "Bihar"] as const;

export const rapidSearchTerms = ["Milk", "Bread", "Eggs", "Noodles", "Tea", "Biscuits"];
const customerSearchAliases: Record<string, string[]> = { atta: ["aata", "ashirwad", "aashirvaad", "flour"], aata: ["atta", "aashirvaad"], milk: ["doodh", "taaza"], doodh: ["milk", "taaza"], salt: ["namak"], biscuits: ["biscuit", "biskit"], noodles: ["noodles", "noodle"], oil: ["tel"], tea: ["chai"], snacks: ["namkeen"] };
export const normalizeCustomerSearch = (query: string) => query.toLowerCase().trim().replace(/\s+/g, " ").replace(/ashirwad/g, "aashirvaad").replace(/biskit/g, "biscuit");
export const customerSearchMatch = (product: DemoProduct, query: string) => { const normalized = normalizeCustomerSearch(query); if (!normalized) return true; const searchText = normalizeCustomerSearch(`${product.name} ${product.brand} ${product.category} ${product.pack}`).replace(/[^a-z0-9]+/g, " "); const compactText = searchText.replace(/\s+/g, ""); return normalized.split(" ").filter(Boolean).every(token => { const aliases = customerSearchAliases[token] ?? []; return searchText.includes(token) || compactText.includes(token.replace(/[^a-z0-9]/g, "")) || aliases.some(alias => searchText.includes(alias) || compactText.includes(alias)); }); };
export const customerSearchSuggestions = (query: string) => query.trim().length < 2 ? [] : demoProducts.filter(product => customerSearchMatch(product, query)).slice(0, 5);
export const getCustomerQuickReorderProducts = (favorites: string[], recentlyViewed: string[]) => [...favorites, ...recentlyViewed].filter((id, index, list) => list.indexOf(id) === index).map(id => demoProducts.find(product => product.id === id)).filter((product): product is DemoProduct => Boolean(product)).slice(0, 8);
const quickSearches = rapidSearchTerms;

export default function CustomerHome() {
  return <div className="min-h-screen bg-[#fbfaf5] pb-10 text-[#243b30]">
    <PlatformTopbar role="customer" />
    <div className="mx-auto flex max-w-[1040px] justify-end gap-2 px-4 pt-3 sm:px-7">
      <Link href="/customer/orders" className="rounded-full border border-[#cbd9c8] bg-white px-4 py-2 text-xs font-semibold text-[#315e45]">My orders & tracking</Link>
    </div>
    <main className="mx-auto max-w-[1040px]">
      <NativeMarketplaceSection />
      <section className="mx-4 mt-5 grid gap-3 sm:grid-cols-2 sm:mx-7">
        <Link href="/customer/group-buying" className="rounded-2xl border border-[#d6e4d3] bg-[#f0f7ec] p-4 transition hover:border-[#9eb7a0]">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#6d816f]">Collective savings</p>
          <h2 className="mt-1 text-base font-semibold">Group Buying</h2>
          <p className="mt-1 text-xs leading-5 text-[#637067]">Explore retailer-led group deals and customer bookings.</p>
        </Link>
        <Link href="/customer/loyalty" className="rounded-2xl border border-[#e2dccd] bg-white p-4 transition hover:border-[#9eb7a0]">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#6d816f]">Rewards</p>
          <h2 className="mt-1 text-base font-semibold">Loyalty & wallet</h2>
          <p className="mt-1 text-xs leading-5 text-[#637067]">View eligible store rewards and promotional wallet information.</p>
        </Link>
      </section>
      <p className="mx-4 mt-5 text-center text-[10px] text-[#8a9188] sm:mx-7">Only published retailer offers and verified stock are shown in the live marketplace. Demo catalogue items are not purchasable.</p>
    </main>
  </div>;
}

