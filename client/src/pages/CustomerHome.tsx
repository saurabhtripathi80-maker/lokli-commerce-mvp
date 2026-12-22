import { useCallback, useState } from "react";
import { ArrowRight, Clock3, ShoppingBasket, Sparkles, Truck } from "lucide-react";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { CustomerDeliveryLocation, type CustomerDeliveryLocationValue } from "@/components/CustomerDeliveryLocation";
import { CustomerGlobalSearch } from "@/components/CustomerGlobalSearch";
import { NativeMarketplaceSection } from "@/components/NativeMarketplaceSection";
import { CustomerMobileNav } from "@/components/CustomerMobileNav";
import { CustomerInstallPrompt } from "@/components/CustomerInstallPrompt";
import { CustomerHomeHighlights } from "@/components/CustomerHomeHighlights";
import { CustomerNearestStore } from "@/components/CustomerNearestStore";
import { CustomerCategoryNav } from "@/components/CustomerCategoryNav";
import { CustomerEmergingBrands } from "@/components/CustomerEmergingBrands";
import { demoProducts, type DemoProduct } from "@/data/demoCatalog";


type StoreOffer = { storeName: string; price: number; eta: string; stock: "In stock" | "Low stock" | "Unavailable" };
const nearbyStoreOffers: Record<string, StoreOffer[]> = {
 "surf-matic-2kg": [{storeName:"Sharma General Store",price:345,eta:"25 min",stock:"In stock"},{storeName:"Kumar Daily Mart",price:349,eta:"15 min",stock:"In stock"},{storeName:"Fresh Basket Local",price:352,eta:"20 min",stock:"Unavailable"}],
 "maggi-70g": [{storeName:"Sharma General Store",price:12,eta:"15 min",stock:"In stock"},{storeName:"Anand Daily Needs",price:12,eta:"18 min",stock:"In stock"},{storeName:"Fresh Basket Local",price:13,eta:"20 min",stock:"In stock"}]
};
type LocalStore = { name:string; eta:string };
const localStores:LocalStore[]=[
 {name:"Sharma General Store",eta:"15–25 min"},
 {name:"Anand Daily Needs",eta:"18–28 min"},
 {name:"Fresh Basket Local",eta:"20–30 min"}
];
export const getNearbyStoreOffers=(productId:string,price:number):StoreOffer[]=>nearbyStoreOffers[productId]??localStores.map((store,index)=>({storeName:store.name,price:price+(index===0?0:index),eta:store.eta.split("–")[0].trim()+" min",stock:index===2?"Low stock":"In stock"}));
export const storeRegions=["All local","Gorakhpur","Lucknow","Varanasi","UP","Bihar"] as const;
export const rapidSearchTerms=["Milk","Bread","Eggs","Noodles","Tea","Biscuits"];
const customerSearchAliases:Record<string,string[]>={atta:["aata","ashirwad","aashirvaad","flour"],aata:["atta","aashirvaad"],milk:["doodh","taaza"],doodh:["milk","taaza"],salt:["namak"],biscuits:["biscuit","biskit"],noodles:["noodle"],oil:["tel"],tea:["chai"],snacks:["namkeen"]};
export const normalizeCustomerSearch=(query:string)=>query.toLowerCase().trim().replace(/\s+/g," ").replace(/ashirwad/g,"aashirvaad").replace(/biskit/g,"biscuit");
export const customerSearchMatch=(product:DemoProduct,query:string)=>{
 const normalized=normalizeCustomerSearch(query);if(!normalized)return true;
 const searchText=normalizeCustomerSearch(`${product.name} ${product.brand} ${product.category} ${product.pack}`).replace(/[^a-z0-9]+/g," ");
 const compactText=searchText.replace(/\s+/g,"");
 return normalized.split(" ").filter(Boolean).every(token=>{const aliases=customerSearchAliases[token]??[];return searchText.includes(token)||compactText.includes(token.replace(/[^a-z0-9]/g,""))||aliases.some(alias=>searchText.includes(alias)||compactText.includes(alias));});
};
export const customerSearchSuggestions=(query:string)=>query.trim().length<2?[]:demoProducts.filter(product=>customerSearchMatch(product,query)).slice(0,5);
export const getCustomerQuickReorderProducts=(favorites:string[],recentlyViewed:string[])=>
 [...favorites,...recentlyViewed].filter((id,index,list)=>list.indexOf(id)===index).map(id=>demoProducts.find(product=>product.id===id)).filter((product):product is DemoProduct=>Boolean(product)).slice(0,8);

