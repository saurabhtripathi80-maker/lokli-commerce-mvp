import React from "react";
import {
  ArrowUpRight, Box, Building2, CheckCircle2, CircleDollarSign, Clock3, Headphones,
  LockKeyhole, MapPin, PackageCheck, ShoppingBag, Sparkles, Store, Truck,
  UsersRound, Wallet,
} from "lucide-react";
import { Link } from "wouter";
import type { LucideIcon } from "lucide-react";
import { LokliMark } from "@/components/LokliMark";

function EcosystemShowcase() {
  const stories = [
    {
      eyebrow: "FOR LOCAL RETAILERS",
      title: "Your neighbourhood store has a bigger story.",
      copy: "Bring everyday store work into one place—from products and stock to orders, customers and suppliers.",
      image: "https://commons.wikimedia.org/wiki/Special:FilePath/Kirana_shop.jpg?width=1200",
      alt: "Traditional Indian kirana shop in Vasai, Mumbai, with colourful shelves and everyday goods.",
      position: "object-center",
      accent: "bg-[#c8f169] text-[#142d17]",
    },
    {
      eyebrow: "FOR SUPPLY PARTNERS",
      title: "Make every market connection count.",
      copy: "Help retailers discover products, compare supply options and coordinate purchasing with more clarity.",
      image: "https://commons.wikimedia.org/wiki/Special:FilePath/Grocery_market_in_Jamshedpur_1_(24).jpg?width=1200",
      alt: "A busy grocery market in Jamshedpur, India.",
      position: "object-center",
      accent: "bg-[#a9ccff] text-[#122d52]",
    },
    {
      eyebrow: "FOR LOCAL COMMUNITIES",
      title: "Keep more everyday shopping close to home.",
      copy: "Make it easier for customers to discover neighbourhood stores, daily essentials and local offers.",
      image: "https://commons.wikimedia.org/wiki/Special:FilePath/Inside_of_a_grocery_store_in_West_Bengal.jpg?width=1200",
      alt: "Inside a grocery store in West Bengal, India.",
      position: "object-center",
      accent: "bg-[#ffc38e] text-[#55280d]",
    },
  ];
  return (
    <section id="transformation" className="relative overflow-hidden bg-[#07172e] py-20 text-white sm:py-28">
      <div className="pointer-events-none absolute -left-40 top-20 h-96 w-96 rounded-full bg-[#2563eb]/25 blur-[110px]" />
      <div className="pointer-events-none absolute -right-32 bottom-0 h-96 w-96 rounded-full bg-[#b8ed58]/15 blur-[110px]" />
      <div className="container relative">
        <div className="flex flex-col justify-between gap-7 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[.07] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-[#c7e5ff]"><Sparkles className="h-3.5 w-3.5 text-[#bef264]" /> Made for India's local markets</div>
            <h2 className="display-face mt-6 text-4xl leading-[.98] tracking-[-.055em] sm:text-5xl lg:text-[66px]">Real shops. Real people.<br /><span className="text-[#bef264]">A stronger local network.</span></h2>
          </div>
          <p className="max-w-md text-sm leading-7 text-[#c2d1e5] sm:text-base">From the familiar kirana around the corner to the busy wholesale market—LOKLI is being built around the people and businesses that keep neighbourhood commerce moving.</p>
        </div>

        <div className="mt-12 grid gap-4 lg:grid-cols-[1.18fr_.82fr]">
          <article className="group relative min-h-[390px] overflow-hidden rounded-[28px] border border-white/10 bg-[#132b49] sm:min-h-[510px]">
            <img src="https://images.unsplash.com/photo-1747649970821-5d8a4724ede3?auto=format&fit=crop&fm=jpg&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDE0fHx8ZW58MHx8fHx8&ixlib=rb-4.1.0&q=85&w=2400" alt="A real independent neighbourhood kirana shop in Kamshet, Maharashtra, with its shopkeeper and shelves of everyday groceries." loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.035]" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#061326]/95 via-[#061326]/20 to-transparent" />
            <div className="absolute left-5 top-5 rounded-full border border-white/25 bg-black/25 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.16em] text-white backdrop-blur-md">The heart of local commerce</div>
            <div className="absolute inset-x-0 bottom-0 p-6 sm:p-9">
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#c8f169]">India's neighbourhood advantage</p>
              <h3 className="display-face mt-3 max-w-xl text-3xl leading-tight tracking-[-.04em] sm:text-5xl">Every local store has a place in the bigger picture.</h3>
              <p className="mt-3 max-w-lg text-sm leading-6 text-white/80">A photo-led look at the markets, shopkeepers and communities that inspire LOKLI.</p>
            </div>
          </article>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <article className="group relative min-h-[188px] overflow-hidden rounded-[26px] border border-white/10 bg-[#132b49] sm:min-h-[245px]">
              <img src="https://commons.wikimedia.org/wiki/Special:FilePath/Kirana_shop.jpg?width=1200" alt="Colourful shelves inside an Indian kirana shop." loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#061326]/90 via-[#061326]/10 to-transparent" />
              <div className="absolute bottom-0 p-5"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#c8f169]">Local retailers</p><h3 className="display-face mt-1 text-2xl">Built around your dukaan.</h3></div>
            </article>
            <article className="group relative min-h-[188px] overflow-hidden rounded-[26px] border border-white/10 bg-[#132b49] sm:min-h-[245px]">
              <img src="https://commons.wikimedia.org/wiki/Special:FilePath/Grocery_market_in_Jamshedpur_1_(24).jpg?width=1200" alt="Colourful grocery market in Jamshedpur, India." loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#061326]/90 via-[#061326]/10 to-transparent" />
              <div className="absolute bottom-0 p-5"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#a9ccff]">Supply network</p><h3 className="display-face mt-1 text-2xl">Closer market connections.</h3></div>
            </article>
          </div>
        </div>

        <div className="mt-16 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><p className="mono-face text-[10px] font-bold uppercase tracking-[.2em] text-[#bef264]">One platform. Three perspectives.</p><h3 className="display-face mt-3 text-3xl tracking-[-.045em] sm:text-4xl">A better way to move local commerce forward.</h3></div>
          <p className="max-w-sm text-sm leading-6 text-[#aebfd5]">Practical digital tools, useful connections and a support experience designed for the realities of local retail.</p>
        </div>
        <div className="mt-7 grid gap-3 md:grid-cols-3">
          {stories.map((story, index) => <article key={story.eyebrow} className="group overflow-hidden rounded-[24px] border border-white/10 bg-white/[.055] transition duration-300 hover:-translate-y-1 hover:bg-white/[.09]">
            <div className="relative h-48 overflow-hidden sm:h-52"><img src={story.image} alt={story.alt} loading="lazy" className={`h-full w-full object-cover transition duration-700 group-hover:scale-105 ${story.position}`} /><span className={`absolute left-4 top-4 rounded-full px-3 py-1.5 text-[9px] font-black tracking-[.13em] ${story.accent}`}>{story.eyebrow}</span></div>
            <div className="p-5 sm:p-6"><span className="text-[10px] font-bold tracking-[.16em] text-[#91a9c8]">0{index + 1} / LOKLI IN ACTION</span><h4 className="display-face mt-3 text-2xl leading-tight tracking-[-.035em]">{story.title}</h4><p className="mt-3 text-sm leading-6 text-[#b7c8de]">{story.copy}</p></div>
          </article>)}
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-[10px] leading-5 text-[#8fa8c8]">
          <span>Illustrative market photography • Not LOKLI partner or customer endorsements</span>
          <span>Photo credits: <a className="underline decoration-white/30 underline-offset-2 hover:text-white" href="https://unsplash.com/photos/a-store-front-with-many-items-on-display-bAKYjjvAQIE" target="_blank" rel="noreferrer">Zoshua Colah (Unsplash)</a>, <a className="underline decoration-white/30 underline-offset-2 hover:text-white" href="https://commons.wikimedia.org/wiki/File:Kirana_shop.jpg" target="_blank" rel="noreferrer">Renzilde</a>, <a className="underline decoration-white/30 underline-offset-2 hover:text-white" href="https://commons.wikimedia.org/wiki/File:Grocery_market_in_Jamshedpur_1_(24).jpg" target="_blank" rel="noreferrer">Jamshedpur market photographer</a>, <a className="underline decoration-white/30 underline-offset-2 hover:text-white" href="https://commons.wikimedia.org/wiki/File:Inside_of_a_grocery_store_in_West_Bengal.jpg" target="_blank" rel="noreferrer">Billjones94</a> • CC BY-SA</span>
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
