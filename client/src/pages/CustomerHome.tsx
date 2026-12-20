import { useCallback, useState } from "react";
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
 return <div className="min-h-screen overflow-x-hidden bg-[#faf8ff] pb-24 text-[#201a2e] sm:pb-10">
  <PlatformTopbar role="customer" mode="dark"/>
  <main className="mx-auto max-w-[1240px] px-4 pt-3 sm:px-7 sm:pt-5">
   <CustomerNearestStore preferredLocation={deliveryLocation}/>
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
