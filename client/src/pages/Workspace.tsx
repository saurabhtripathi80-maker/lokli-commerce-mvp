import { LokliMark } from "@/components/LokliMark";
import { trpc } from "@/lib/trpc";
import { ArrowUpRight, BarChart3, Box, CircleAlert, ClipboardList, Factory, PackageCheck, Radio, Store, Truck } from "lucide-react";
import { Link } from "wouter";

const labelFor = (role: "manufacturer" | "retailer") => role === "manufacturer"
  ? { noun: "Manufacturer", title: "See demand while there is still time to act.", icon: Factory, focus: "Supply view" }
  : { noun: "Retailer", title: "Make every shelf decision with the network in view.", icon: Store, focus: "Retail view" };

const previewData = {
  summary: { catalogCount: 2, demandActions: 0, stockAtRisk: 0, orderActivity: 0, paymentEvents: 0, paidEvents: 0, inTransitCount: 0 },
  products: [
    { handle: "lokli-flow-bottle", title: "LOKLI Flow Bottle", demandActions: 0, inventoryStatus: "unreported", availableQuantity: null, incomingQuantity: null, reorderPoint: null },
    { handle: "lokli-market-tote", title: "LOKLI Market Tote", demandActions: 0, inventoryStatus: "unreported", availableQuantity: null, incomingQuantity: null, reorderPoint: null },
  ],
  activity: [] as { id: number; productHandle: string; eventType: string; createdAt: Date }[],
  insights: [{ title: "Network ready for its first demand signal", detail: "Cart additions and checkout handoffs will appear here for the manufacturer and retailer teams." }],
};

const chipStyle: Record<string, string> = {
  healthy: "bg-[#e0ecdf] text-[#315e45]", watch: "bg-[#fbebc9] text-[#80590c]", reorder: "bg-[#f8d9cc] text-[#a34c33]", critical: "bg-[#eed0d3] text-[#8d3039]", unreported: "bg-[#ebe8df] text-[#6b6a63]",
};

