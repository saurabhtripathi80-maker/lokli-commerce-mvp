import { NetworkHeader } from "@/components/NetworkHeader";
import { trpc } from "@/lib/trpc";
import type { Product } from "@shared/commerce/types";
import { ArrowUpRight, Loader2, PackageOpen } from "lucide-react";
import { Link } from "wouter";

const fallbackImages: Record<string, string> = {
  "lokli-flow-bottle": "/manus-storage/lokli-flow-bottle_89afd67f.png",
  "lokli-market-tote": "/manus-storage/lokli-market-tote_29972729.png",
};

const previewProducts: Product[] = [
  {
    id: "gid://shopify/Product/15994981679185",
    handle: "lokli-flow-bottle",
    title: "LOKLI Flow Bottle",
    description: "A refillable stainless-steel bottle designed for the daily route.",
    descriptionHtml: "<p>A refillable stainless-steel bottle designed for the daily route.</p>",
    productType: "Hydration",
    vendor: "LOKLI Supply Co.",
    tags: ["daily", "featured", "refillable"],
    images: [{ url: fallbackImages["lokli-flow-bottle"], altText: "LOKLI Flow Bottle" }],
    priceRange: { min: { amount: "28", currencyCode: "INR" }, max: { amount: "28", currencyCode: "INR" } },
    options: [],
    variants: [{ id: "gid://shopify/ProductVariant/60169069854801", title: "Default Title", availableForSale: true, price: { amount: "28", currencyCode: "INR" }, compareAtPrice: null, selectedOptions: [] }],
  },
  {
    id: "gid://shopify/Product/15994981744721",
    handle: "lokli-market-tote",
    title: "LOKLI Market Tote",
    description: "A structured reusable canvas tote for everyday carry.",
    descriptionHtml: "<p>A structured reusable canvas tote for everyday carry.</p>",
    productType: "Everyday Carry",
    vendor: "LOKLI Supply Co.",
    tags: ["daily", "featured", "reusable"],
    images: [{ url: fallbackImages["lokli-market-tote"], altText: "LOKLI Market Tote" }],
    priceRange: { min: { amount: "36", currencyCode: "INR" }, max: { amount: "36", currencyCode: "INR" } },
    options: [],
    variants: [],
  },
];

function money(amount: string, currencyCode: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currencyCode, maximumFractionDigits: 0 }).format(Number(amount));
}

function ProductCard({ product }: { product: Product }) {
  const image = product.images[0]?.url ?? fallbackImages[product.handle];
  return <Link href={`/shop/${product.handle}`} className="group block"><article className="overflow-hidden rounded-[22px] bg-[#f1ede2] transition duration-300 hover:-translate-y-1 hover:shadow-[0_17px_32px_rgba(32,62,49,0.10)]"><div className="relative aspect-[.88] overflow-hidden">{image ? <img src={image} alt={product.images[0]?.altText ?? product.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.035]" /> : <div className="grid h-full place-items-center text-xs text-[#77736a]">LOKLI</div>}<span className="absolute left-3 top-3 rounded-full bg-[#fcfaf2]/90 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[.12em] text-[#46684f]">Network edit</span></div><div className="flex items-end justify-between gap-4 p-4"><div><h2 className="text-sm font-semibold tracking-[-.02em]">{product.title}</h2><p className="mt-1 text-xs text-[#77736a]">{product.productType || "Connected goods"}</p></div><div className="text-right"><p className="text-sm font-semibold">{money(product.priceRange.min.amount, product.priceRange.min.currencyCode)}</p><ArrowUpRight className="ml-auto mt-2 h-4 w-4 text-[#46684f] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /></div></div></article></Link>;
}

export default function Shop() {
  const productsQuery = trpc.commerce.products.list.useQuery({ first: 24 });
  const products = productsQuery.data ?? previewProducts;
  return <div className="min-h-screen bg-[#fbf9f1] pb-24"><NetworkHeader /><main><section className="border-b border-[#ddd6c6] bg-[#e8eee3]"><div className="container py-10 sm:py-14"><p className="mono-face text-[10px] uppercase tracking-[.2em] text-[#5b7661]">Customer app / LOKLI goods</p><div className="mt-4 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between"><div><h1 className="display-face max-w-2xl text-4xl tracking-[-.05em] sm:text-6xl">A few useful things, on a more connected journey.</h1><p className="mt-4 max-w-xl text-base leading-7 text-[#5d655d]">Explore the first collection from the LOKLI network. Your bag and secure checkout are connected as one customer journey.</p></div><Link href="/order-status" className="shrink-0 rounded-full px-4 py-2.5 text-sm font-semibold quiet-button">Track an order</Link></div></div></section><section className="container py-8 sm:py-12"><div className="mb-5 flex items-center justify-between"><p className="text-sm font-medium">The first network edit</p><span className="mono-face text-[10px] uppercase tracking-[.13em] text-[#718076]">{productsQuery.isFetching ? "Syncing catalog" : "Catalog connected"}</span></div>{products.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">{products.map(product => <ProductCard product={product} key={product.id} />)}</div> : <div className="grid min-h-80 place-items-center rounded-[28px] border border-dashed border-[#cfc8b8] text-center"><div><PackageOpen className="mx-auto h-6 w-6 text-[#66806a]" /><h2 className="mt-4 font-semibold">The catalog is getting ready.</h2><p className="mt-2 max-w-sm text-sm leading-6 text-[#77736a]">Once the first connected products are available, they will appear here.</p></div></div>}</section></main><nav className="fixed inset-x-0 bottom-0 z-30 border-t border-[#d9d2c0] bg-[#fffcf5]/95 px-5 py-3 backdrop-blur md:hidden"><div className="mx-auto flex max-w-sm items-center justify-around text-[10px] font-medium text-[#43644c]"><Link href="/">Network</Link><span className="font-semibold text-[#203e31]">Shop</span><Link href="/manufacturer">Partners</Link></div></nav></div>;
}
