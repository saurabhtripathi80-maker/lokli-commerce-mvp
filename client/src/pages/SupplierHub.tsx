import { ArrowLeft, Boxes, ClipboardList, Package, Store, Truck } from "lucide-react";
import { Link } from "wouter";

const setupAreas = [
  { icon: Boxes, title: "Product catalogue", detail: "Choose Lokli master products or submit your own brand and local products." },
  { icon: Store, title: "Retailer connections", detail: "Connect with marts and agree retailer-specific prices, MOQ, delivery, and payment terms." },
  { icon: ClipboardList, title: "Purchase orders", detail: "Review retailer POs and confirm, reject, or propose changes." },
  { icon: Truck, title: "Dispatch & payments", detail: "Track dispatch, delivery confirmation, invoices, and outstanding payments." },
];

export default function SupplierHub() {
  return <main className="min-h-screen bg-[#f7f8f5] px-4 py-8 text-[#203e31] sm:px-8">
    <div className="mx-auto max-w-5xl">
      <Link href="/access" className="inline-flex items-center gap-2 text-sm text-[#617267] hover:text-[#203e31]"><ArrowLeft className="h-4 w-4" /> Back to workspaces</Link>
      <header className="mt-8 rounded-3xl bg-[#203e31] p-7 text-white sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-[#b9d1bf]">LOKLI Business / Supplier</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Supplier workspace</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[#d7e3d8]">Your supplier workspace foundation is in place. The operational flows are being connected in stages; this screen does not yet process live orders or payments.</p>
        <span className="mt-6 inline-flex rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-[#e3eee4]">Foundation stage · Setup in progress</span>
      </header>
      <section className="mt-8 grid gap-4 sm:grid-cols-2">
        {setupAreas.map(({ icon: Icon, title, detail }) => <article key={title} className="rounded-2xl border border-[#e1e7df] bg-white p-6">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8f0e8] text-[#315d43]"><Icon className="h-5 w-5" /></span>
          <h2 className="mt-5 text-lg font-semibold">{title}</h2>
          <p className="mt-2 text-sm leading-6 text-[#657168]">{detail}</p>
        </article>)}
      </section>
    </div>
  </main>;
}
