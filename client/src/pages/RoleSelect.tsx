import { LokliMark } from "@/components/LokliMark";
import { usePlatformRole, PlatformRole } from "@/contexts/PlatformRoleContext";
import { ArrowUpRight, Boxes, Store, UsersRound, Truck } from "lucide-react";
import { Link, useLocation } from "wouter";

const roles: { role: PlatformRole; title: string; caption: string; icon: typeof Store; tone: string; href: string }[] = [
  { role: "retailer", title: "Retailer / Local Mart", caption: "Create your mart account, register your first store, and then access retailer tools.", icon: Store, tone: "bg-[#e7ead9] text-[#234132]", href: "/retailer/onboarding" },
  { role: "customer", title: "Customer", caption: "Discover nearby local marts, compare store offers, order, and track delivery.", icon: UsersRound, tone: "bg-[#f1ddc9] text-[#563927]", href: "/customer" },\n  { role: "supplier", title: "Supplier / Distributor", caption: "Manage wholesale catalogue, retailer partnerships, bulk deals, purchase orders and dispatch.", icon: Truck, tone: "bg-[#e4e6ff] text-[#34317c]", href: "/supplier" }
];

export default function RoleSelect() {
  const [, setLocation] = useLocation();
  const { selectRole } = usePlatformRole();
  const enter = (role: PlatformRole, href: string) => {
    selectRole(role);
    setLocation(role === "retailer" ? "/auth?next=/retailer/onboarding" : role === "supplier" ? "/auth?next=/supplier" : href);
  };
  return <div className="min-h-screen bg-[#f8f7ef] text-[#223c2f]"><div className="container py-5 sm:py-8"><LokliMark /><main className="grid min-h-[calc(100vh-112px)] items-center gap-10 py-10 lg:grid-cols-[.9fr_1.1fr]"><section><p className="mono-face text-[10px] uppercase tracking-[.2em] text-[#66806a]">One platform / three user workspaces</p><h1 className="display-face mt-5 max-w-xl text-5xl leading-[.94] tracking-[-.06em] sm:text-6xl">Start where your work begins.</h1><p className="mt-6 max-w-lg text-base leading-7 text-[#657067]">LOKLI connects local marts and nearby customers. Suppliers have an independent workspace connected directly with retailer purchasing, bulk offers, purchase orders and dispatch.</p><p className="mt-5 text-sm text-[#657067]">Already have a Lokli account? <Link href="/auth?next=/access" className="font-semibold text-[#315e45] underline underline-offset-4">Sign in</Link></p><div className="mt-8 flex items-center gap-3 text-sm text-[#607068]"><span className="grid h-9 w-9 place-items-center rounded-full bg-[#e2ece0] text-[#315e45]"><Boxes className="h-4 w-4" /></span><span>Shared core: products, multi-store cart, orders, inventory, payments, supplier network, delivery, and loyalty.</span></div></section><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{roles.map(item => <button key={item.role} onClick={() => enter(item.role, item.href)} className={`group min-h-[190px] rounded-[26px] p-6 text-left shadow-[0_12px_32px_rgba(32,62,49,.06)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_38px_rgba(32,62,49,.12)] active:scale-[.98] ${item.tone}`}><item.icon className="h-5 w-5" /><div className="mt-10 flex items-end justify-between gap-3"><div><h2 className="text-lg font-semibold tracking-[-.03em]">{item.title}</h2><p className="mt-2 max-w-[220px] text-sm leading-5 opacity-75">{item.caption}</p></div><ArrowUpRight className="h-5 w-5 transition group-hover:-translate-y-1 group-hover:translate-x-1" /></div></button>)}</section></main><p className="border-t border-[#dfd8c8] pt-5 text-xs text-[#7a8077]">Retailer and supplier registration create separate organisations in Supabase after sign-in. Supplier organisations remain pending until Lokli verification.</p></div></div>;
}
