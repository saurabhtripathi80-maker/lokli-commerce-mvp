import { useCallback, useState } from "react";
import { ArrowRight, ShoppingBasket, Sparkles, Truck, Users, Zap, TicketPercent } from "lucide-react";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { CustomerDeliveryLocation, type CustomerDeliveryLocationValue } from "@/components/CustomerDeliveryLocation";
import { CustomerGlobalSearch } from "@/components/CustomerGlobalSearch";
import { NativeMarketplaceSection } from "@/components/NativeMarketplaceSection";
import { CustomerMobileNav } from "@/components/CustomerMobileNav";
import { CustomerInstallPrompt } from "@/components/CustomerInstallPrompt";
import { CustomerHomeHighlights } from "@/components/CustomerHomeHighlights";
import { CustomerCategoryNav } from "@/components/CustomerCategoryNav";
import { CustomerEmergingBrands } from "@/components/CustomerEmergingBrands";
import { demoProducts, type DemoProduct } from "@/data/demoCatalog";

const customerSearchAliases:Record<string,string[]>={atta:["aata","ashirwad","aashirvaad","flour"],aata:["atta","aashirvaad"],milk:["doodh","taaza"],doodh:["milk","taaza"],salt:["namak"],biscuits:["biscuit","biskit"],noodles:["noodle"],oil:["tel"],tea:["chai"],snacks:["namkeen"]};
export const storeRegions=["All local","Gorakhpur","Lucknow","Varanasi","UP","Bihar"] as const;
export const rapidSearchTerms=["Milk","Bread","Eggs","Noodles","Tea","Biscuits"];
export const normalizeCustomerSearch=(query:string)=>query.toLowerCase().trim().replace(/\s+/g," ").replace(/ashirwad/g,"aashirvaad").replace(/biskit/g,"biscuit");
export const customerSearchMatch=(product:DemoProduct,query:string)=>{const normalized=normalizeCustomerSearch(query);if(!normalized)return true;const searchText=normalizeCustomerSearch(`${product.name} ${product.brand} ${product.category} ${product.pack}`).replace(/[^a-z0-9]+/g," ");const compactText=searchText.replace(/\s+/g,"");return normalized.split(" ").filter(Boolean).every(token=>{const aliases=customerSearchAliases[token]??[];return searchText.includes(token)||compactText.includes(token.replace(/[^a-z0-9]/g,""))||aliases.some(alias=>searchText.includes(alias)||compactText.includes(alias));});};
export const customerSearchSuggestions=(query:string)=>query.trim().length<2?[]:demoProducts.filter(product=>customerSearchMatch(product,query)).slice(0,5);
export const getCustomerQuickReorderProducts=(favorites:string[],recentlyViewed:string[])=>[...favorites,...recentlyViewed].filter((id,index,list)=>list.indexOf(id)===index).map(id=>demoProducts.find(product=>product.id===id)).filter((product):product is DemoProduct=>Boolean(product)).slice(0,8);

const dailyOfferSlides = [
 { title: "Aaj ke Offers", line: "Aapke aas-paas ke marts ke live price drops dekho.", accent: "Fresh deals, seedha local dukaan se." },
 { title: "Roz ki shopping, smart bachat", line: "Nearby stores ke offers aur product prices ek jagah dekho.", accent: "Jo sahi lage, wahi choose karo." },
 { title: "Local mart, naye offers", line: "Nearby stores ke active offers yahin milenge.", accent: "No fake discounts. Sirf live listings." },
];
const getDailyOfferSlide = () => {
 const now = new Date();
 const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
 return dailyOfferSlides[((day % dailyOfferSlides.length) + dailyOfferSlides.length) % dailyOfferSlides.length];
};