export default function Workspace({ role }: { role: "manufacturer" | "retailer" }) {
  const overviewQuery = trpc.network.overview.useQuery({ role }, { refetchInterval: 12000 });
  const data = overviewQuery.data ?? previewData;
  const meta = labelFor(role);
  const RoleIcon = meta.icon;

  return <div className="min-h-screen bg-[#f5f3ea] text-[#223c2f]">
    <aside className="fixed inset-y-0 left-0 hidden w-[250px] border-r border-[#d8d2c3] bg-[#fbfaf3] px-5 py-6 lg:flex lg:flex-col">
      <LokliMark />
      <p className="mono-face mt-10 text-[10px] uppercase tracking-[.18em] text-[#7a8177]">{meta.focus}</p>
      <nav className="mt-4 space-y-1 text-sm font-medium">
        <span className="flex items-center gap-3 rounded-xl bg-[#e4eee1] px-3 py-3 text-[#244b36]"><BarChart3 className="h-4 w-4" /> Overview</span>
        <span className="flex items-center gap-3 rounded-xl px-3 py-3 text-[#6e716a]"><Box className="h-4 w-4" /> Products</span>
        <span className="flex items-center gap-3 rounded-xl px-3 py-3 text-[#6e716a]"><ClipboardList className="h-4 w-4" /> Order activity</span>
        <span className="flex items-center gap-3 rounded-xl px-3 py-3 text-[#6e716a]"><Radio className="h-4 w-4" /> Demand intelligence</span>
      </nav>
      <div className="mt-auto rounded-2xl bg-[#203e31] p-4 text-[#f8f7ec]"><p className="mono-face text-[9px] uppercase tracking-[.14em] text-[#a6c3ad]">Shared node</p><p className="mt-2 text-sm font-semibold">LOKLI Core online</p><p className="mt-1 text-xs leading-5 text-[#c9d8ca]">Product, order, inventory, payment and delivery signals are connected.</p></div>
    </aside>
    <main className="lg:pl-[250px]">
      <header className="flex h-[68px] items-center justify-between border-b border-[#d8d2c3] bg-[#fbfaf3] px-4 sm:px-7"><div className="flex items-center gap-3"><Link href="/" className="lg:hidden"><LokliMark /></Link><div className="hidden lg:block"><p className="mono-face text-[10px] uppercase tracking-[.15em] text-[#748479]">{meta.focus}</p><p className="text-sm font-semibold">Network workspace</p></div></div><div className="flex items-center gap-2"><Link href={role === "manufacturer" ? "/retailer" : "/manufacturer"} className="hidden rounded-full px-3.5 py-2 text-xs font-semibold quiet-button sm:block">Switch to {role === "manufacturer" ? "retailer" : "manufacturer"}</Link><Link href="/shop" className="rounded-full px-3.5 py-2 text-xs font-semibold ink-button">Customer app</Link></div></header>
      <div className="mx-auto max-w-[1480px] px-4 py-7 sm:px-7 sm:py-9">
        <div className="grid gap-5 xl:grid-cols-[1fr_360px] xl:items-end"><div><p className="inline-flex items-center gap-2 rounded-full bg-[#e5eee1] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[.13em] text-[#3c6549]"><RoleIcon className="h-3.5 w-3.5" /> {meta.noun} workspace</p><h1 className="display-face mt-4 max-w-2xl text-4xl tracking-[-.05em] sm:text-5xl">{meta.title}</h1></div><div className="relative overflow-hidden rounded-2xl border border-[#d9d4c5] bg-[#fbfaf3] p-4"><div className="absolute -right-8 -top-8 h-24 w-24 rounded-full border border-[#bfd0be]" /><p className="mono-face text-[9px] uppercase tracking-[.14em] text-[#7b8279]">Live network pulse</p><p className="mt-1 text-sm font-semibold">{data.summary.demandActions} demand actions <span className="font-normal text-[#77736a]">across the connected catalog</span></p><div className="mt-3 flex gap-1"><span className="h-1.5 w-14 rounded-full bg-[#476b52]" /><span className="h-1.5 w-8 rounded-full bg-[#b7c9b7]" /><span className="h-1.5 w-5 rounded-full bg-[#dbe3d8]" /></div></div></div>
        <section className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[{label:"Connected products",value:data.summary.catalogCount,detail:"Shared source of truth",icon:Box},{label:"Demand actions",value:data.summary.demandActions,detail:"Views, bag adds, checkout",icon:Radio},{label:"Inventory to watch",value:data.summary.stockAtRisk,detail:"Signal-led replenishment",icon:CircleAlert},{label:"Paid events",value:data.summary.paidEvents,detail:"Payment engine records",icon:Truck}].map(item=><article key={item.label} className="rounded-2xl border border-[#ddd8ca] bg-[#fbfaf3] p-5"><div className="flex items-start justify-between"><p className="text-xs text-[#77736a]">{item.label}</p><item.icon className="h-4 w-4 text-[#54735d]" /></div><p className="mt-5 text-3xl font-semibold tracking-[-.05em]">{item.value}</p><p className="mt-1 text-xs text-[#6f766d]">{item.detail}</p></article>)}</section>
        <section className="mt-5 grid gap-5 xl:grid-cols-[1.3fr_.7fr]"><article className="rounded-[24px] border border-[#ddd8ca] bg-[#fbfaf3] p-5 sm:p-6"><div className="flex items-center justify-between"><div><p className="mono-face text-[10px] uppercase tracking-[.15em] text-[#748479]">Product and inventory signal</p><h2 className="mt-1 text-lg font-semibold">The network’s next moves</h2></div><span className="rounded-full bg-[#edf3e8] px-3 py-1 text-[10px] font-semibold text-[#41674a]">{role}-view</span></div><div className="mt-5 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="border-b border-[#e3ded0] text-[10px] uppercase tracking-[.12em] text-[#858076]"><tr><th className="pb-3 font-medium">Product</th><th className="pb-3 font-medium">Demand</th><th className="pb-3 font-medium">Available inventory</th><th className="pb-3 text-right font-medium">Status</th></tr></thead><tbody>{data.products.map(product=><tr key={product.handle} className="border-b border-[#eeeade] last:border-0"><td className="py-4 font-semibold">{product.title}<p className="mt-1 text-xs font-normal text-[#888178]">/{product.handle}</p></td><td className="py-4"><span className="font-medium">{product.demandActions}</span><span className="ml-1 text-xs text-[#827c73]">actions</span></td><td className="py-4"><span className="font-medium">{product.availableQuantity ?? "—"}</span><span className="ml-1 text-xs text-[#827c73]">{product.availableQuantity === null ? "not reported" : "units"}</span></td><td className="py-4 text-right"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize ${chipStyle[product.inventoryStatus]}`}>{product.inventoryStatus}</span></td></tr>)}</tbody></table></div></article><article className="rounded-[24px] bg-[#203e31] p-5 text-[#f9f9ef] sm:p-6"><p className="mono-face text-[10px] uppercase tracking-[.15em] text-[#a9c5af]">Demand intelligence</p><h2 className="display-face mt-2 text-3xl tracking-[-.04em]">A concise signal, not another dashboard.</h2><div className="mt-6 space-y-3">{data.insights.map(insight=><div key={insight.title} className="rounded-xl border border-[#6b8b74]/50 bg-[#294838] p-4"><p className="flex items-center gap-2 text-sm font-semibold"><PackageCheck className="h-4 w-4 text-[#bbd4bc]" />{insight.title}</p><p className="mt-2 text-xs leading-5 text-[#d1dfd1]">{insight.detail}</p></div>)}</div><Link href="/shop" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#eaf0dc] hover:text-white">Open customer catalog <ArrowUpRight className="h-4 w-4" /></Link></article></section>
        <section className="mt-5 rounded-[24px] border border-[#ddd8ca] bg-[#fbfaf3] p-5 sm:p-6"><div className="flex items-center justify-between"><div><p className="mono-face text-[10px] uppercase tracking-[.15em] text-[#748479]">Order, payment, delivery activity</p><h2 className="mt-1 text-lg font-semibold">Signals arriving across the core</h2></div><span className="text-xs text-[#77736a]">Last 8 events</span></div>{data.activity.length ? <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">{data.activity.map(event=><div key={event.id} className="rounded-xl bg-[#f1eee4] p-4"><p className="text-sm font-semibold capitalize">{event.eventType.replace("_", " ")}</p><p className="mt-1 text-xs text-[#6f746b]">/{event.productHandle}</p><p className="mt-4 text-xs text-[#858076]">Customer signal · {new Date(event.createdAt).toLocaleString()}</p></div>)}</div> : <div className="mt-5 grid gap-3 rounded-xl border border-dashed border-[#d7d1c1] p-5 sm:grid-cols-[auto_1fr]"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#e8f0e5] text-[#4a7054]"><Radio className="h-4 w-4" /></span><p className="text-sm leading-6 text-[#78736a]">The network is ready. Customer browsing, bag additions, and checkout handoffs will surface here as activity begins to move.</p></div>}</section>
      </div>
    </main>
  </div>;
}
