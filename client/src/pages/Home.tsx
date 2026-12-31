import {
  ArrowUpRight, Box, Building2, CheckCircle2, CircleDollarSign, Headphones,
  LockKeyhole, MapPin, PackageCheck, ShoppingBag, Sparkles, Store, Truck,
  UsersRound, Wallet,
} from "lucide-react";
import { Link } from "wouter";
import { LokliMark } from "@/components/LokliMark";

function EcosystemShowcase() {
  const pillars = [
    { number: "01", title: "Run your store", copy: "Bring products, stock, orders and daily store operations into one clear workspace.", icon: Store, tone: "from-[#d9f99d] to-[#a3e635]", tag: "RETAILERS" },
    { number: "02", title: "Move goods smarter", copy: "Make supplier discovery, wholesale offers and purchase workflows easier to coordinate.", icon: Truck, tone: "from-[#bfdbfe] to-[#60a5fa]", tag: "SUPPLIERS" },
    { number: "03", title: "Keep shopping local", copy: "Help customers discover neighbourhood stores, everyday products and local offers.", icon: ShoppingBag, tone: "from-[#fed7aa] to-[#fb923c]", tag: "CUSTOMERS" },
  ];
  return (
    <section className="relative overflow-hidden bg-[#081a35] py-20 text-white sm:py-28">
      <div className="pointer-events-none absolute -left-40 top-10 h-96 w-96 rounded-full bg-[#2563eb]/25 blur-[110px]" />
      <div className="pointer-events-none absolute -right-32 bottom-0 h-96 w-96 rounded-full bg-[#a3e635]/15 blur-[110px]" />
      <div className="container relative">
        <div className="grid gap-10 lg:grid-cols-[.92fr_1.08fr] lg:items-end">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[.07] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-[#c7e5ff]"><Sparkles className="h-3.5 w-3.5 text-[#bef264]" /> The LOKLI ecosystem</div>
            <h2 className="display-face mt-6 max-w-2xl text-4xl leading-[.98] tracking-[-.055em] sm:text-5xl lg:text-[62px]">Local commerce,<br /><span className="text-[#bef264]">moving as one.</span></h2>
            <p className="mt-6 max-w-lg text-sm leading-7 text-[#c2d1e5] sm:text-base">One connected experience for the people who make neighbourhood markets work—local stores, supply partners and the customers around them.</p>
            <a href="#roles" className="mt-8 inline-flex items-center gap-2 rounded-full bg-[#bef264] px-5 py-3.5 text-sm font-bold text-[#142b16] transition hover:-translate-y-0.5 hover:bg-[#d9f99d]">Explore the network <ArrowUpRight className="h-4 w-4" /></a>
          </div>
          <div className="relative mx-auto w-full max-w-xl">
            <div className="absolute inset-8 rounded-full border border-dashed border-white/20" />
            <div className="absolute inset-16 rounded-full border border-white/10" />
            <div className="relative grid min-h-[310px] place-items-center">
              <div className="absolute left-[8%] top-[14%] h-24 w-24 rounded-full bg-[#2563eb]/25 blur-2xl" />
              <div className="absolute bottom-[8%] right-[8%] h-28 w-28 rounded-full bg-[#a3e635]/20 blur-2xl" />
              <div className="relative z-10 grid h-32 w-32 place-items-center rounded-[34px] border border-white/20 bg-white/[.11] shadow-[0_20px_70px_rgba(0,0,0,.28)] backdrop-blur-xl sm:h-36 sm:w-36">
                <div className="text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#bef264] text-[#18331a]"><Building2 className="h-6 w-6" /></div><p className="mt-3 text-xl font-black tracking-[.12em]">LOKLI</p><p className="text-[9px] font-semibold uppercase tracking-[.2em] text-[#c2d1e5]">One network</p></div>
              </div>
              <div className="absolute left-0 top-5 flex items-center gap-3 rounded-2xl border border-white/15 bg-[#10294c]/90 p-3 shadow-xl backdrop-blur-md sm:left-3"><div className="grid h-11 w-11 place-items-center rounded-xl bg-[#d9f99d] text-[#243b16]"><Store className="h-5 w-5" /></div><div><p className="text-xs font-bold">Local stores</p><p className="mt-1 text-[9px] text-[#a9bdd7]">Retail & operations</p></div></div>
              <div className="absolute right-0 top-8 flex items-center gap-3 rounded-2xl border border-white/15 bg-[#10294c]/90 p-3 shadow-xl backdrop-blur-md sm:right-2"><div className="grid h-11 w-11 place-items-center rounded-xl bg-[#bfdbfe] text-[#173d79]"><Truck className="h-5 w-5" /></div><div><p className="text-xs font-bold">Supply partners</p><p className="mt-1 text-[9px] text-[#a9bdd7]">Sourcing & fulfilment</p></div></div>
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-white/15 bg-[#10294c]/95 p-3 shadow-xl backdrop-blur-md"><div className="grid h-11 w-11 place-items-center rounded-xl bg-[#fed7aa] text-[#8a3c12]"><UsersRound className="h-5 w-5" /></div><div><p className="text-xs font-bold">Neighbourhood customers</p><p className="mt-1 text-[9px] text-[#a9bdd7]">Discover & shop local</p></div></div>
              <svg aria-hidden="true" viewBox="0 0 500 310" className="pointer-events-none absolute inset-0 h-full w-full" fill="none"><path d="M105 74 L205 133 M395 82 L295 133 M250 183 L250 248" stroke="#9fc5fa" strokeWidth="1.5" strokeDasharray="5 7" opacity=".75" /><circle cx="155" cy="103" r="3" fill="#bef264" /><circle cx="345" cy="108" r="3" fill="#bef264" /><circle cx="250" cy="218" r="3" fill="#bef264" /></svg>
            </div>
            <p className="mt-1 text-center text-[10px] font-medium tracking-wide text-[#8fa8c8]">A connected local-commerce ecosystem</p>
          </div>
        </div>
        <div className="mt-16 grid gap-3 md:grid-cols-3">
          {pillars.map(({ number, title, copy, icon: Icon, tone, tag }) => <article key={number} className="group rounded-[24px] border border-white/10 bg-white/[.055] p-5 transition duration-300 hover:-translate-y-1 hover:border-white/25 hover:bg-white/[.09] sm:p-6"><div className="flex items-center justify-between"><span className="text-[10px] font-bold tracking-[.18em] text-[#8fa8c8]">{number} / {tag}</span><div className={`grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br ${tone} text-[#132b35] transition group-hover:rotate-[-6deg]`}><Icon className="h-5 w-5" /></div></div><h3 className="display-face mt-8 text-2xl tracking-[-.035em]">{title}</h3><p className="mt-3 text-sm leading-6 text-[#b7c8de]">{copy}</p><div className="mt-6 h-px w-full bg-gradient-to-r from-white/25 to-transparent" /><span className="mt-4 inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.14em] text-[#bef264]">Built around local commerce <ArrowUpRight className="h-3.5 w-3.5" /></span></article>)}
        </div>
      </div>
    </section>
  );
}

function LocalMartPreview() {
  const products = [
    { emoji: "🥛", name: "Fresh milk", detail: "Daily essentials", price: "₹32", tone: "bg-[#eaf2ff]" },
    { emoji: "🍚", name: "Rice & grains", detail: "Kitchen staples", price: "₹68", tone: "bg-[#fff1df]" },
    { emoji: "🍪", name: "Snacks", detail: "Quick bites", price: "₹20", tone: "bg-[#fce9f0]" },
    { emoji: "🧼", name: "Home care", detail: "Everyday needs", price: "₹45", tone: "bg-[#e8f7f1]" },
  ];
  return (
    <div className="relative mx-auto w-full max-w-[510px]">
      <div className="absolute -inset-5 rounded-[34px] bg-[#7ba9ed]/20 blur-2xl" />
      <div className="relative overflow-hidden rounded-[28px] border border-[#d7e1ef] bg-white shadow-[0_28px_70px_rgba(17,45,88,.16)]">
        <div className="flex items-center justify-between bg-[#123b78] px-5 py-4 text-white">
          <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-white/15"><Store className="h-5 w-5" /></div><div><p className="text-sm font-bold">Apna Local Mart</p><p className="mt-0.5 text-[10px] text-blue-100">Neighbourhood store preview</p></div></div>
          <span className="rounded-full bg-[#b8f3d2] px-2.5 py-1 text-[10px] font-bold text-[#14532d]">LOCAL STORE</span>
        </div>
        <div className="p-4 sm:p-5">
          <div className="flex items-center gap-2 rounded-xl border border-[#dbe4f0] bg-[#f7faff] px-3 py-2.5 text-xs text-[#64748b]"><MapPin className="h-4 w-4 text-[#2563eb]" /> Your neighbourhood essentials <span className="ml-auto"><ArrowUpRight className="h-3.5 w-3.5" /></span></div>
          <div className="mt-4 overflow-hidden rounded-2xl bg-gradient-to-r from-[#fff0cf] via-[#ffe7d8] to-[#e8edff] p-4">
            <p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#8a4b18]">Aaj ka local offer</p>
            <p className="display-face mt-1 text-2xl leading-tight text-[#172b4d]">Your daily needs,<br />closer than ever.</p>
            <p className="mt-2 text-[10px] text-[#5c6475]">Illustrative storefront • sample content</p>
          </div>
          <div className="mt-4 flex items-center justify-between"><p className="text-sm font-bold text-[#172b4d]">Explore categories</p><span className="text-[10px] font-semibold text-[#2563eb]">VIEW ALL</span></div>
          <div className="mt-3 grid grid-cols-4 gap-2">{[["🥬","Fresh"],["🥛","Dairy"],["🍪","Snacks"],["🧹","Home"]].map(([emoji,label]) => <div key={label} className="rounded-xl bg-[#f4f7fc] px-1 py-3 text-center"><span className="text-xl">{emoji}</span><p className="mt-1 text-[10px] font-semibold text-[#40516b]">{label}</p></div>)}</div>
          <div className="mt-4 flex items-center justify-between"><p className="text-sm font-bold text-[#172b4d]">Popular near you</p><span className="text-[10px] text-[#64748b]">Sample products</span></div>
          <div className="mt-3 grid grid-cols-2 gap-2">{products.map((product) => <div key={product.name} className="flex items-center gap-2 rounded-xl border border-[#edf1f7] p-2"><div className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg text-xl ${product.tone}`}>{product.emoji}</div><div className="min-w-0"><p className="truncate text-[11px] font-bold text-[#172b4d]">{product.name}</p><p className="truncate text-[9px] text-[#748197]">{product.detail}</p><p className="mt-0.5 text-[10px] font-bold text-[#174ea6]">{product.price} <span className="font-normal text-[#8490a2]">sample</span></p></div></div>)}</div>
          <div className="mt-4 flex items-center justify-between rounded-xl bg-[#edf5ff] px-3 py-2.5"><div className="flex items-center gap-2 text-[10px] font-semibold text-[#24436f]"><Clock3 className="h-4 w-4" /> Local fulfilment experience</div><CheckCircle2 className="h-4 w-4 text-[#16834b]" /></div>
        </div>
      </div>
      <div className="absolute -bottom-4 -left-3 hidden items-center gap-2 rounded-2xl border border-[#d7e1ef] bg-white px-4 py-3 shadow-lg sm:flex"><div className="grid h-9 w-9 place-items-center rounded-xl bg-[#e8f7f1] text-[#16834b]"><Wallet className="h-4 w-4" /></div><div><p className="text-[11px] font-bold text-[#172b4d]">One connected network</p><p className="text-[9px] text-[#748197]">Store • Supplier • Customer</p></div></div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="min-h-screen overflow-hidden bg-[#f5f8fd] text-[#111827]">
      <section className="relative isolate overflow-hidden border-b border-[#d7e1ef] bg-[linear-gradient(125deg,#edf4ff_0%,#f8fbff_52%,#fff4e9_100%)]">
        <div className="lokli-grid absolute inset-0 opacity-50" />
        <div className="container relative">
          <header className="flex h-[76px] items-center justify-between">
            <LokliMark />
            <nav className="hidden items-center gap-5 text-sm font-medium text-[#43536b] md:flex">
              <a href="#benefits" className="transition hover:text-[#174ea6]">Benefits</a>
              <a href="#transformation" className="transition hover:text-[#174ea6]">Local retail</a>
              <Link href="/support" className="transition hover:text-[#174ea6]">Support</Link>
              <Link href="/company-admin" className="rounded-full px-4 py-2 quiet-button">Admin</Link>
              <a href="#roles" className="rounded-full px-4 py-2 ink-button">Choose module</a>
            </nav>
            <div className="flex items-center gap-2 md:hidden"><Link href="/support" className="rounded-full px-3 py-2 text-xs font-semibold quiet-button">Support</Link><a href="#roles" className="rounded-full px-3 py-2 text-xs font-semibold ink-button">Get started</a></div>
          </header>
          <div className="grid gap-12 pb-20 pt-10 lg:grid-cols-[.95fr_1.05fr] lg:items-center lg:pb-28 lg:pt-14">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#bfd2ee] bg-white/80 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.16em] text-[#174ea6]"><Sparkles className="h-3.5 w-3.5" /> India's local commerce network</div>
              <h1 className="display-face mt-6 text-5xl leading-[.98] tracking-[-.055em] text-[#102f5f] sm:text-6xl lg:text-[72px]">Local stores.<br /><span className="text-[#2563eb]">Bigger possibilities.</span></h1>
              <p className="mt-6 max-w-xl text-base leading-7 text-[#40516b] sm:text-lg">LOKLI brings neighbourhood retailers, suppliers and customers closer through one connected commerce platform—built around the way local markets work.</p>
              <div className="mt-8 flex flex-wrap gap-3"><a href="#roles" className="inline-flex items-center gap-2 rounded-full px-5 py-3.5 text-sm font-semibold ink-button">Explore LOKLI <ArrowUpRight className="h-4 w-4" /></a><Link href="/support" className="inline-flex items-center gap-2 rounded-full px-5 py-3.5 text-sm font-semibold quiet-button">Company support <Headphones className="h-4 w-4" /></Link></div>
              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-xs font-medium text-[#526176]"><span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[#16834b]" /> Built for local retail</span><span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[#16834b]" /> Connected workspaces</span><span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[#16834b]" /> Local-first experience</span></div>
            </div>
            <LocalMartPreview />
          </div>
        </div>
      </section>

      <div className="border-b border-[#d7e1ef] bg-white"><div className="container flex flex-wrap items-center justify-center gap-x-8 gap-y-3 py-4 text-[10px] font-bold uppercase tracking-[.14em] text-[#64748b] sm:justify-between"><span className="text-[#174ea6]">One commerce network</span><span>Retailers</span><span>Suppliers</span><span>Customers</span><span>Local communities</span></div></div>

      <EcosystemShowcase />

      <section id="roles" className="container py-14 sm:py-20">
        <div className="max-w-2xl"><p className="mono-face text-[11px] font-semibold uppercase tracking-[.18em] text-[#2563eb]">One platform, connected roles</p><h2 className="display-face mt-3 text-3xl tracking-[-.045em] text-[#111827] sm:text-4xl">A workspace for every part of local commerce.</h2><p className="mt-3 text-sm leading-6 text-[#526176]">Choose the space that matches your role. Each workspace is designed around its own day-to-day tasks.</p></div>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            { title: "Retailer", copy: "Manage POS, inventory, purchasing, suppliers, customers and local delivery.", Icon: Store, href: "/auth?next=/retailer", tone: "bg-[#fff0cf]", tag: "Run your store" },
            { title: "Customer", copy: "Discover nearby local marts, everyday essentials, offers and order tracking.", Icon: UsersRound, href: "/customer", tone: "bg-[#fce8f0]", tag: "Shop local" },
            { title: "Supplier / Distributor", copy: "Connect with retailers through wholesale catalogues, bulk deals and purchase orders.", Icon: Truck, href: "/supplier", tone: "bg-[#e4edff]", tag: "Grow your network" },
          ].map(({ title, copy, Icon, href, tone, tag }) => <Link key={title} href={href} className={`group relative overflow-hidden rounded-[24px] border border-black/5 p-6 transition duration-300 hover:-translate-y-1 hover:shadow-xl ${tone}`}><div className="flex items-center justify-between"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/80 text-[#123b78]"><Icon className="h-6 w-6" /></div><span className="rounded-full bg-white/70 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#526176]">{tag}</span></div><h3 className="display-face mt-9 text-2xl text-[#172b4d]">{title}</h3><p className="mt-2 min-h-[52px] text-sm leading-6 text-[#4a5870]">{copy}</p><span className="mt-6 inline-flex items-center gap-2 text-xs font-bold text-[#123b78]">Open workspace <ArrowUpRight className="h-4 w-4 transition group-hover:translate-x-1 group-hover:-translate-y-1" /></span></Link>)}
        </div>
      </section>

      <section id="company-admin" className="container pb-16 sm:pb-20">
        <div className="overflow-hidden rounded-[28px] border border-[#cbdaf0] bg-[linear-gradient(120deg,#eaf2ff,#f4f7ff_65%,#fff1e2)] p-6 sm:p-9">
          <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center"><div className="max-w-2xl"><p className="mono-face text-[11px] font-semibold uppercase tracking-[.18em] text-[#2563eb]">Lokli company team</p><h2 className="display-face mt-3 text-3xl tracking-[-.045em] text-[#172b4d] sm:text-4xl">Company Admin</h2><p className="mt-3 text-sm leading-6 text-[#40516b]">A company-owned control room for platform KPIs, retailer/customer/supplier operations, staff permissions, audit records and disputes.</p><p className="mt-3 text-xs leading-5 text-[#64748b]">Public demo navigation and sample information are separate from protected live administration.</p></div><div className="flex flex-col items-start gap-3 md:items-end"><div className="grid h-14 w-14 place-items-center rounded-2xl bg-[#123b78] text-white"><LockKeyhole className="h-6 w-6" /></div><Link href="/company-admin" className="inline-flex items-center gap-2 rounded-full bg-[#123b78] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1d4ed8]">Open Admin <ArrowUpRight className="h-4 w-4" /></Link></div></div>
        </div>
      </section>

      <section className="bg-[#102f5f] py-16 text-white sm:py-20"><div className="container grid gap-10 lg:grid-cols-[.9fr_1.1fr]"><div><p className="mono-face text-[11px] font-semibold uppercase tracking-[.18em] text-[#a9caff]">Connected intelligence</p><h2 className="display-face mt-4 text-4xl leading-[1.02] tracking-[-.045em] sm:text-5xl">Less friction between every handoff.</h2><p className="mt-5 max-w-md text-sm leading-7 text-[#d9e7fb]">Product, inventory, order, payment, supplier, offer and delivery information can flow through one connected platform—so each team sees the work that matters to them.</p><a href="#roles" className="mt-7 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-[#123b78]">Choose your workspace <ArrowUpRight className="h-4 w-4" /></a></div><div className="grid gap-3 sm:grid-cols-2">{[[Box,"Product & SKU","A shared product language across the network."],[ShoppingBag,"Orders & procurement","From customer demand to retailer and supplier action."],[CircleDollarSign,"Finance & offers","Payments, credit, invoices and incentives."],[Truck,"Delivery & service","Fulfilment updates across connected workspaces."]].map(([Icon,label,detail]) => { const ItemIcon = Icon as LucideIcon; return <div key={label as string} className="rounded-2xl border border-[#86a9dc]/40 bg-white/[.07] p-5"><ItemIcon className="h-5 w-5 text-[#b7d5ff]" /><h3 className="mt-7 font-semibold">{label as string}</h3><p className="mt-2 text-sm leading-6 text-[#d6e5fb]">{detail as string}</p></div>; })}</div></div></section>

      <footer className="border-t border-[#d7e1ef] bg-white py-7"><div className="container flex flex-col justify-between gap-3 text-xs text-[#64748b] sm:flex-row"><span>© 2026 LOKLI. One commerce network.</span><div className="flex gap-5"><Link href="/support" className="hover:text-[#174ea6]">Support</Link><Link href="/company-admin" className="hover:text-[#174ea6]">Company Admin</Link></div><span className="mono-face">MAKE / MOVE / SELL / ENJOY</span></div></footer>
    </div>
  );
}
