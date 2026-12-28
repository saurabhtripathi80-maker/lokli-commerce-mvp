import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { ArrowLeft, MapPin, ShoppingBag, ShieldCheck, Truck, Minus, Plus, Trash2 } from "lucide-react";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type Address = {
  id: string; label: string; recipient_name: string; phone: string;
  address_line1: string; address_line2: string | null; landmark: string | null;
  locality: string; city: string; state: string; postal_code: string;
  delivery_instructions: string | null; is_default: boolean;
};
type CouponPreview = { coupon_id: string; campaign_id: string | null; code: string; title: string; subtotal_paise: number; discount_paise: number; payable_paise: number };
type NearbyStore = { store_id: string; distance_km: number | null; average_delivery_minutes: number | null; can_order: boolean };
type StoreCartSummary = { storeId: string; storeName: string; subtotal: number; distanceKm: number | null; baseDeliveryFee: number | null; extraStoreFee: number; deliveryFee: number | null; total: number | null };
type CartLine = {
  id: string; quantity: number; store_id: string;
  store_product_offers: {
    selling_price_paise: number;
    stores: { name: string };
    product_skus: {
      sku_code: string; pack_size_label: string | null; quantity_unit: string; mrp_paise: number | null;
      products: { title: string; brand_name: string | null };
    };
  };
};
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
const deliveryFeeForDistance = (distanceKm: number | null | undefined) => distanceKm == null || !Number.isFinite(Number(distanceKm)) || Number(distanceKm) < 0 || Number(distanceKm) > 5 ? null : Number(distanceKm) <= 2 ? 2000 : 3500;
const compareText = (value: string | null | undefined) => (value ?? "").trim().toLocaleLowerCase("en-IN").replace(/\s+/g, " ");
const newRequestId = () => globalThis.crypto?.randomUUID?.() ?? "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, character => { const random = Math.floor(Math.random() * 16); return (character === "x" ? random : (random & 0x3) | 0x8).toString(16); });

