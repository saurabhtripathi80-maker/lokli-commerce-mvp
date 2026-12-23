import { useCallback, useEffect, useState } from "react";
import { MapPin, Navigation, RefreshCw, Truck } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

type TrackingSnapshot = {
  order_status: string;
  delivery_partner_name: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy_m: number | null;
  recorded_at: string | null;
  store_latitude: number | null;
  store_longitude: number | null;
  destination: Record<string, string> | null;
};

const addressText = (address: Record<string, string> | null) => address
  ? [address.address_line1, address.address_line2, address.landmark, address.locality, address.city, address.state, address.postal_code]
      .filter(Boolean).join(", ")
  : "";

export function CustomerDeliveryTrackingMap({ orderId }: { orderId: string }) {
  const [tracking, setTracking] = useState<TrackingSnapshot | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setRefreshing(true);
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("get_lokli_customer_delivery_tracking", {
        p_store_order_id: orderId,
      });
      if (rpcError) throw rpcError;
      setTracking((data ?? null) as TrackingSnapshot | null);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Delivery tracking could not be loaded.");
    } finally {
      setRefreshing(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { void load(true); }, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const destination = addressText(tracking?.destination ?? null);
  const hasPartnerLocation = Number.isFinite(Number(tracking?.latitude)) && tracking?.latitude !== null
    && Number.isFinite(Number(tracking?.longitude)) && tracking?.longitude !== null;
  const hasStoreLocation = Number.isFinite(Number(tracking?.store_latitude)) && tracking?.store_latitude !== null
    && Number.isFinite(Number(tracking?.store_longitude)) && tracking?.store_longitude !== null;
  const mapQuery = hasPartnerLocation
    ? `${tracking!.latitude},${tracking!.longitude}`
    : hasStoreLocation
      ? `${tracking!.store_latitude},${tracking!.store_longitude}`
      : destination;
  const mapUrl = mapQuery ? `https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed` : "";
  const routeOrigin = hasPartnerLocation
    ? `${tracking!.latitude},${tracking!.longitude}`
    : hasStoreLocation
      ? `${tracking!.store_latitude},${tracking!.store_longitude}`
      : "";
  const directionsUrl = destination
    ? `https://www.google.com/maps/dir/?api=1&${routeOrigin ? `origin=${encodeURIComponent(routeOrigin)}&` : ""}destination=${encodeURIComponent(destination)}&travelmode=driving`
    : "";

  return <section className="mt-4 overflow-hidden rounded-xl border border-[#cbdcc8] bg-white">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e7ece4] p-3">
      <div><p className="flex items-center gap-2 text-sm font-semibold"><Truck className="h-4 w-4 text-[#315e45]" />Delivery tracking map</p>
        <p className="mt-1 text-[11px] text-[#718176]">{tracking?.delivery_partner_name ? `Assigned partner: ${tracking.delivery_partner_name}` : "Delivery partner assignment details will appear here."}</p>
      </div>
      <button type="button" onClick={() => void load()} disabled={refreshing} className="inline-flex items-center gap-1 rounded-full border border-[#dbe0d7] px-3 py-2 text-[10px] font-semibold disabled:opacity-50"><RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />Refresh</button>
    </div>
    {error ? <p role="alert" className="m-3 rounded-lg bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p> : null}
    {mapUrl ? <iframe title="Delivery tracking map" src={mapUrl} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-64 w-full border-0" /> : <div className="grid h-48 place-items-center bg-[#f5f7f2] p-5 text-center"><MapPin className="h-7 w-7 text-[#718176]" /><p className="mt-2 text-xs text-[#68736a]">A map will appear when a delivery address or store location is available.</p></div>}
    <div className="space-y-2 p-3">
      {hasPartnerLocation ? <p className="flex items-center gap-2 text-xs font-semibold text-[#315e45]"><span className="h-2 w-2 rounded-full bg-[#2f9b58]" />Partner's latest GPS location is available.</p>
        : <p className="text-xs text-[#8b652b]">Live partner location will appear when the assigned delivery partner opens the order and allows GPS access.</p>}
      {tracking?.recorded_at ? <p className="text-[10px] text-[#8792a8]">Last location update: {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(tracking.recorded_at))}{tracking.accuracy_m ? ` · GPS accuracy ±${Math.round(tracking.accuracy_m)} m` : ""}</p> : null}
      {destination ? <p className="text-[11px] text-[#68736a]"><strong>Delivery address:</strong> {destination}</p> : null}
      {directionsUrl ? <a href={directionsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-[#315e45] underline underline-offset-2"><Navigation className="h-3.5 w-3.5" />Open directions</a> : null}
    </div>
  </section>;
}
