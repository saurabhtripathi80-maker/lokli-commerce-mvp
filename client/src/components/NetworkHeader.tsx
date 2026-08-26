import { useCart } from "@/contexts/CartContext";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import { Link, useLocation } from "wouter";
import { LokliMark } from "./LokliMark";

export function NetworkHeader({ showWorkspaceLink = true }: { showWorkspaceLink?: boolean }) {
  const [location] = useLocation();
  const { itemCount, openCart } = useCart();
  const isShop = location.startsWith("/shop");
  const goBack = () => { if (window.history.length > 1) window.history.back(); else window.location.assign("/"); };

  return (
    <header className="sticky top-0 z-40 border-b border-[#d8d2c3]/70 bg-[#fbf9f1]/90 backdrop-blur-xl">
      <div className="container flex h-[68px] items-center justify-between gap-4">
        <LokliMark />
        <nav className="hidden items-center gap-6 text-sm font-medium text-[#57554e] md:flex">
          <Link href="/" className={location === "/" ? "text-[#203e31]" : "hover:text-[#203e31]"}>Network</Link>
          <Link href="/shop" className={isShop ? "text-[#203e31]" : "hover:text-[#203e31]"}>Shop</Link>
          {showWorkspaceLink ? <Link href="/manufacturer" className="hover:text-[#203e31]">Partner workspace</Link> : null}
        </nav>
        <div className="flex items-center gap-2">
          <button type="button" onClick={goBack} aria-label="Go back" title="Go back" className="inline-flex items-center gap-1.5 rounded-full border border-[#d7d1c1] bg-[#fffdf6] px-3 py-2 text-xs font-semibold text-[#203e31] transition hover:border-[#203e31] active:scale-95"><ArrowLeft className="h-3.5 w-3.5" /><span className="hidden sm:inline">Back</span></button>
          {isShop ? (
            <button onClick={openCart} className="relative grid h-10 w-10 place-items-center rounded-full border border-[#d7d1c1] bg-[#fffdf6] text-[#203e31] transition hover:border-[#203e31] active:scale-95" aria-label="Open shopping bag">
              <ShoppingBag className="h-4 w-4" />
              {itemCount > 0 ? <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#d86e41] px-1 text-[10px] font-bold text-white">{itemCount}</span> : null}
            </button>
          ) : null}
          <Link href={isShop ? "/manufacturer" : "/shop"} className="hidden rounded-full px-4 py-2 text-sm font-semibold sm:block ink-button">
            {isShop ? "For partners" : "Open shop"}
          </Link>
        </div>
      </div>
    </header>
  );
}
