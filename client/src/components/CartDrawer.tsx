import { useCart } from "@/contexts/CartContext";
import { formatMoney } from "@/lib/format";
import { Minus, Plus, ShoppingBag, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

export function CartDrawer() {
  const { cart, isOpen, closeCart, loading, updateQuantity, removeItem, proceedToCheckout } = useCart();
  const deliveryThreshold = 499;
  const subtotalAmount = Number(cart?.subtotal.amount ?? 0);
  const amountRemaining = Math.max(0, deliveryThreshold - subtotalAmount);
  const deliveryProgress = Math.min(100, Math.round((subtotalAmount / deliveryThreshold) * 100));
  const displayRemaining = new Intl.NumberFormat("en-IN", { style: "currency", currency: cart?.subtotal.currencyCode ?? "INR", maximumFractionDigits: 0 }).format(amountRemaining);

  return (
    <AnimatePresence>
      {isOpen ? (
        <>
          <motion.button aria-label="Close bag" className="fixed inset-0 z-50 bg-[#153025]/30 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closeCart} />
          <motion.aside className="fixed inset-x-0 bottom-0 z-[60] max-h-[86vh] overflow-auto rounded-t-[28px] bg-[#fffcf5] p-5 shadow-2xl sm:inset-y-0 sm:left-auto sm:w-[430px] sm:rounded-none sm:p-7" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 28, stiffness: 280 }} aria-label="Shopping bag">
            <div className="flex items-center justify-between border-b border-[#e3ded0] pb-5">
              <div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-[#e9f0e8] text-[#203e31]"><ShoppingBag className="h-4 w-4" /></span><div><h2 className="font-semibold">Your LOKLI bag</h2><p className="text-xs text-[#77736a]">Shared checkout, one easy handoff.</p></div></div>
              <button onClick={closeCart} className="grid h-9 w-9 place-items-center rounded-full hover:bg-[#f0ece0]" aria-label="Close bag"><X className="h-4 w-4" /></button>
            </div>
            {cart?.items.length ? <><div className="mt-4 rounded-2xl border border-[#d8e5d6] bg-[#eff7ec] p-3"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold text-[#315e45]">Delivery-threshold preview</p><p className="mt-1 text-[11px] leading-4 text-[#657267]">{amountRemaining > 0 ? `Add ${displayRemaining} more to reach the ₹499 local-delivery preview threshold.` : "Your basket has reached the ₹499 local-delivery preview threshold."}</p></div><span className="shrink-0 text-xs font-bold text-[#315e45]">{deliveryProgress}%</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-[#dbe8d8]"><div className="h-full rounded-full bg-[#42784d] transition-[width] duration-200" style={{ width: `${deliveryProgress}%` }} /></div><p className="mt-2 text-[10px] leading-4 text-[#68756b]">Final delivery eligibility, offer terms, and the secure payment handoff are confirmed at checkout.</p></div><div className="space-y-4 py-5">{cart.items.map(item => <div key={item.lineId} className="flex gap-3"><div className="grid h-20 w-16 place-items-center rounded-xl bg-[#f2eee3] text-[10px] text-[#77736a]">LOKLI</div><div className="min-w-0 flex-1"><div className="flex justify-between gap-4"><h3 className="text-sm font-semibold">{item.productTitle}</h3><span className="text-sm font-medium">{formatMoney(item.lineTotal)}</span></div>{item.variantTitle !== "Default Title" ? <p className="mt-0.5 text-xs text-[#77736a]">{item.variantTitle}</p> : null}<div className="mt-3 flex items-center justify-between"><div className="inline-flex items-center rounded-full border border-[#ddd6c6] bg-white"><button disabled={loading} onClick={() => updateQuantity(item.lineId, item.quantity - 1)} className="grid h-7 w-7 place-items-center" aria-label={`Decrease ${item.productTitle}`}><Minus className="h-3 w-3" /></button><span className="w-6 text-center text-xs font-semibold">{item.quantity}</span><button disabled={loading} onClick={() => updateQuantity(item.lineId, item.quantity + 1)} className="grid h-7 w-7 place-items-center" aria-label={`Increase ${item.productTitle}`}><Plus className="h-3 w-3" /></button></div><button disabled={loading} onClick={() => removeItem(item.lineId)} className="text-xs font-medium text-[#a64d34] hover:underline">Remove</button></div></div></div>)}</div></> : <div className="grid min-h-64 place-items-center text-center"><div><div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#edf1e9] text-[#203e31]"><ShoppingBag className="h-5 w-5" /></div><p className="mt-4 font-semibold">Your bag is waiting.</p><p className="mt-1 max-w-56 text-sm text-[#77736a]">Discover nearby essentials and build a quick basket in a few taps.</p></div></div>}
            <div className="border-t border-[#e3ded0] pt-5"><div className="mb-4 flex items-center justify-between"><span className="text-sm text-[#77736a]">Subtotal</span><strong>{cart ? formatMoney(cart.subtotal) : "$0.00"}</strong></div><button disabled={!cart?.itemCount || loading} onClick={proceedToCheckout} className="ink-button w-full rounded-full px-5 py-3.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40">Continue to secure checkout</button><p className="mt-3 text-center text-[11px] leading-relaxed text-[#817c70]">Checkout opens securely in a new window. Order fulfilment updates remain part of the LOKLI journey.</p></div>
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>
  );
}
