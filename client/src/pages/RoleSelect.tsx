import { LokliMark } from "@/components/LokliMark";
import { usePlatformRole, PlatformRole } from "@/contexts/PlatformRoleContext";
import { ArrowUpRight, Boxes, Factory, Package, ShieldCheck, Store, UsersRound } from "lucide-react";
import { useLocation } from "wouter";

const roles: { role: PlatformRole; title: string; caption: string; icon: typeof Factory; tone: string; href: string }[] = [
  { role: "manufacturer", title: "Manufacturer / Brand", caption: "Manage product, retailer, production, and demand signals.", icon: Factory, tone: "bg-[#1c4738] text-[#f4f7eb]", href: "/manufacturer" },
  { role: "retailer", title: "Retailer / Store", caption: "Run billing, inventory, purchasing, customers, and delivery.", icon: Store, tone: "bg-[#e7ead9] text-[#234132]", href: "/retailer" },
  { role: "supplier", title: "Supplier", caption: "Manage catalogue, retailer connections, purchase orders, dispatch, and payments.", icon: Package, tone: "bg-[#dce8ef] text-[#25465a]", href: "/supplier" },
  { role: "customer", title: "Customer", caption: "Discover nearby stores, offers, essentials, and delivery updates.", icon: UsersRound, tone: "bg-[#f1ddc9] text-[#563927]", href: "/customer" },
  { role: "admin", title: "Admin", caption: "Oversee approvals, disputes, platform health, and financial controls.", icon: ShieldCheck, tone: "bg-[#e6e2ef] text-[#40345d]", href: "/admin" },
];

export default function RoleSelect() {
  const [, setLocation] = useLocation();
  const { selectRole } = usePlatformRole();
  const enter = (role: PlatformRole, href: string) => { selectRole(role); setLocation(href); };
  return <div className="min-h-screen bg-[#f8f7ef] text-[#223c2f]"><div className="container py-5 sm:py-8"><LokliMark /><main className="grid min-h-[calc(100vh-112px)] items-center gap-10 py-10 lg:grid-cols-[.9fr_1.1fr]"><section><p className="mono-face text-[10px] uppercase tracking-[.2em] text-[#66806a]">One platform / five precise roles</p><h1 className="display-face mt-5 max-w-xl text-5xl leading-[.94] tracking-[-.06em] sm:text-6xl">Start where your work begins.</h1><p className="mt-6 max-w-lg text-base leading-7 text-[#657067]">LOKLI keeps the commerce record connected, while each role gets its own day-to-day workspace, navigation, decisions, and workflows.</p><div className="mt-8 flex items-center gap-3 text-sm text-[#607068]"><span className="grid h-9 w-9 place-items-center rounded-full bg-[#e2ece0] text-[#315e45]"><Boxes className="h-4 w-4" /></span><span>Shared core: products, orders, inventory, payments, procurement, delivery, and demand.</span></div></section><section className="grid gap-3 sm:grid-cols-2">{roles.map(item => <button key={item.role} onClick={() => enter(item.role, item.href)} className={`group min-h-[190px] rounded-[26px] p-6 text-left shadow-[0_12px_32px_rgba(32,62,49,.06)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_38px_rgba(32,62,49,.12)] active:scale-[.98] ${item.tone}`}><item.icon className="h-5 w-5" /><div className="mt-10 flex items-end justify-between gap-3"><div><h2 className="text-lg font-semibold tracking-[-.03em]">{item.title}</h2><p className="mt-2 max-w-[220px] text-sm leading-5 opacity-75">{item.caption}</p></div><ArrowUpRight className="h-5 w-5 transition group-hover:-translate-y-1 group-hover:translate-x-1" /></div></button>)}</section></main><p className="border-t border-[#dfd8c8] pt-5 text-xs text-[#7a8077]">This prototype uses role-directed entry to demonstrate the correct module. Sign-in and permissions are modelled in the shared platform profile layer.</p></div></div>;
}
