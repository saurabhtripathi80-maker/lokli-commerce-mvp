import { useCallback, useEffect, useState } from "react";
import { ArrowRight, ShoppingBasket, Sparkles, Truck, Zap, TicketPercent, RotateCcw, PackageSearch } from "lucide-react";
import { Link } from "wouter";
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
export const normalizeCustomerSearch=(query:string)=>query.toLowerCase().trim().replace(/\\s+/g," ").replace(/ashirwad/g,"aashirvaad").replace(/biskit/g,"biscuit");
export const customerSearchMatch=(product:DemoProduct,query:string)=>{const normalized=normalizeCustomerSearch(query);if(!normalized)return true;const searchText=normalizeCustomerSearch(`${product.name} ${product.brand} ${product.category} ${product.pack}`).replace(/[^a-z0-9]+/g," ");const compactText=searchText.replace(/\\s+/g,"");return normalized.split(" ").filter(Boolean).every(token=>{const aliases=customerSearchAliases[token]??[];return searchText.includes(token)||compactText.includes(token.replace(/[^a-z0-9]/g,""))||aliases.some(alias=>searchText.includes(alias)||compactText.includes(alias));});};
export const customerSearchSuggestions=(query:string)=>query.trim().length<2?[]:demoProducts.filter(product=>customerSearchMatch(product,query)).slice(0,5);
export const getCustomerQuickReorderProducts=(favorites:string[],recentlyViewed:string[])=>[...favorites,...recentlyViewed].filter((id,index,list)=>list.indexOf(id)===index).map(id=>demoProducts.find(product=>product.id===id)).filter((product):product is DemoProduct=>Boolean(product)).slice(0,8);

const dailyOfferSlides = [
 { title: "Aaj ki bachat, aapke paas", line: "Apne area ke local marts ke asli offers dekhiye.", accent: "Sirf live listings · Koi fake discount nahi." },
 { title: "Roz ka samaan, smart choice", line: "Nearby dukaano ke products aur prices ek jagah.", accent: "Apni pasand ki dukaan chuniye." },
 { title: "Local mart, fresh deals", line: "Aaj available offers aur naye products explore karein.", accent: "Price aur availability store listing se." },
];
const getDailyOfferIndex = () => {
 const now = new Date();
 const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
 return ((day % dailyOfferSlides.length) + dailyOfferSlides.length) % dailyOfferSlides.length;
};

