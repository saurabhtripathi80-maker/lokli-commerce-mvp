import fs from "node:fs";

const path = "/home/ubuntu/lokli-commerce-mvp/client/src/pages/RetailerHub.tsx";
const source = fs.readFileSync(path, "utf8");
const replacement = String.raw`function BrandDiscoveryView() {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("All");
  const [category, setCategory] = useState("All");
  const [packSize, setPackSize] = useState("All");
  const [sortBy, setSortBy] = useState("name-asc");
  const [selected, setSelected] = useState<Record<string, string[]>>({});

  const catalogProducts = useMemo(() => brandDirectory.flatMap(brand => brand.productIds.map(productId => demoProducts.find(item => item.id === productId)).filter(Boolean)), []);
  const categories = useMemo(() => ["All", ...Array.from(new Set(catalogProducts.map(product => product!.category))).sort()], [catalogProducts]);
  const packSizes = useMemo(() => ["All", ...Array.from(new Set(catalogProducts.map(product => product!.pack))).sort()], [catalogProducts]);
  const matchesSearch = (product: typeof demoProducts[number]) => `\${product.name} \${product.brand} \${product.pack} \${product.category}`.toLowerCase().includes(query.toLowerCase());
  const sortProducts = (products: typeof demoProducts[number][]) => [...products].sort((a, b) => sortBy === "price-low" ? a.price - b.price : sortBy === "price-high" ? b.price - a.price : sortBy === "pack" ? a.pack.localeCompare(b.pack) : a.name.localeCompare(b.name));
  const visible = brandDirectory.filter(brand => (type === "All" || brand.type === type) && `\${brand.name} \${brand.city} \${brand.story} \${brand.qualityStandard}`.toLowerCase().includes(query.toLowerCase()));
  const toggleSku = (brandId: string, productId: string) => setSelected(current => { const next = new Set(current[brandId] ?? []); next.has(productId) ? next.delete(productId) : next.add(productId); return { ...current, [brandId]: Array.from(next) }; });
  const addSelected = (brand: typeof brandDirectory[number], productIds: string[]) => { if (!productIds.length) return; toast.success(`\${productIds.length} SKU\${productIds.length === 1 ? "" : "s"} from \${brand.name} added to the retailer assortment draft.`); setSelected(current => ({ ...current, [brand.id]: [] })); };

  return <div>
    <RetailerPageHeading eyebrow="Brand discovery" title="Find the brands customers will ask for next." description="Search emerging and established brands, then filter their published assortment before adding it to your store mix." />
    <div className="mt-6 grid gap-3 rounded-2xl border border-[#dbe0d7] bg-[#fbfcf8] p-4 sm:grid-cols-2 lg:grid-cols-4">
      <label className="flex items-center gap-3 rounded-xl border border-[#d7ddd3] bg-white px-3 py-2.5 sm:col-span-2"><Search className="h-4 w-4 text-[#748178]" /><input aria-label="Search brands and SKUs" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search brand, SKU, category, or pack size" className="w-full bg-transparent text-sm outline-none" /></label>
      <select aria-label="Filter brand type" value={type} onChange={event => setType(event.target.value)} className="rounded-xl border border-[#d7ddd3] bg-white px-3 py-2.5 text-sm outline-none"><option>All</option><option>MSME</option><option>Emerging</option><option>Neutral</option><option>Established</option></select>
      <select aria-label="Filter SKU category" value={category} onChange={event => setCategory(event.target.value)} className="rounded-xl border border-[#d7ddd3] bg-white px-3 py-2.5 text-sm outline-none">{categories.map(item => <option key={item} value={item}>{item === "All" ? "All categories" : item}</option>)}</select>
      <select aria-label="Filter SKU pack size" value={packSize} onChange={event => setPackSize(event.target.value)} className="rounded-xl border border-[#d7ddd3] bg-white px-3 py-2.5 text-sm outline-none">{packSizes.map(item => <option key={item} value={item}>{item === "All" ? "All pack sizes" : item}</option>)}</select>
      <select aria-label="Sort SKUs" value={sortBy} onChange={event => setSortBy(event.target.value)} className="rounded-xl border border-[#d7ddd3] bg-white px-3 py-2.5 text-sm outline-none"><option value="name-asc">Sort: Name A–Z</option><option value="price-low">Sort: Price low to high</option><option value="price-high">Sort: Price high to low</option><option value="pack">Sort: Pack size</option></select>
    </div>
    <div className="mt-5 grid gap-4 md:grid-cols-2">{visible.map(brand => {
      const products = sortProducts(brand.productIds.map(productId => demoProducts.find(item => item.id === productId)).filter((product): product is typeof demoProducts[number] => Boolean(product)).filter(product => (category === "All" || product.category === category) && (packSize === "All" || product.pack === packSize) && matchesSearch(product)));
      const selectedForBrand = selected[brand.id] ?? [];
      return <article className="rounded-[24px] border border-[#d9ded8] bg-[#fbfcf9] p-5" key={brand.id}>
        <div className="flex items-start justify-between gap-3"><div><span className={\`grid h-11 w-11 place-items-center rounded-xl text-lg \${brand.tone}\`}>✦</span><h3 className="mt-4 text-xl font-semibold">{brand.name}</h3><p className="mt-1 text-xs text-[#6e786f]">{brand.type} · {brand.city}</p></div><span className="rounded-full bg-[#e4efe1] px-2.5 py-1 text-[10px] font-semibold text-[#315e45]">{brand.qualityStandard.split(" · ")[0]}</span></div>
        <p className="mt-4 text-sm leading-6 text-[#5f6f62]">{brand.story}</p><div className="mt-4 rounded-xl bg-[#eef5eb] p-3"><p className="text-[10px] uppercase tracking-[.13em] text-[#648069]">Quality standard</p><p className="mt-1 text-xs font-semibold text-[#315e45]">{brand.qualityStandard}</p></div>
        <div className="mt-4 flex items-center justify-between gap-3"><div><p className="text-[10px] uppercase tracking-[.13em] text-[#648069]">Published SKUs</p><p className="mt-1 text-xs text-[#748178]">{products.length} matching this view</p></div><button type="button" disabled={!selectedForBrand.length} onClick={() => addSelected(brand, selectedForBrand)} className="rounded-full bg-[#1d4837] px-3 py-2 text-[10px] font-semibold text-white transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40">Bulk add {selectedForBrand.length ? `(\${selectedForBrand.length})` : "selected"}</button></div>
        <div className="mt-3 space-y-2">{products.map(product => { const imageUrl = (product as typeof product & { imageUrl?: string }).imageUrl; const isSelected = selectedForBrand.includes(product.id); return <div key={product.id} className={\`group relative flex items-center gap-3 rounded-xl border p-2.5 transition duration-200 hover:-translate-y-0.5 hover:border-[#9bb99f] hover:bg-white hover:shadow-[0_12px_26px_rgba(42,75,54,.12)] \${isSelected ? "border-[#6e9d7b] bg-[#f1f8ef]" : "border-transparent bg-white/75"}\`}>
          <input type="checkbox" aria-label={\`Select \${product.name}\`} checked={isSelected} onChange={() => toggleSku(brand.id, product.id)} className="h-4 w-4 accent-[#1d4837]" />
          <div className={\`relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg \${product.tone}\`}>{imageUrl ? <img src={imageUrl} alt="" loading="lazy" className="h-full w-full object-cover transition duration-200 group-hover:scale-110" /> : <span className="text-lg">{product.glyph}</span>}<div className="pointer-events-none absolute left-0 top-full z-20 mt-2 hidden w-64 -translate-y-1 rounded-2xl border border-[#d9ded8] bg-[#fffef9] p-3 text-left opacity-0 shadow-[0_16px_34px_rgba(32,62,49,.18)] transition duration-200 group-hover:block group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:block group-focus-within:translate-y-0 group-focus-within:opacity-100"><div className={\`grid h-28 place-items-center overflow-hidden rounded-xl \${product.tone}\`}>{imageUrl ? <img src={imageUrl} alt={product.name} className="h-full w-full object-cover" /> : <span className="text-4xl">{product.glyph}</span>}</div><p className="mt-2 text-xs font-semibold text-[#203e31]">{product.name}</p><p className="mt-1 text-[10px] text-[#748178]">{product.category} · {product.pack} · {product.stock}</p><p className="mt-1 text-xs font-semibold text-[#315e45]">₹{product.price} retailer price · MRP ₹{product.mrp}</p></div></div>
          <button type="button" aria-label={\`Preview details for \${product.name}\`} className="min-w-0 flex-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#6e9d7b] focus-visible:ring-offset-2"><p className="truncate text-xs font-semibold text-[#203e31]">{product.name}</p><p className="mt-1 truncate text-[10px] text-[#748178]">SKU {product.id} · {product.category} · {product.pack}</p></button><span className="shrink-0 text-xs font-semibold text-[#315e45]">₹{product.price}</span>
        </div>; })}</div>
        {!products.length ? <div className="mt-3 rounded-xl border border-dashed border-[#cddcc9] bg-white/60 p-3 text-xs text-[#748178]">No SKUs match the current category, pack-size, or search filters.</div> : null}
      </article>;
    })}</div>{!visible.length ? <div className={\`\${panel} mt-5 text-center text-sm text-[#747c74]\`}>No brands match this discovery filter.</div> : null}
  </div>;
}
function SuppliersView`;
const next = source.replace(/function BrandDiscoveryView\(\) \{[\s\S]*?\nfunction SuppliersView/, replacement);
if (next === source) throw new Error("BrandDiscoveryView replacement target not found");
fs.writeFileSync(path, next);