export default function CustomerHome() {
 const [deliveryLocation,setDeliveryLocation]=useState<CustomerDeliveryLocationValue|null>(null);
 const handleDeliveryLocationChange=useCallback((value:CustomerDeliveryLocationValue|null)=>setDeliveryLocation(value),[]);
 return <div className="min-h-screen overflow-x-hidden bg-[#fffaf6] pb-24 text-[#241b2f] sm:pb-10">
  <PlatformTopbar role="customer" mode="dark"/>
  <main className="mx-auto max-w-[1240px] px-4 pt-3 sm:px-7 sm:pt-5">
   <CustomerNearestStore preferredLocation={deliveryLocation}/>
   <section aria-label="Lokli local shopping" className="relative mb-4 mt-3 overflow-hidden rounded-[28px] bg-gradient-to-r from-[#5b21b6] via-[#7c2bd2] to-[#f05b9b] px-5 py-5 text-white shadow-[0_16px_38px_rgba(99,38,170,.20)] sm:px-7 sm:py-6">
    <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-14 h-44 w-44 rounded-full bg-[#ffe36e]/30 blur-2xl"/>
    <div aria-hidden="true" className="pointer-events-none absolute bottom-[-70px] right-[30%] h-36 w-36 rounded-full bg-[#7de7dc]/25 blur-2xl"/>
    <div className="relative flex flex-wrap items-center justify-between gap-4">
     <div className="max-w-xl">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-[.16em] text-[#fff0a6]"><Sparkles className="h-3.5 w-3.5"/> Your neighbourhood, on your phone</span>
      <h1 className="mt-3 text-[26px] font-black leading-[1.08] tracking-[-.045em] sm:text-3xl">Daily essentials.<br/><span className="text-[#ffe58b]">Happier local shopping.</span></h1>
      <p className="mt-2 max-w-md text-xs leading-5 text-white/85">Discover nearby marts, compare live prices and get your everyday picks delivered.</p>
      <a href="#shop-local" className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-[11px] font-extrabold text-[#6120ad] shadow-lg transition hover:-translate-y-0.5">Explore products <ArrowRight className="h-3.5 w-3.5"/></a>
     </div>
     <div className="relative grid grid-cols-2 gap-2 sm:w-[230px]">
      <div className="rounded-2xl border border-white/20 bg-white/15 p-3 backdrop-blur"><ShoppingBasket className="h-5 w-5 text-[#ffe58b]"/><p className="mt-2 text-[10px] font-extrabold">Local favourites</p><p className="mt-0.5 text-[9px] text-white/75">From nearby stores</p></div>
      <div className="mt-5 rounded-2xl border border-white/20 bg-white/15 p-3 backdrop-blur"><Truck className="h-5 w-5 text-[#a9fff0]"/><p className="mt-2 text-[10px] font-extrabold">Local delivery</p><p className="mt-0.5 text-[9px] text-white/75">Store-led fulfilment</p></div>
      <div className="col-span-2 flex items-center gap-2 rounded-2xl border border-white/20 bg-white/15 px-3 py-2 backdrop-blur"><Clock3 className="h-4 w-4 text-[#ffe58b]"/><p className="text-[9px] font-semibold text-white/90">Live availability and delivery estimates where provided by the mart</p></div>
     </div>
    </div>
   </section>
   <div className="mb-3"><CustomerDeliveryLocation onLocationChange={handleDeliveryLocationChange}/></div>
   <div className="mb-4 rounded-[22px] border border-[#ece5f8] bg-white p-2 shadow-[0_8px_26px_rgba(54,29,92,.05)]"><CustomerGlobalSearch/></div>
   <CustomerCategoryNav/>
   <div id="lokli-deals" className="scroll-mt-4"><CustomerHomeHighlights preferredLocation={deliveryLocation}/></div>
   <NativeMarketplaceSection preferredLocation={deliveryLocation}/>
   <CustomerEmergingBrands/>
   <div className="mt-4 flex justify-center"><CustomerInstallPrompt/></div>
  </main>
  <CustomerMobileNav active="home"/>
 </div>;
}