export default function CustomerHome() {
 const [deliveryLocation,setDeliveryLocation]=useState<CustomerDeliveryLocationValue|null>(null);
 const [offerIndex,setOfferIndex]=useState(getDailyOfferIndex);
 const handleDeliveryLocationChange=useCallback((value:CustomerDeliveryLocationValue|null)=>setDeliveryLocation(value),[]);
 useEffect(()=>{
  const timer=window.setInterval(()=>setOfferIndex(current=>(current+1)%dailyOfferSlides.length),6500);
  return()=>window.clearInterval(timer);
 },[]);
 const dailySlide=dailyOfferSlides[offerIndex];
 return <div className="min-h-screen overflow-x-hidden bg-[linear-gradient(180deg,#fbf9ff_0%,#f6f2ff_46%,#fff8ef_100%)] pb-28 text-[#24134f] sm:pb-10">
  <PlatformTopbar role="customer" mode="dark"/>
  <main className="mx-auto max-w-[1240px] px-3 pt-3 sm:px-7 sm:pt-5">
   <section className="mb-3 rounded-[24px] border border-[#e9e1ff] bg-white/95 p-3 shadow-[0_8px_28px_rgba(40,24,115,.07)] sm:p-4">
    <CustomerDeliveryLocation onLocationChange={handleDeliveryLocationChange}/>
    <div className="customer-home-search mt-1"><CustomerGlobalSearch preferredLocation={deliveryLocation}/></div>
    <p className="mt-2 px-2 text-[10px] font-semibold text-[#827895]">Apne area mein samaan aur local dukaan dhoondhein</p>
   </section>
   <section aria-label="Lokli local shopping" className="relative isolate mb-4 overflow-hidden rounded-[30px] bg-gradient-to-br from-[#241078] via-[#5119b8] to-[#7923a9] px-5 py-6 text-white shadow-[0_18px_42px_rgba(64,25,153,.20)] sm:min-h-[250px] sm:px-8 sm:py-8">
    <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-64 w-64 rounded-full bg-[#ff8a24]/40 blur-3xl"/>
    <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-[24%] h-56 w-56 rounded-full bg-[#c6ff36]/30 blur-3xl"/>
    <div aria-hidden="true" className="pointer-events-none absolute right-5 top-5 rotate-12 text-[76px] opacity-20 sm:right-12 sm:text-[112px]">🛍️</div>
    <div className="relative max-w-[650px]">
     <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-[.15em] text-[#d9ff73]"><ShoppingBasket className="h-3.5 w-3.5"/> Aapka local bazaar</span>
     <h1 className="mt-3 max-w-xl text-[32px] font-black leading-[1.03] tracking-[-.05em] sm:text-[46px]">Ghar ka samaan.<br/><span className="text-[#caff48]">Apni local dukaan se.</span></h1>
     <p className="mt-2 max-w-md text-xs leading-5 text-white/90 sm:text-sm">Apne aas-paas ke marts dekhein, products compare karein aur aasaan shopping karein.</p>
     <button type="button" onClick={()=>window.dispatchEvent(new Event("lokli:open-customer-search"))} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#caff48] px-5 py-3 text-[11px] font-black text-[#25105e] shadow-lg transition hover:-translate-y-0.5 active:scale-[.98]">Samaan dhoondhein <ArrowRight className="h-4 w-4"/></button>
    </div>
    <div className="relative mt-5 flex flex-wrap gap-2 text-[9px] font-bold sm:absolute sm:bottom-6 sm:right-7 sm:mt-0 sm:flex-col sm:items-end">
     <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-2 backdrop-blur"><Truck className="h-3.5 w-3.5 text-[#d8ff70]"/> Local delivery</span>
     <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-2 backdrop-blur"><Zap className="h-3.5 w-3.5 text-[#ffe36d]"/> Simple shopping</span>
    </div>
   </section>
   <CustomerCategoryNav/>
   <section aria-label="Aaj ke Offers" className="relative mb-4 overflow-hidden rounded-[25px] border border-[#ffdfbd] bg-gradient-to-r from-[#fff0df] via-[#fff8ef] to-[#f0ffd9] p-4 shadow-[0_8px_24px_rgba(100,65,20,.06)] sm:flex sm:items-center sm:justify-between sm:gap-4 sm:p-5">
    <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-[#ff9a42]/15 blur-2xl"/>
    <div className="relative flex min-w-0 items-start gap-3">
     <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#ff8a24] text-white shadow-sm"><TicketPercent className="h-5 w-5"/></span>
     <div className="min-w-0" aria-live="polite"><p className="text-[9px] font-black uppercase tracking-[.15em] text-[#b65a12]">Aaj ke Offers · Roz naya spotlight</p><h2 className="mt-0.5 text-lg font-black tracking-tight text-[#2a1752]">{dailySlide.title}</h2><p className="mt-0.5 text-[11px] leading-4 text-[#765d45]">{dailySlide.line}</p><p className="mt-1 text-[10px] font-bold text-[#4f7a20]">{dailySlide.accent}</p>
      <div className="mt-2 flex gap-1.5" aria-label={`Offer banner ${offerIndex+1} of ${dailyOfferSlides.length}`}>{dailyOfferSlides.map((slide,index)=><span key={slide.title} className={`h-1.5 rounded-full transition-all ${index===offerIndex?"w-5 bg-[#ef8425]":"w-1.5 bg-[#d8c7ae]"}`}/>)}</div>
     </div>
    </div>
    <a href="#lokli-latest-offers-heading" className="relative mt-3 inline-flex shrink-0 items-center gap-2 rounded-full bg-[#ff8a24] px-4 py-2.5 text-[10px] font-black text-white transition hover:-translate-y-0.5 hover:bg-[#eb7410] sm:mt-0">Offers dekhein <ArrowRight className="h-3.5 w-3.5"/></a>
   </section>
   <section aria-label="Sasta Deals" className="scroll-mt-4">
    <div className="mb-2 flex items-end justify-between gap-2"><div><p className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#a05b91]">Aaj ki bachat</p><h2 className="text-xl font-black tracking-tight text-[#2b1b3a]">Sasta Deals</h2></div><span className="rounded-full bg-[#effbdc] px-3 py-1.5 text-[9px] font-extrabold text-[#4f7a20]">Live offers only</span></div>
    <div id="lokli-deals"><CustomerHomeHighlights preferredLocation={deliveryLocation}/></div>
   </section>
   <section aria-label="Nayi Cheezein" className="mt-6 scroll-mt-4">
    <div className="mb-2 flex items-end justify-between gap-2"><div><p className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#a05b91]">Local marts ki shelves</p><h2 className="text-xl font-black tracking-tight text-[#2b1b3a]">Nayi Cheezein</h2><p className="mt-0.5 text-[10px] text-[#897b91]">Jo products marts ne list kiye hain, woh yahan dekhein.</p></div><span className="grid h-10 w-10 place-items-center rounded-2xl bg-[#f0eaff] text-[#6532b6]"><PackageSearch className="h-5 w-5"/></span></div>
    <NativeMarketplaceSection preferredLocation={deliveryLocation}/>
   </section>
   <section aria-label="Group buying" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[#e7ddfb] bg-gradient-to-r from-[#f1eaff] via-white to-[#fff1e6] p-4 sm:p-5"><div><p className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#8a58bf]">Neighbourhood savings</p><h2 className="mt-1 text-lg font-black text-[#2b1b4a]">Shop together.</h2><p className="mt-0.5 text-[10px] text-[#81758f]">Padosiyon ke saath group deals explore karein.</p></div><Link href="/customer/group-buying" className="inline-flex items-center gap-2 rounded-full bg-[#6126b5] px-4 py-2.5 text-[10px] font-extrabold text-white">Explore group deals <ArrowRight className="h-3.5 w-3.5"/></Link></section>
   <section aria-label="Dobara Mangayein" className="mt-5 overflow-hidden rounded-[24px] border border-[#e6def8] bg-white p-4 shadow-[0_8px_25px_rgba(49,30,100,.05)] sm:p-5">
    <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#f0eaff] text-[#6432b5]"><RotateCcw className="h-5 w-5"/></span><div className="min-w-0 flex-1"><h2 className="text-base font-black text-[#2b1b4a]">Dobara Mangayein</h2><p className="mt-0.5 text-[10px] leading-4 text-[#81758f]">Apne purane orders dekhein aur wahi samaan phir se mangayein.</p></div><Link href="/customer/orders" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f0eaff] px-3 py-2 text-[10px] font-extrabold text-[#6030ac]">Orders <ArrowRight className="h-3 w-3"/></Link></div>
   </section>
   <CustomerEmergingBrands/>
   <div className="mt-5 flex justify-center"><CustomerInstallPrompt/></div>
   <footer className="mt-8 hidden items-center justify-center gap-5 rounded-2xl bg-gradient-to-r from-[#241078] via-[#4e16bb] to-[#241078] px-5 py-4 text-[10px] font-bold text-white/90 sm:flex"><span className="text-[#caff48]">📍 Lokli</span><span>Safe shopping</span><span>⚡ Local delivery</span><span>💚 Apni dukaan, apna shehar</span></footer>
  </main>
  <CustomerMobileNav active="home"/>
 </div>;
}
