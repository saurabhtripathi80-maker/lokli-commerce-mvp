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