export default function CustomerHome() {
 const dailySlide = getDailyOfferSlide();
 const [deliveryLocation,setDeliveryLocation]=useState<CustomerDeliveryLocationValue|null>(null);
 const handleDeliveryLocationChange=useCallback((value:CustomerDeliveryLocationValue|null)=>setDeliveryLocation(value),[]);
 return <div className="min-h-screen overflow-x-hidden bg-[linear-gradient(180deg,#faf7ff_0%,#f7f4ff_42%,#fff9f2_100%)] pb-28 text-[#21134b] sm:pb-10">
  <PlatformTopbar role="customer" mode="dark"/>
  <main className="mx-auto max-w-[1240px] px-3 pt-3 sm:px-7 sm:pt-5">
   <section className="mb-3 rounded-[22px] border border-[#e8e2ff] bg-white p-2.5 shadow-[0_8px_28px_rgba(40,24,115,.07)] sm:p-3">
    <CustomerDeliveryLocation onLocationChange={handleDeliveryLocationChange}/>
    <div className="customer-home-search mt-1"><CustomerGlobalSearch/></div>
   </section>
   <section aria-label="Lokli local shopping" className="relative isolate mb-4 min-h-[220px] overflow-hidden rounded-[28px] bg-gradient-to-br from-[#241078] via-[#5314c5] to-[#a51ed0] px-5 py-6 text-white shadow-[0_18px_42px_rgba(64,25,153,.22)] sm:min-h-[250px] sm:px-8 sm:py-8">
    <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-64 w-64 rounded-full bg-[#f42d9d]/45 blur-3xl"/>
    <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-[24%] h-56 w-56 rounded-full bg-[#c6ff36]/35 blur-3xl"/>
    <div aria-hidden="true" className="pointer-events-none absolute right-5 top-5 rotate-12 text-[76px] opacity-20 sm:right-12 sm:text-[112px]">🛒</div>
    <div className="relative max-w-[650px]">
     <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-[.16em] text-[#d9ff73]"><Users className="h-3.5 w-3.5"/> Local group buying</span>
     <h1 className="mt-3 max-w-xl text-[32px] font-black leading-[1.03] tracking-[-.05em] sm:text-[46px]">Shop together.<br/><span className="text-[#caff48]">Save more.</span></h1>
     <p className="mt-2 max-w-md text-xs leading-5 text-white/85 sm:text-sm">Discover neighbourhood deals, shop trusted local marts and get everyday essentials delivered.</p>
     <a href="/customer/group-buying" className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#caff48] px-5 py-3 text-[11px] font-black text-[#25105e] shadow-lg transition hover:-translate-y-0.5 hover:bg-[#dcff8c]">Explore group deals <ArrowRight className="h-4 w-4"/></a>
    </div>
    <div className="relative mt-5 flex flex-wrap gap-2 text-[9px] font-bold sm:absolute sm:bottom-6 sm:right-7 sm:mt-0 sm:flex-col sm:items-end">
     <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-2 backdrop-blur"><ShoppingBasket className="h-3.5 w-3.5 text-[#d8ff70]"/> Buy more, save more</span>
     <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-2 backdrop-blur"><Truck className="h-3.5 w-3.5 text-[#8fffe2]"/> Local mart delivery</span>
     <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-2 backdrop-blur"><Zap className="h-3.5 w-3.5 text-[#ffe36d]"/> Fresh local offers</span>
    </div>
   </section>
   <CustomerCategoryNav/>
   <section aria-label="Aaj ke Offers" className="mb-4 overflow-hidden rounded-[24px] border border-[#ffe0bd] bg-gradient-to-r from-[#fff1df] via-[#fff8ed] to-[#f1ffd9] p-4 shadow-[0_8px_24px_rgba(100,65,20,.06)] sm:flex sm:items-center sm:justify-between sm:gap-4 sm:p-5">
    <div className="flex min-w-0 items-start gap-3">
     <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#ff8a24] text-white shadow-sm"><TicketPercent className="h-5 w-5"/></span>
     <div className="min-w-0"><p className="text-[9px] font-black uppercase tracking-[.16em] text-[#b65a12]">Aaj ka spotlight · Daily refresh</p><h2 className="mt-0.5 text-lg font-black tracking-tight text-[#2a1752]">{dailySlide.title}</h2><p className="mt-0.5 text-[11px] leading-4 text-[#765d45]">{dailySlide.line}</p><p className="mt-1 text-[10px] font-bold text-[#4f7a20]">{dailySlide.accent}</p></div>
    </div>
    <a href="#lokli-latest-offers-heading" className="mt-3 inline-flex shrink-0 items-center gap-2 rounded-full bg-[#ff8a24] px-4 py-2.5 text-[10px] font-black text-white transition hover:-translate-y-0.5 hover:bg-[#eb7410] sm:mt-0">Offers dekho <ArrowRight className="h-3.5 w-3.5"/></a>
   </section>
   <div id="lokli-deals" className="scroll-mt-4"><CustomerHomeHighlights preferredLocation={deliveryLocation}/></div>
   <NativeMarketplaceSection preferredLocation={deliveryLocation}/>
   <CustomerEmergingBrands/>
   <div className="mt-5 flex justify-center"><CustomerInstallPrompt/></div>
   <footer className="mt-8 hidden items-center justify-center gap-5 rounded-2xl bg-gradient-to-r from-[#241078] via-[#4e16bb] to-[#241078] px-5 py-4 text-[10px] font-bold text-white/90 sm:flex"><span className="text-[#caff48]">📍 Lokli</span><span>Safe & secure</span><span>⚡ Fast local delivery</span><span>💚 Shop local, grow local</span></footer>
  </main>
  <CustomerMobileNav active="home"/>
 </div>;
}
