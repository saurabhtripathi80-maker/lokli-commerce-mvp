import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { MapPin, ChevronDown, Plus, Navigation, LocateFixed } from "lucide-react";
import { toast } from "sonner";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type SavedAddress = {
  id: string;
  label: string;
  recipient_name: string;
  address_line1: string;
  locality: string;
  city: string;
  state: string;
  postal_code: string;
  is_default: boolean;
};

export type CustomerDeliveryLocationValue = {
  locality: string;
  city: string;
  postalCode: string;
  latitude?: number | null;
  longitude?: number | null;
};

type Props = {
  onLocationChange: (value: CustomerDeliveryLocationValue | null) => void;
};

export function CustomerDeliveryLocation({ onLocationChange }: Props) {
  const { user } = useOptionalSupabaseAuth();
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [locationBusy, setLocationBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadAddresses() {
      if (!user) {
        setAddresses([]);
        setSelectedId("");
        onLocationChange(null);
        return;
      }
      setLoading(true);
      setLoadError("");
      const { data, error } = await getSupabaseClient()
        .from("customer_addresses")
        .select("id,label,recipient_name,address_line1,locality,city,state,postal_code,is_default")
        .eq("user_id", user.id)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: false });
      if (!active) return;
      if (error) {
        setLoadError("Saved delivery location could not be loaded.");
        setAddresses([]);
        onLocationChange(null);
      } else {
        const next = (data ?? []) as SavedAddress[];
        setAddresses(next);
        const preferred = next.find(address => address.is_default) ?? next[0];
        setSelectedId(preferred?.id ?? "");
        onLocationChange(preferred ? {
          locality: preferred.locality,
          city: preferred.city,
          postalCode: preferred.postal_code,
        } : null);
      }
      setLoading(false);
    }
    void loadAddresses();
    return () => { active = false; };
  }, [user, onLocationChange]);

  const selected = useMemo(() => addresses.find(address => address.id === selectedId) ?? null, [addresses, selectedId]);

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error("This browser does not support current location.");
      return;
    }
    setLocationBusy(true);
    navigator.geolocation.getCurrentPosition(
      position => {
        onLocationChange({
          locality: selected?.locality ?? "",
          city: selected?.city ?? "",
          postalCode: selected?.postal_code ?? "",
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setLocationBusy(false);
        toast.success("Nearby mart search updated using your current location.");
      },
      error => {
        setLocationBusy(false);
        toast.error(error.code === error.PERMISSION_DENIED
          ? "Location permission was not allowed. You can still browse by saved area."
          : "Current location could not be detected. Please try again.");
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  };

  const changeAddress = (id: string) => {
    const address = addresses.find(item => item.id === id);
    if (!address) return;
    setSelectedId(id);
    onLocationChange({
      locality: address.locality,
      city: address.city,
      postalCode: address.postal_code,
    });
    toast.success("Delivery location updated for this visit.");
  };

  return (
    <section aria-label="Delivery location" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/70 bg-white/90 px-4 py-3 shadow-[0_8px_28px_rgba(27,42,72,.06)] backdrop-blur sm:mb-5 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#eef4ff] text-[#6253c1]"><MapPin className="h-5 w-5" /></span>
        <div className="min-w-0">
          <p className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#8a95aa]">Delivering to</p>
          {loading ? <p className="mt-0.5 text-xs font-semibold text-[#68758e]">Loading saved addresses…</p> :
            selected ? <div className="mt-0.5 flex min-w-0 items-center gap-2">
              <label htmlFor="lokli-customer-delivery-address" className="sr-only">Choose delivery address</label>
              <select id="lokli-customer-delivery-address" value={selectedId} onChange={event => changeAddress(event.target.value)} className="max-w-[min(68vw,420px)] truncate bg-transparent text-sm font-extrabold text-[#202c46] outline-none">
                {addresses.map(address => <option key={address.id} value={address.id}>{address.label} · {address.locality}, {address.city} {address.postal_code}</option>)}
              </select>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#7b86a0]" />
            </div> :
            <p className="mt-0.5 text-xs font-semibold text-[#68758e]">{user ? "Add an address to find relevant local marts" : "Sign in to use your saved delivery address"}</p>}
          {selected ? <p className="mt-0.5 truncate text-[10px] text-[#8994a9]">{selected.address_line1} · {selected.state}</p> : null}
          {loadError ? <p role="alert" className="mt-1 text-[10px] text-[#a34d45]">{loadError}</p> : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <button type="button" onClick={useCurrentLocation} disabled={locationBusy} className="inline-flex items-center gap-1.5 rounded-full border border-[#d9e4f5] bg-[#eef4ff] px-3.5 py-2 text-[10px] font-extrabold text-[#465b91] disabled:opacity-50">
          <LocateFixed className="h-3 w-3" /> {locationBusy ? "Locating…" : "Shop near me"}
        </button>
        <Link href={user ? "/customer/settings" : "/auth"} className="inline-flex items-center gap-1.5 rounded-full border border-[#e1e6ef] bg-[#f8f9fc] px-3.5 py-2 text-[10px] font-extrabold text-[#4f5e7b] transition hover:border-[#bcb4ea] hover:bg-[#f3f0ff] hover:text-[#6253c1]">
          {addresses.length ? <Navigation className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
          {addresses.length ? "Manage" : user ? "Add address" : "Sign in"}
        </Link>
      </div>
    </section>
  );
}
