import { useEffect, useState } from "react";
import { Clock3, MapPin, Store } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

type NearbyStore = { store_id:string; store_name:string; distance_km:number|null; average_delivery_minutes:number|null; area:string|null; city:string|null; can_order:boolean };

export function CustomerNearestStore({ preferredLocation=null }: { preferredLocation?: { locality:string; city:string; postalCode:string; latitude?:number|null; longitude?:number|null }|null }) {
  const [store,setStore]=useState<NearbyStore|null>(null);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let active=true;
    const load=async()=>{
      setLoading(true);
      const {data,error}=await getSupabaseClient().rpc("get_lokli_customer_nearby_retailers_v1",{
        p_customer_latitude:preferredLocation?.latitude??null,
        p_customer_longitude:preferredLocation?.longitude??null,
        p_locality:preferredLocation?.locality??null,
        p_city:preferredLocation?.city??null,
        p_postal_code:preferredLocation?.postalCode??null
      });
      if(!active)return;
      if(!error){
        const rows=((data??[]) as NearbyStore[]).slice().sort((a,b)=>(a.distance_km??Number.POSITIVE_INFINITY)-(b.distance_km??Number.POSITIVE_INFINITY));
        setStore(rows[0]??null);
      } else setStore(null);
      setLoading(false);
    };
    void load().catch(()=>{if(active){setStore(null);setLoading(false);}});
    return()=>{active=false;};
  },[preferredLocation?.latitude,preferredLocation?.longitude,preferredLocation?.locality,preferredLocation?.city,preferredLocation?.postalCode]);
  return <section aria-label="Nearest store" className="mb-3 flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-[#32106e] via-[#5420a5] to-[#7228bd] px-4 py-3 text-white shadow-[0_10px_28px_rgba(74,29,140,.18)]">
    <div className="flex min-w-0 items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15"><Store className="h-5 w-5"/></span><div className="min-w-0"><p className="text-[9px] font-extrabold uppercase tracking-[.16em] text-[#e1d5ff]">Nearest store</p><p className="truncate text-sm font-extrabold">{loading?"Finding your nearest mart…":store?.store_name??"Local marts near you"}</p><p className="truncate text-[10px] text-[#e4dafa]">{store?[store.area,store.city].filter(Boolean).join(", ")||"Your neighbourhood":"Set your delivery location to find nearby marts"}</p></div></div>
    <div className="shrink-0 text-right"><p className="inline-flex items-center gap-1.5 text-xs font-black text-[#d9ff8e]"><Clock3 className="h-3.5 w-3.5"/>{store?.average_delivery_minutes!=null?store.average_delivery_minutes+" min away":"ETA updating"}</p><p className="mt-1 text-[9px] text-[#e1d5ff]">{store?.distance_km!=null?Number(store.distance_km).toFixed(1)+" km":store?.can_order?"Nearby":"Live distance"}</p></div>
  </section>;
}
