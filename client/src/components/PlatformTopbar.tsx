import { usePlatformRole, PlatformRole } from "@/contexts/PlatformRoleContext";
import { ChevronDown, Grid2X2, LogOut } from "lucide-react";
import { Link, useLocation } from "wouter";
import { LokliMark } from "./LokliMark";

const labels: Record<PlatformRole, string> = { manufacturer: "Brand console", retailer: "Store OS", customer: "Customer app", admin: "Admin operations" };

export function PlatformTopbar({ role, mode = "light" }: { role: PlatformRole; mode?: "light" | "dark" }) {
  const [, setLocation] = useLocation();
  const { clearRole } = usePlatformRole();
  const dark = mode === "dark";
  const contextualLink = role === "customer" ? { href: "/customer/benefits", label: "Wallet & help" } : role === "admin" ? { href: "/admin/controls", label: "Operations queues" } : { href: "/customer", label: "Customer marketplace" };
  return <header className={`flex h-[68px] items-center justify-between border-b px-4 sm:px-7 ${dark ? "border-white/10 bg-[#162c23] text-[#fbfaf3]" : "border-[#ded7c8] bg-[#fffdf7] text-[#223c2f]"}`}><LokliMark inverse={dark} /><div className="hidden items-center gap-2 sm:flex"><span className={`mono-face text-[10px] uppercase tracking-[.14em] ${dark ? "text-[#a9c5af]" : "text-[#748479]"}`}>{labels[role]}</span><span className={`mx-2 h-4 border-l ${dark ? "border-white/20" : "border-[#d8d2c3]"}`} /><Link href={contextualLink.href} className={`text-xs font-semibold ${dark ? "text-[#d7e6d7]" : "text-[#42604b]"}`}>{contextualLink.label}</Link></div><div className="flex items-center gap-2"><button onClick={() => { clearRole(); setLocation("/access"); }} className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold transition hover:opacity-80 ${dark ? "border-white/20 bg-white/5" : "border-[#d8d2c3] bg-[#fbfaf3]"}`}><Grid2X2 className="h-3.5 w-3.5" /><span className="hidden sm:inline">Switch role</span><ChevronDown className="h-3.5 w-3.5" /></button><button onClick={() => { clearRole(); setLocation("/access"); }} className={`grid h-9 w-9 place-items-center rounded-full sm:hidden ${dark ? "bg-white/10" : "bg-[#eff3eb]"}`} aria-label="Exit module"><LogOut className="h-3.5 w-3.5" /></button></div></header>;
}
