import React, { useEffect, useState } from "react";
import {
  ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, Box, Building2, CheckCircle2,
  CircleDollarSign, Clock3, Headphones, HeartHandshake, LockKeyhole, MapPin,
  PackageCheck, ShoppingBag, Sparkles, Store, Truck, UsersRound, Wallet,
  type LucideIcon,
} from "lucide-react";
import { Link } from "wouter";
import { LokliMark } from "@/components/LokliMark";

type StorySlide = {
  eyebrow: string;
  title: string;
  body: string;
  metric: string;
  metricLabel: string;
  icon: LucideIcon;
  accent: string;
};

function InfoSlider({ id, eyebrow, heading, intro, slides }: {
  id: string;
  eyebrow: string;
  heading: string;
  intro: string;
  slides: StorySlide[];
}) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setActive((current) => (current + 1) % slides.length), 5600);
    return () => window.clearInterval(timer);
  }, [slides.length]);
  const slide = slides[active];
  const Icon = slide.icon;
  const move = (direction: number) => setActive((current) => (current + direction + slides.length) % slides.length);

  return (
    <section id={id} className="container py-14 sm:py-20">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <p className="mono-face text-[11px] font-semibold uppercase tracking-[.18em] text-[#2563eb]">{eyebrow}</p>
          <h2 className="display-face mt-3 text-3xl tracking-[-.045em] text-[#111827] sm:text-4xl">{heading}</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-[#526176]">{intro}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="mr-2 text-xs font-semibold tabular-nums text-[#64748b]">{String(active + 1).padStart(2, "0")} / {String(slides.length).padStart(2, "0")}</span>
          <button type="button" onClick={() => move(-1)} aria-label={`Previous ${heading} slide`} className="grid h-10 w-10 place-items-center rounded-full border border-[#cbd8e9] bg-white text-[#123b78] transition hover:bg-[#eaf2ff]"><ArrowLeft className="h-4 w-4" /></button>
          <button type="button" onClick={() => move(1)} aria-label={`Next ${heading} slide`} className="grid h-10 w-10 place-items-center rounded-full bg-[#123b78] text-white transition hover:bg-[#1d4ed8]"><ArrowRight className="h-4 w-4" /></button>
        </div>
      </div>
      <div className={`relative mt-7 overflow-hidden rounded-[28px] border border-[#d7e1ef] ${slide.accent}`}>
        <div className="grid min-h-[270px] gap-7 p-6 sm:p-9 md:grid-cols-[1fr_220px] md:items-center">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/75 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[.12em] text-[#24436f]"><Icon className="h-3.5 w-3.5" /> {slide.eyebrow}</div>
            <h3 className="display-face mt-5 text-3xl leading-tight tracking-[-.04em] text-[#111827] sm:text-4xl">{slide.title}</h3>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[#40516b]">{slide.body}</p>
          </div>
          <div className="flex flex-row items-center gap-4 rounded-2xl border border-white/80 bg-white/75 p-5 md:flex-col md:items-start">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#123b78] text-white"><Icon className="h-6 w-6" /></div>
            <div><p className="display-face text-3xl font-semibold tracking-tight text-[#123b78]">{slide.metric}</p><p className="mt-1 text-xs leading-5 text-[#526176]">{slide.metricLabel}</p></div>
          </div>
        </div>
      </div>
      <div className="mt-4 flex justify-center gap-2" aria-label={`${heading} slide navigation`}>
        {slides.map((item, index) => <button key={item.title} type="button" aria-label={`Show slide ${index + 1}`} aria-current={index === active ? "true" : undefined} onClick={() => setActive(index)} className={`h-2 rounded-full transition-all ${index === active ? "w-8 bg-[#174ea6]" : "w-2 bg-[#cbd5e1] hover:bg-[#93a9c7]"}`} />)}
      </div>
    </section>
  );
}

const benefitSlides: StorySlide[] = [
  { eyebrow: "Retailer growth", title: "Apni dukaan ko digital reach dein.", body: "Products, stock, orders aur customer demand ko ek connected workspace mein manage karne ka platform.", metric: "One view", metricLabel: "Inventory, orders aur daily store work", icon: Store, accent: "bg-[#eaf2ff]" },
  { eyebrow: "Better sourcing", title: "Suppliers se smarter connection.", body: "Purchase orders, supplier offers aur bulk buying ko ek jagah laakar sourcing ko zyada organised banayein.", metric: "Connected", metricLabel: "Retailer aur supplier workflows", icon: Truck, accent: "bg-[#e8f7f1]" },
  { eyebrow: "Local discovery", title: "Nearby customers tak pahunchiye.", body: "Local customers ko nearby stores, product availability aur relevant offers discover karne mein madad mile.", metric: "Local first", metricLabel: "Neighbourhood commerce experience", icon: UsersRound, accent: "bg-[#fff1df]" },
];

const supportSlides: StorySlide[] = [
  { eyebrow: "Guided onboarding", title: "Setup ke har step par company support.", body: "Retailer, supplier aur business teams ke liye onboarding guidance aur platform help ko accessible banane ka vision.", metric: "Guided", metricLabel: "A clearer start for every partner", icon: HeartHandshake, accent: "bg-[#eaf2ff]" },
  { eyebrow: "Help when needed", title: "Questions ke liye ek clear support route.", body: "Platform Support Center se help topics aur support information tak seedha pahunchne ka simple experience.", metric: "One place", metricLabel: "Support information and help access", icon: Headphones, accent: "bg-[#f2edff]" },
  { eyebrow: "Trust & clarity", title: "Processes ko transparent rakhein.", body: "Clear order status, documented actions aur understandable workflows se partners ko better visibility dene ka focus.", metric: "Clear steps", metricLabel: "More visibility across daily operations", icon: BadgeCheck, accent: "bg-[#e8f7f1]" },
];

const transformationSlides: StorySlide[] = [
  { eyebrow: "Digital dukaan", title: "Traditional local retail ko digital tools.", body: "Aaj ki neighbourhood dukaan ki familiarity ko catalogue, inventory aur order-management tools ke saath jodna.", metric: "Digitise", metricLabel: "Everyday store workflows", icon: Building2, accent: "bg-[#eaf2ff]" },
  { eyebrow: "Stronger network", title: "Retailer, supplier aur customer ek network mein.", body: "Demand aur supply ke beech handoffs ko visible banakar local commerce ko zyada coordinated banana.", metric: "Connect", metricLabel: "The local retail ecosystem", icon: PackageCheck, accent: "bg-[#fff1df]" },
  { eyebrow: "Future-ready", title: "Indian local marts ke liye scalable foundation.", body: "Simple daily operations se shuru karke better discovery, fulfilment aur business insights ki taraf badhein.", metric: "Evolve", metricLabel: "A practical path to modern retail", icon: Sparkles, accent: "bg-[#f2edff]" },
];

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

      <InfoSlider id="benefits" eyebrow="Why join LOKLI" heading="Local commerce, with more possibilities." intro="A connected platform designed to make everyday retail workflows easier to discover, manage and coordinate." slides={benefitSlides} />
      <div className="border-y border-[#e0e8f3] bg-white"><InfoSlider id="support" eyebrow="Support by the company" heading="You have a support path at every step." intro="LOKLI aims to make onboarding, platform guidance and help access clear for every participating business." slides={supportSlides} /></div>
      <InfoSlider id="transformation" eyebrow="Transforming Indian local retail" heading="A stronger digital foundation for every local mart." intro="Keep the neighbourhood trust people already value—add connected tools that help local retail evolve." slides={transformationSlides} />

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
