import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

export function DeliveryPartnerLocationPublisher({ orderId, status, assigneeUserId }: {
  orderId: string;
  status: string;
  assigneeUserId: string | null;
}) {
  const { user } = useSupabaseAuth();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user || user.id !== assigneeUserId || status !== "out_for_delivery") {
      setMessage("");
      setError("");
      return;
    }
    if (!navigator.geolocation) {
      setError("This device does not support location sharing.");
      return;
    }

    let active = true;
    let lastSentAt = 0;
    setMessage("Waiting for location permission…");
    setError("");

    const watchId = navigator.geolocation.watchPosition(async position => {
      if (!active) return;
      const now = Date.now();
      if (now - lastSentAt < 15000) return;
      lastSentAt = now;
      try {
        const { error: rpcError } = await getSupabaseClient().rpc("update_lokli_delivery_location", {
          p_store_order_id: orderId,
          p_latitude: position.coords.latitude,
          p_longitude: position.coords.longitude,
          p_accuracy_m: Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : null,
        });
        if (rpcError) throw rpcError;
        if (active) setMessage("Live location is being shared for this delivery.");
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Location could not be shared.");
      }
    }, cause => {
      if (!active) return;
      setError(cause.code === cause.PERMISSION_DENIED
        ? "Location permission is off. Allow location access to share delivery tracking."
        : "Unable to read this device's location. Check GPS and try again.");
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });

    return () => {
      active = false;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [orderId, status, assigneeUserId, user]);

  if (!user || user.id !== assigneeUserId || status !== "out_for_delivery") return null;
  return <div className="mt-4 rounded-xl border border-[#cbdcc8] bg-[#eff6ec] p-3">
    <p className="flex items-center gap-2 text-xs font-semibold text-[#315e45]"><MapPin className="h-4 w-4" />Delivery location sharing</p>
    <p role={error ? "alert" : "status"} className="mt-1 text-[11px] text-[#55705b]">{error || message || "Waiting for GPS…"}</p>
    <p className="mt-1 text-[10px] text-[#718176]">Location is shared only for this assigned order while this page remains open.</p>
  </div>;
}