export default function CustomerCheckout() {
  const { user, loading: authLoading, configured } = useSupabaseAuth();
  const [location, navigate] = useLocation();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [nearbyStores, setNearbyStores] = useState<NearbyStore[]>([]);
  const [singleStoreSaving, setSingleStoreSaving] = useState<number | null>(null);
  const [selectedAddress, setSelectedAddress] = useState("");
  const [note, setNote] = useState("");
  const [couponCode, setCouponCode] = useState(() => { try { return sessionStorage.getItem("lokli.customer.coupon") ?? ""; } catch { return ""; } });
  const [couponPreview, setCouponPreview] = useState<CouponPreview | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [campaignAttributionId, setCampaignAttributionId] = useState<string | null>(() => { try { return sessionStorage.getItem("lokli.campaign.attribution"); } catch { return null; } });
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressSaving, setAddressSaving] = useState(false);
  const [newAddress, setNewAddress] = useState({ label: "Home", recipient_name: "", phone: "", address_line1: "", address_line2: "", landmark: "", locality: "", city: "Gorakhpur", state: "Uttar Pradesh", postal_code: "", delivery_instructions: "" });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutStarted, setCheckoutStarted] = useState(() => location === "/customer/checkout");
  const [updatingLine, setUpdatingLine] = useState<string | null>(null);
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const loadSequence = useRef(0);
  const loadedUserId = useRef<string | null>(null);
  const prefilledCouponApplied = useRef(false);
  const [requestId, setRequestId] = useState(() => {
    try { return sessionStorage.getItem("lokli.checkout.request") || newRequestId(); }
    catch { return newRequestId(); }
  });

  const load = useCallback(async (showSpinner = true) => {
    const sequence = ++loadSequence.current;
    if (!user) {
      loadedUserId.current = null;
      setAddresses([]); setLines([]); setSelectedAddress("");
      setLoading(false); setError("");
      return;
    }
    if (loadedUserId.current !== user.id) {
      loadedUserId.current = user.id;
      setAddresses([]); setLines([]); setSelectedAddress("");
    }
    if (showSpinner) setLoading(true);
    setError("");
    try {
    const supabase = getSupabaseClient();
    const [addressResult, cartResult] = await Promise.all([
      supabase.from("customer_addresses")
        .select("id,label,recipient_name,phone,address_line1,address_line2,landmark,locality,city,state,postal_code,delivery_instructions,is_default")
        .eq("user_id", user.id).order("is_default", { ascending: false }).order("created_at", { ascending: false }),
      supabase.rpc("get_lokli_customer_cart_v1"),
    ]);
    if (sequence !== loadSequence.current) return;
    if (addressResult.error) { setError(addressResult.error.message); return; }
    if (cartResult.error) { setError(cartResult.error.message); return; }
    const savedAddresses = (addressResult.data ?? []) as Address[];
    setAddresses(savedAddresses);
    setSelectedAddress(current => current && savedAddresses.some(item => item.id === current)
      ? current : (savedAddresses.find(item => item.is_default)?.id ?? savedAddresses[0]?.id ?? ""));
    const cartLines = (cartResult.data ?? []) as Array<{
      line_id: string; quantity: number; store_id: string; store_name: string;
      selling_price_paise: number; sku_code: string; pack_size_label: string | null;
      quantity_unit: string; mrp_paise: number | null; product_title: string; brand_name: string | null;
    }>;
    setLines(cartLines.map(line => ({
      id: line.line_id,
      quantity: Number(line.quantity),
      store_id: line.store_id,
      store_product_offers: {
        selling_price_paise: Number(line.selling_price_paise),
        stores: { name: line.store_name },
        product_skus: {
          sku_code: line.sku_code,
          pack_size_label: line.pack_size_label,
          quantity_unit: line.quantity_unit,
          mrp_paise: line.mrp_paise == null ? null : Number(line.mrp_paise),
          products: { title: line.product_title, brand_name: line.brand_name },
        },
      },
    })));
    } catch (loadError) {
      if (sequence === loadSequence.current) setError(loadError instanceof Error ? loadError.message : "Checkout details could not be loaded. Please try again.");
    } finally {
      if (showSpinner && sequence === loadSequence.current) setLoading(false);
    }
  }, [user]);

  useEffect(() => { setCheckoutStarted(location === "/customer/checkout"); }, [location]);

  useEffect(() => { void load(); }, [load]);

  const subtotal = useMemo(() => lines.reduce((sum, line) =>
    sum + Math.round(Number(line.store_product_offers.selling_price_paise) * Number(line.quantity)), 0), [lines]);
  const storeCount = useMemo(() => new Set(lines.map(line => line.store_id)).size, [lines]);
  const storeSummaries = useMemo<StoreCartSummary[]>(() => {
    const distanceByStore = new Map(nearbyStores.map(store => [store.store_id, store.distance_km]));
    const grouped = new Map<string, { storeName: string; subtotal: number }>();
    for (const line of lines) {
      const current = grouped.get(line.store_id) ?? { storeName: line.store_product_offers.stores.name, subtotal: 0 };
      current.subtotal += Math.round(Number(line.store_product_offers.selling_price_paise) * Number(line.quantity));
      grouped.set(line.store_id, current);
    }
    return Array.from(grouped.entries()).map(([storeId, group], index) => {
      const distanceKm = distanceByStore.get(storeId) ?? null;
      const baseDeliveryFee = deliveryFeeForDistance(distanceKm);
      const extraStoreFee = index > 0 ? 1500 : 0;
      const deliveryFee = baseDeliveryFee == null ? null : baseDeliveryFee + extraStoreFee;
      return { storeId, storeName: group.storeName, subtotal: group.subtotal, distanceKm, baseDeliveryFee, extraStoreFee, deliveryFee, total: deliveryFee == null ? null : group.subtotal + deliveryFee };
    });
  }, [lines, nearbyStores]);
  const estimatedDeliveryTotal = useMemo(() => storeSummaries.every(store => store.deliveryFee != null)
    ? storeSummaries.reduce((sum, store) => sum + (store.deliveryFee ?? 0), 0) : null, [storeSummaries]);
  const estimatedGrandTotal = estimatedDeliveryTotal == null ? null : subtotal + estimatedDeliveryTotal;

  useEffect(() => {
    let active = true;
    const address = addresses.find(item => item.id === selectedAddress) ?? addresses.find(item => item.is_default) ?? addresses[0];
    if (!address) { setNearbyStores([]); return () => { active = false; }; }
    void getSupabaseClient().rpc("get_lokli_customer_nearby_retailers_v1", {
      p_customer_latitude: null,
      p_customer_longitude: null,
      p_locality: address.locality,
      p_city: address.city,
      p_postal_code: address.postal_code,
    }).then(({ data, error: nearbyError }) => {
      if (!active) return;
      setNearbyStores(nearbyError ? [] : (data ?? []) as NearbyStore[]);
    }, () => { if (active) setNearbyStores([]); });
    return () => { active = false; };
  }, [addresses, selectedAddress]);

  useEffect(() => {
    let active = true;
    if (lines.length < 2 || storeCount < 2 || !storeSummaries.length || storeSummaries.some(store => store.deliveryFee == null)) {
      setSingleStoreSaving(null);
      return () => { active = false; };
    }
    const compareSingleStore = async () => {
      try {
        const db = getSupabaseClient();
        const matches = await Promise.all(lines.map(async line => {
          const sku = line.store_product_offers.product_skus;
          const product = sku.products;
          const term = [product.brand_name, product.title, sku.pack_size_label].filter(Boolean).join(" ");
          const { data, error: searchError } = await db.rpc("search_lokli_customer_marketplace_v1", { p_query: term });
          if (searchError) throw searchError;
          return (data ?? []).filter((item: any) => item.result_type === "product" && item.can_order === true
            && compareText(item.title) === compareText(product.title)
            && compareText(item.brand) === compareText(product.brand_name)
            && compareText(item.pack_size) === compareText(sku.pack_size_label));
        }));
        if (!active || matches.some(items => items.length === 0)) { if (active) setSingleStoreSaving(null); return; }
        const commonStoreIds = matches[0].map((item: any) => item.store_id)
          .filter((storeId: string) => matches.every(items => items.some((item: any) => item.store_id === storeId)));
        const distanceByStore = new Map(nearbyStores.map(store => [store.store_id, store.distance_km]));
        const alternatives = commonStoreIds.map((storeId: string) => {
          const itemTotal = matches.reduce((sum, items, index) => {
            const match = items.find((item: any) => item.store_id === storeId);
            return sum + Math.round(Number(match.selling_price_paise) * Number(lines[index].quantity));
          }, 0);
          const fee = deliveryFeeForDistance(distanceByStore.get(storeId));
          return fee == null ? null : itemTotal + fee;
        }).filter((value: number | null): value is number => value != null);
        const bestAlternative = alternatives.length ? Math.min(...alternatives) : null;
        const currentTotal = estimatedGrandTotal;
        setSingleStoreSaving(bestAlternative != null && currentTotal != null && bestAlternative < currentTotal ? currentTotal - bestAlternative : null);
      } catch {
        if (active) setSingleStoreSaving(null);
      }
    };
    void compareSingleStore();
    return () => { active = false; };
  }, [lines, nearbyStores, storeCount, storeSummaries, estimatedGrandTotal]);

  const updateCartLine = async (lineId: string, quantity: number) => {
    if (updatingLine) return;
    setUpdatingLine(lineId); setError("");
    try {
      const { error: updateError } = await getSupabaseClient().rpc("update_lokli_cart_item", {
        p_cart_item_id: lineId, p_quantity: quantity,
      });
      if (updateError) throw updateError;
      window.dispatchEvent(new Event("lokli:cart-updated"));
      setQuantityDrafts(current => { const next = { ...current }; delete next[lineId]; return next; });
      setCouponPreview(null);
      if (quantity === 0 && lines.length === 1) {
        setCheckoutStarted(false);
        setCouponCode("");
        navigate("/customer/cart");
      }
      await load(false);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Your cart could not be updated. Please try again.");
    } finally {
      setUpdatingLine(null);
    }
  };

  const saveAddress = async () => {
    if (!user || addressSaving) return;
    if (!newAddress.recipient_name.trim() || !/^[6-9]\d{9}$/.test(newAddress.phone.trim()) || !newAddress.address_line1.trim() || !newAddress.locality.trim() || !newAddress.city.trim() || !newAddress.state.trim() || !/^\d{6}$/.test(newAddress.postal_code.trim())) {
      setError("Please enter recipient name, valid 10-digit Indian mobile, full address and 6-digit PIN code."); return;
    }
    setAddressSaving(true); setError("");
    try {
      const { data, error: saveError } = await getSupabaseClient().from("customer_addresses").insert({ user_id: user.id, ...newAddress, label: newAddress.label.trim() || "Home", address_line2: newAddress.address_line2.trim() || null, landmark: newAddress.landmark.trim() || null, delivery_instructions: newAddress.delivery_instructions.trim() || null, is_default: addresses.length === 0 }).select("id,label,recipient_name,phone,address_line1,address_line2,landmark,locality,city,state,postal_code,delivery_instructions,is_default").single();
      if (saveError) throw saveError;
      if (data) { setAddresses(current => [...current, data as Address]); setSelectedAddress(data.id); setCouponPreview(null); setCouponCode(""); setShowAddressForm(false); setNewAddress({ label: "Home", recipient_name: "", phone: "", address_line1: "", address_line2: "", landmark: "", locality: "", city: "Gorakhpur", state: "Uttar Pradesh", postal_code: "", delivery_instructions: "" }); }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Delivery address could not be saved. Please try again.");
    } finally {
      setAddressSaving(false);
    }
  };

  const applyCoupon = async () => {
    if (!couponCode.trim() || couponBusy) return;
    if (!selectedAddress) { setError("Select a delivery address before applying a coupon."); return; }
    setCouponBusy(true); setError("");
    try {
      const { data, error: couponError } = await getSupabaseClient().rpc("preview_lokli_platform_coupon", { p_code: couponCode.trim(), p_address_id: selectedAddress });
      if (couponError) throw couponError;
      setCouponPreview(data as CouponPreview);
      setCouponCode((data as CouponPreview).code);
    } catch (couponError) {
      setCouponPreview(null);
      setError(couponError instanceof Error ? couponError.message : "Coupon could not be applied.");
    } finally { setCouponBusy(false); }
  };

  useEffect(() => {
    if (!checkoutStarted || !selectedAddress || !couponCode.trim() || prefilledCouponApplied.current || couponPreview || couponBusy) return;
    let cameFromOffers = false;
    try {
      cameFromOffers = sessionStorage.getItem("lokli.customer.coupon") === couponCode;
      if (cameFromOffers) sessionStorage.removeItem("lokli.customer.coupon");
    } catch { /* session storage is optional */ }
    if (!cameFromOffers) return;
    prefilledCouponApplied.current = true;
    void applyCoupon();
  }, [checkoutStarted, selectedAddress, couponCode, couponPreview, couponBusy]);

  const placeOrder = async () => {
    if (!user || !selectedAddress || !lines.length || submitting) return;
    setSubmitting(true); setError("");
    try {
      try { sessionStorage.setItem("lokli.checkout.request", requestId); } catch { /* session storage is optional */ }
      const { data: checkoutData, error: rpcError } = await getSupabaseClient().rpc("place_lokli_checkout_with_coupon", {
        p_address_id: selectedAddress,
        p_customer_note: note.trim() || null,
        p_payment_method: "cod",
        p_request_id: requestId,
        p_coupon_code: couponPreview?.code ?? null,
        p_campaign_id: couponPreview?.campaign_id ?? campaignAttributionId,
      });
      if (rpcError) throw rpcError;
      const confirmedCheckout = checkoutData as { checkout_group_id?: string; store_order_count?: number; store_orders?: unknown[] } | null;
      const confirmedOrderCount = Number(confirmedCheckout?.store_order_count ?? confirmedCheckout?.store_orders?.length ?? 0);
      if (!confirmedCheckout?.checkout_group_id || confirmedOrderCount < 1) {
        throw new Error("Checkout did not return a confirmed order. Refresh your cart and try again.");
      }
      try { sessionStorage.removeItem("lokli.checkout.request"); sessionStorage.removeItem("lokli.campaign.attribution"); } catch { /* optional */ }
      setCampaignAttributionId(null);
      setRequestId(newRequestId());
      navigate("/customer/orders");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order could not be placed. Please retry.");
    } finally { setSubmitting(false); }
  };

  if (authLoading || loading) return <main className="mx-auto max-w-3xl p-6 text-sm text-[#637067]">Loading secure checkout…</main>;
  if (!configured || !user) return <main className="mx-auto max-w-3xl p-6"><Link href="/auth" className="text-sm font-semibold text-[#8b3cbd]">Sign in to continue checkout</Link></main>;

  return <div className="min-h-screen bg-[#fff8fc] text-[#32203f]"><PlatformTopbar role="customer" />
    <header className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-5">
      <Link href="/customer" className="rounded-full border border-[#eadcf1] bg-white p-2 shadow-sm"><ArrowLeft className="h-4 w-4" /></Link>
      <div><p className="text-[10px] uppercase tracking-[.15em] text-[#8792a8]">{checkoutStarted ? "Lokli checkout" : "Your shopping cart"}</p><h1 className="text-xl font-semibold">{checkoutStarted ? "Review your order" : "Your cart"}</h1></div>
    </header>
    <main className="mx-auto grid max-w-3xl gap-4 px-4 pb-12">
      {error ? <div role="alert" className="rounded-xl border border-[#e8c7b8] bg-[#fff2eb] p-3 text-sm text-[#934b35]">{error}</div> : null}
      <section className="rounded-2xl border border-[#f0e2f2] bg-white p-4 shadow-[0_8px_26px_rgba(75,35,94,.045)]">
        <h2 className="flex items-center gap-2 font-semibold"><ShoppingBag className="h-4 w-4" /> Items from your local marts</h2>
        {!lines.length ? <div className="mt-3 rounded-xl bg-[#fff6fb] p-4"><p className="text-sm text-[#68758e]">Your live Lokli cart is empty. Demo catalogue items are not treated as live orders.</p><p className="mt-1 text-xs text-[#8792a8]">To test a real order, browse a published, in-stock product from a live local mart and tap Add to cart.</p><Link href="/customer#shop-local" className="mt-3 inline-flex rounded-full bg-gradient-to-r from-[#6726ba] to-[#d34f9b] px-4 py-2.5 text-xs font-semibold text-white">Browse live mart products</Link></div> :
          <div className="mt-3 space-y-3">{lines.map(line => {
            const offer = line.store_product_offers; const sku = offer.product_skus; const product = sku.products;
            const amount = Math.round(Number(offer.selling_price_paise) * Number(line.quantity));
            const mrp = Number(sku.mrp_paise ?? offer.selling_price_paise);
            const savings = Math.max(0, Math.round((mrp - Number(offer.selling_price_paise)) * Number(line.quantity)));
            const draftQuantity = quantityDrafts[line.id] ?? String(line.quantity);
            // Cart quantity counts sellable SKU packs, not the grams/ml inside each pack.
            const quantityStep = 1;
            const decreaseQuantity = Math.max(0, Math.round((Number(line.quantity) - quantityStep) * 1000) / 1000);
            const increaseQuantity = Math.round((Number(line.quantity) + quantityStep) * 1000) / 1000;
            return <div key={line.id} className="flex items-center justify-between gap-3 border-b border-[#edf0e9] pb-3 text-sm">
              <div className="min-w-0 flex-1"><p className="font-semibold">{product.title}</p><p className="mt-0.5 text-xs text-[#8792a8]">{product.brand_name ? product.brand_name + " · " : ""}{offer.stores.name} · {sku.pack_size_label || sku.sku_code} · {sku.quantity_unit}</p>
                <p className="mt-1 text-[11px] text-[#68758e]">{money(Number(offer.selling_price_paise))} × {line.quantity}{mrp > Number(offer.selling_price_paise) ? <><span className="ml-2 text-[#9ba3b1] line-through">{money(mrp)}</span><span className="ml-2 font-semibold text-[#2f7043]">You save {money(savings)}</span></> : null}</p>
                <div className="mt-2 flex items-center gap-2">
                  <button type="button" aria-label="Decrease quantity" disabled={updatingLine === line.id} onClick={() => void updateCartLine(line.id, decreaseQuantity)} className="grid h-7 w-7 place-items-center rounded-lg border border-[#eadcf1] text-[#6e2eaa] disabled:opacity-40"><Minus className="h-3 w-3" /></button>
                  <input aria-label={product.title + " quantity"} type="number" min="0" max="9999" step="0.001" value={draftQuantity} disabled={updatingLine === line.id} onChange={event => setQuantityDrafts(current => ({ ...current, [line.id]: event.target.value }))} onBlur={() => { const next = Number(draftQuantity); if (Number.isFinite(next) && next >= 0 && next <= 9999 && Math.round(next * 1000) === next * 1000 && next !== Number(line.quantity)) void updateCartLine(line.id, next); else if (draftQuantity !== String(line.quantity)) setQuantityDrafts(current => { const copy = { ...current }; delete copy[line.id]; return copy; }); }} className="w-16 rounded-md border border-[#eadcf1] px-1.5 py-1 text-center text-xs" />
                  <button type="button" aria-label="Increase quantity" disabled={updatingLine === line.id} onClick={() => void updateCartLine(line.id, increaseQuantity)} className="grid h-7 w-7 place-items-center rounded-lg border border-[#eadcf1] text-[#6e2eaa] disabled:opacity-40"><Plus className="h-3 w-3" /></button>
                  <button type="button" aria-label="Remove item" disabled={updatingLine === line.id} onClick={() => void updateCartLine(line.id, 0)} className="ml-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#9b5142] disabled:opacity-40"><Trash2 className="h-3 w-3" /> Remove</button>
                </div>
              </div>
              <strong className="shrink-0">{money(amount)}</strong>
            </div>;
          })}</div>}
        {lines.length ? <div className="mt-3 flex justify-between text-sm"><span>Items subtotal · {lines.length} lines / {storeCount} marts</span><strong>{money(subtotal)}</strong></div> : null}
      </section>
      {lines.length ? <section aria-label="Store-wise cart totals" className="rounded-2xl border border-[#e7ddf4] bg-white p-4 shadow-[0_8px_26px_rgba(75,35,94,.045)]">
        <div className="flex items-center justify-between gap-2"><h2 className="font-extrabold text-[#34214b]">Dukaan ke hisaab se total</h2><span className="rounded-full bg-[#f0eaff] px-2.5 py-1 text-[9px] font-bold text-[#6332a9]">{storeCount} {storeCount === 1 ? "mart" : "marts"}</span></div>
        <div className="mt-3 space-y-3">{storeSummaries.map((store, index) => <div key={store.storeId} className="rounded-xl border border-[#eee7f5] bg-[#fdfbff] p-3">
          <div className="flex items-center justify-between gap-2"><strong className="text-sm text-[#34214b]">{store.storeName}</strong><span className="text-[10px] text-[#84778f]">{store.distanceKm == null ? "Distance unavailable" : store.distanceKm.toFixed(1) + " km"}</span></div>
          <div className="mt-2 flex justify-between text-xs"><span className="text-[#7b7186]">Store subtotal</span><strong>{money(store.subtotal)}</strong></div>
          <div className="mt-1 flex justify-between text-xs"><span className="text-[#7b7186]">Delivery {store.distanceKm == null ? "(distance needed)" : store.distanceKm <= 2 ? "(within 2 km)" : store.distanceKm <= 5 ? "(within 5 km)" : "(over 5 km)"}</span><strong>{store.baseDeliveryFee == null ? "Not available" : money(store.baseDeliveryFee)}</strong></div>
          {store.extraStoreFee > 0 ? <div className="mt-1 flex justify-between text-xs"><span className="text-[#7b7186]">Additional mart charge</span><strong>{money(store.extraStoreFee)}</strong></div> : null}
          <div className="mt-2 flex justify-between border-t border-[#eee7f5] pt-2 text-xs"><span className="font-bold text-[#51405f]">Store total</span><strong className="text-[#5420b5]">{store.total == null ? "Confirm delivery fee" : money(store.total)}</strong></div>
        </div>)}</div>
        {estimatedGrandTotal == null ? <p className="mt-3 rounded-lg bg-[#fff7e9] p-3 text-[10px] leading-4 text-[#946321]">Delivery estimate ke liye selected address aur 5 km tak ki verified distance chahiye. Final delivery fee mart confirm karega.</p> : <div className="mt-3 flex justify-between rounded-xl bg-[#f1edff] p-3 text-sm"><strong>Estimated cart total</strong><strong className="text-[#5420b5]">{money(estimatedGrandTotal)}</strong></div>}
        {singleStoreSaving != null && singleStoreSaving > 0 ? <p className="mt-3 rounded-xl border border-[#cfe8a8] bg-[#f3ffe4] p-3 text-xs font-extrabold text-[#456d1d]">Ek hi dukaan se lo, {money(singleStoreSaving)} bachao — same products aur pack size ek mart mein available hain.</p> : null}
        <p className="mt-2 text-[9px] leading-4 text-[#877b91]">Delivery rule: 2 km tak ₹20, 5 km tak ₹35; har additional mart par ₹15 extra. Distance ya rate unavailable hone par total ko estimate nahi kiya jayega. Checkout order amount server-side confirm hota hai.</p>
      </section> : null}
      {!checkoutStarted && lines.length ? <section className="rounded-2xl border border-[#d6e4d3] bg-gradient-to-br from-[#f3edff] to-[#fff0f6] p-4">
        <div className="flex items-center justify-between text-sm"><span>Cart subtotal</span><strong>{money(subtotal)}</strong></div>
        <p className="mt-1 text-xs text-[#77839a]">Quantities and item removals are saved to your live cart.</p>
        <button type="button" onClick={() => navigate("/customer/checkout")} className="mt-4 w-full rounded-xl bg-gradient-to-r from-[#6726ba] via-[#8d35bd] to-[#df4e91] px-5 py-3.5 text-sm font-extrabold text-white shadow-lg">Continue to checkout · {money(subtotal)}</button>
      </section> : null}
      {checkoutStarted ? <>
      <section className="rounded-2xl border border-[#f0e2f2] bg-white p-4 shadow-[0_8px_26px_rgba(75,35,94,.045)]">
        <div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4" /> Delivery address</h2><button type="button" onClick={() => navigate("/customer/cart")} className="text-xs font-semibold text-[#8b3cbd]">Back to cart</button></div>
        {!addresses.length ? <div className="mt-3 text-sm text-[#8792a8]">No saved delivery address. Add one below to continue.</div> :
          <div className="mt-3 grid gap-2">{addresses.map(address => <label key={address.id} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${selectedAddress === address.id ? "border-[#7fa384] bg-[#f1f7ee]" : "border-[#e5e9e1]"}`}>
            <input type="radio" name="delivery-address" checked={selectedAddress === address.id} onChange={() => { setSelectedAddress(address.id); setCouponPreview(null); }} />
            <span className="text-sm"><strong>{address.label} · {address.recipient_name}</strong><span className="mt-1 block text-xs text-[#8792a8]">{address.address_line1}{address.address_line2 ? ", " + address.address_line2 : ""}, {address.locality}, {address.city}, {address.state} – {address.postal_code}<br />{address.phone}</span></span>
          </label>)}</div>}
        <button type="button" onClick={() => setShowAddressForm(value => !value)} className="mt-3 rounded-lg border border-[#e5d5f0] px-3 py-2 text-xs font-semibold text-[#8b3cbd]">{showAddressForm ? "Close address form" : "+ Add delivery address"}</button>
        {showAddressForm ? <div className="mt-3 grid gap-2 sm:grid-cols-2">{(["label","recipient_name","phone","address_line1","address_line2","landmark","locality","city","state","postal_code","delivery_instructions"] as const).map(field => <input key={field} aria-label={field.replaceAll("_"," ")} value={newAddress[field]} onChange={event => setNewAddress(current => ({ ...current, [field]: event.target.value }))} placeholder={({label:"Label (Home/Work)",recipient_name:"Recipient name",phone:"10-digit mobile number",address_line1:"House / street / building",address_line2:"Area details (optional)",landmark:"Landmark (optional)",locality:"Locality / area",city:"City",state:"State",postal_code:"6-digit PIN code",delivery_instructions:"Delivery instructions (optional)"} as Record<string,string>)[field]} className="rounded-xl border border-[#d7e1d5] px-3 py-2.5 text-sm" />)}<button type="button" onClick={() => void saveAddress()} disabled={addressSaving} className="rounded-xl bg-gradient-to-r from-[#6726ba] to-[#d34f9b] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{addressSaving ? "Saving…" : "Save address"}</button></div> : null}
      </section>
      <section className="rounded-2xl border border-[#f0e2f2] bg-white p-4 shadow-[0_8px_26px_rgba(75,35,94,.045)]">
        <h2 className="font-semibold">Coupon code</h2>
        <div className="mt-3 flex gap-2">
          <input value={couponCode} onChange={event => { setCouponCode(event.target.value.toUpperCase()); setCouponPreview(null); }} placeholder="Enter coupon code" className="min-w-0 flex-1 rounded-xl border border-[#d7e1d5] px-3 py-2.5 text-sm" />
          <button type="button" onClick={() => void applyCoupon()} disabled={!couponCode.trim() || !selectedAddress || couponBusy} className="rounded-xl bg-gradient-to-r from-[#6726ba] to-[#d34f9b] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40">{couponBusy ? "Checking…" : "Apply"}</button>
        </div>
        {couponPreview ? <div className="mt-3 rounded-xl bg-[#f1f7ee] p-3 text-sm"><p className="font-semibold">{couponPreview.title} · {couponPreview.code}</p><p className="mt-1 text-xs text-[#637067]">Discount {money(couponPreview.discount_paise)} · Payable after coupon {money(couponPreview.payable_paise)}</p><button type="button" onClick={() => { setCouponPreview(null); setCouponCode(""); }} className="mt-2 text-xs font-semibold text-[#8b3cbd]">Remove coupon</button></div> : null}
      </section>
      <section className="rounded-2xl border border-[#f0e2f2] bg-white p-4 shadow-[0_8px_26px_rgba(75,35,94,.045)]">
        <h2 className="flex items-center gap-2 font-semibold"><Truck className="h-4 w-4" /> Delivery instructions (optional)</h2>
        <textarea value={note} onChange={event => setNote(event.target.value)} maxLength={500} rows={2} placeholder="Landmark, gate, or delivery instructions" className="mt-3 w-full rounded-xl border border-[#eadcf1] p-3 text-sm outline-none focus:border-[#8b7be0]" />
      </section>
      <section className="rounded-2xl border border-[#d6e4d3] bg-gradient-to-br from-[#f3edff] to-[#fff0f6] p-4">
        <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4" /> Payment method</h2>
        <label className="mt-3 flex items-start gap-3 rounded-xl border border-[#e5d5f0] bg-white p-3">
          <input type="radio" checked readOnly />
          <span className="text-sm"><strong>Cash on Delivery (COD)</strong><span className="mt-1 block text-xs text-[#8792a8]">Pay the mart when your order is delivered. Final payable amount is confirmed by the mart after availability and billing review.</span></span>
        </label>
        <label className="mt-2 flex items-start gap-3 rounded-xl border border-[#e5e8f0] bg-[#fafbfe] p-3 opacity-70"><input type="radio" disabled /><span className="text-sm"><strong>UPI / Online payment</strong><span className="mt-1 block text-xs text-[#8792a8]">Not available yet. Secure gateway order creation and payment confirmation must be configured before this can be enabled.</span></span></label>
        <p className="mt-3 text-xs text-[#77839a]">COD is currently active. UPI, cards and netbanking will appear after secure payment gateway setup. Delivery fee is not added at checkout until each mart's delivery pricing is configured.</p>
        <div className="mt-4 flex justify-between border-t border-[#d8e5d3] pt-3 text-sm"><span>Items subtotal</span><strong>{money(subtotal)}</strong></div>{couponPreview ? <div className="mt-2 flex justify-between text-sm text-[#2f7043]"><span>Coupon discount</span><strong>−{money(couponPreview.discount_paise)}</strong></div> : null}<div className="mt-2 flex justify-between text-base"><span>Payable before delivery</span><strong>{money(couponPreview?.payable_paise ?? subtotal)}</strong></div>
      </section>
      <button onClick={() => void placeOrder()} disabled={!lines.length || !selectedAddress || submitting} className="rounded-xl bg-gradient-to-r from-[#6726ba] via-[#8d35bd] to-[#df4e91] px-5 py-3.5 text-sm font-extrabold text-white shadow-lg disabled:cursor-not-allowed disabled:opacity-50">
        {submitting ? "Placing order…" : `Place COD order · ${money(couponPreview?.payable_paise ?? subtotal)}`}
      </button>
      <p className="text-center text-[11px] text-[#8792a8]">Secure account-scoped checkout · duplicate retries are protected · each mart receives only its own order</p>
      </> : null}
    </main>
  </div>;
}
