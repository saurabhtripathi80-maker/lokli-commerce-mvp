import { useCallback, useEffect, useState } from "react";
import { MapPin, RefreshCw, Store, Truck } from "lucide-react";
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

  // This is a schematic locator, not a geographically accurate street map.
  // When both GPS points exist, place their markers relative to one another.
  const mapPoints = [
    ...(hasStoreLocation ? [{ lat: Number(tracking!.store_latitude), lon: Number(tracking!.store_longitude) }] : []),
    ...(hasPartnerLocation ? [{ lat: Number(tracking!.latitude), lon: Number(tracking!.longitude) }] : []),
  ];
  const minLon = Math.min(...mapPoints.map(point => point.lon));
  const maxLon = Math.max(...mapPoints.map(point => point.lon));
  const minLat = Math.min(...mapPoints.map(point => point.lat));
  const maxLat = Math.max(...mapPoints.map(point => point.lat));
  const markerPosition = (lat: number, lon: number) => ({
    left: `${maxLon === minLon ? 50 : 18 + ((lon - minLon) / (maxLon - minLon)) * 64}%`,
    top: `${maxLat === minLat ? 50 : 20 + ((maxLat - lat) / (maxLat - minLat)) * 60}%`,
  });
  const storePosition = hasStoreLocation
    ? markerPosition(Number(tracking!.store_latitude), Number(tracking!.store_longitude))
    : undefined;
  const partnerPosition = hasPartnerLocation
    ? markerPosition(Number(tracking!.latitude), Number(tracking!.longitude))
    : undefined;

  return <section className="mt-4 overflow-hidden rounded-xl border border-[#cbdcc8] bg-white">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e7ece4] p-3">
      <div>
        <p className="flex items-center gap-2 text-sm font-semibold"><Truck className="h-4 w-4 text-[#315e45]" />Live delivery location</p>
        <p className="mt-1 text-[11px] text-[#718176]">{tracking?.delivery_partner_name ? `Assigned partner: ${tracking.delivery_partner_name}` : "Waiting for delivery partner assignment."}</p>
      </div>
      <button type="button" onClick={() => void load()} disabled={refreshing} className="inline-flex items-center gap-1 rounded-full border border-[#dbe0d7] px-3 py-2 text-[10px] font-semibold disabled:opacity-50"><RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />Refresh</button>
    </div>
    {error ? <p role="alert" className="m-3 rounded-lg bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p> : null}

    <div className="relative h-64 overflow-hidden bg-[#edf1e7]" role="img" aria-label={hasPartnerLocation ? "Schematic map showing the delivery partner's latest location" : "Schematic delivery map awaiting live location"}>
      <svg aria-hidden="true" viewBox="0 0 720 320" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        <rect width="720" height="320" fill="#edf1e7" />
        <path d="M-30 58 L750 58 M-30 145 L750 145 M-30 245 L750 245 M100 -20 L100 350 M270 -20 L270 350 M455 -20 L455 350 M625 -20 L625 350" stroke="#d7dfcf" strokeWidth="25" fill="none" />
        <path d="M-30 58 L750 58 M-30 145 L750 145 M-30 245 L750 245 M100 -20 L100 350 M270 -20 L270 350 M455 -20 L455 350 M625 -20 L625 350" stroke="#fbfcf8" strokeWidth="17" fill="none" />
        <path d="M-20 195 L175 195 L230 145 L390 145 L445 90 L740 90 M180 -10 L180 110 L270 145 L270 330 M520 -10 L520 115 L455 175 L455 330" stroke="#c8d5bd" strokeWidth="3" strokeDasharray="7 8" fill="none" />
        <g fill="#dce8d4"><rect x="25" y="82" width="48" height="35" rx="7"/><rect x="125" y="265" width="85" height="30" rx="7"/><rect x="315" y="18" width="88" height="28" rx="7"/><rect x="490" y="190" width="100" height="38" rx="7"/><rect x="650" y="112" width="48" height="25" rx="7"/></g>
        <g fill="#e3e9db"><rect x="305" y="185" width="82" height="38" rx="7"/><rect x="35" y="260" width="55" height="28" rx="7"/><rect x="560" y="20" width="72" height="35" rx="7"/></g>
      </svg>

      {hasStoreLocation ? <div style={storePosition} className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1">
        <span className="grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-white text-[#58744e] shadow-md"><Store className="h-4 w-4" /></span>
        <span className="rounded-md bg-white/95 px-2 py-1 text-[10px] font-semibold text-[#53634e] shadow-sm">Store</span>
      </div> : null}

      {hasPartnerLocation ? <div style={partnerPosition} className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1">
        <span className="relative grid h-11 w-11 place-items-center rounded-full border-[3px] border-white bg-[#2f8152] text-white shadow-lg">
          <span className="absolute inset-0 animate-ping rounded-full bg-[#2f8152]/25" />
          <MapPin className="relative h-5 w-5" />
        </span>
        <span className="rounded-md bg-white px-2 py-1 text-[10px] font-semibold text-[#315e45] shadow-sm">Delivery partner</span>
      </div> : <div className="absolute inset-0 grid place-items-center">
        <div className="rounded-xl border border-white/80 bg-white/90 px-4 py-3 text-center shadow-sm">
          <MapPin className="mx-auto h-6 w-6 text-[#718176]" />
          <p className="mt-1 text-xs font-semibold text-[#52634f]">Waiting for live location</p>
          <p className="mt-1 text-[10px] text-[#718176]">The map updates when the assigned partner shares GPS.</p>
        </div>
      </div>}
      <span className="absolute bottom-2 right-2 rounded bg-white/90 px-2 py-1 text-[9px] text-[#718176]">Simple map view · navigation integration later</span>
    </div>

    <div className="space-y-2 p-3">
      {hasPartnerLocation
        ? <p className="flex items-center gap-2 text-xs font-semibold text-[#315e45]"><span className="h-2 w-2 rounded-full bg-[#2f9b58]" />Partner's latest GPS location received.</p>
        : <p className="text-xs text-[#8b652b]">Live partner location will appear when the assigned delivery partner opens the order and allows GPS access.</p>}
      {hasPartnerLocation ? <p className="text-[10px] text-[#68736a]">GPS: {Number(tracking!.latitude).toFixed(5)}, {Number(tracking!.longitude).toFixed(5)}</p> : null}
      {tracking?.recorded_at ? <p className="text-[10px] text-[#8792a8]">Last location update: {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(tracking.recorded_at))}{tracking.accuracy_m ? ` · GPS accuracy ±${Math.round(tracking.accuracy_m)} m` : ""}</p> : null}
      {destination ? <p className="text-[11px] text-[#68736a]"><strong>Delivery address:</strong> {destination}</p> : null}
    </div>
  </section>;
}
