import fs from "node:fs";

const path = "client/src/pages/CustomerHome.tsx";
let source = fs.readFileSync(path, "utf8");

const itemMarker = "  const itemCount = Object.values(quantities).reduce((total, count) => total + count, 0);";
if (!source.includes(itemMarker)) throw new Error("Customer item-count marker was not found");
source = source.replace(itemMarker, '  const reorderProducts = useMemo(() => [...favorites, ...recentlyViewed].filter((id, index, list) => list.indexOf(id) === index).map(id => demoProducts.find(product => product.id === id)).filter((product): product is DemoProduct => Boolean(product)).slice(0, 8), [favorites, recentlyViewed]);\n' + itemMarker);

const categoryStart = source.indexOf('<section className="px-4 pt-6 sm:px-7">');
if (categoryStart === -1) throw new Error("Customer category section was not found");
const categoryEnd = source.indexOf("</section>", categoryStart);
if (categoryEnd === -1) throw new Error("Customer category section end was not found");
const reorderSection = '<section className="px-4 pt-7 sm:px-7"><div className="flex items-center justify-between"><div><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">Quick reorder</p><h2 className="mt-1 text-lg font-semibold tracking-[-.03em]">Daily essentials, ready to repeat.</h2></div><span className="text-xs text-[#77736a]">{reorderProducts.length ? `${reorderProducts.length} saved essentials` : "Build your list"}</span></div><p className="mt-2 text-xs text-[#68756b]">Built from your favorites and recent product views, so your regular basket stays close.</p>{reorderProducts.length ? <div className="mt-4 flex gap-3 overflow-x-auto pb-1">{reorderProducts.map(product => <article key={product.id} className="min-w-[210px] rounded-2xl border border-[#dce6d7] bg-[#f5f9f1] p-3"><div className={"grid h-24 place-items-center rounded-xl text-3xl " + product.tone}>{product.glyph}</div><p className="mt-3 truncate text-xs font-semibold">{product.name}</p><p className="mt-1 text-[10px] text-[#68756b]">{product.brand} · {product.pack}</p><div className="mt-3 flex items-center justify-between gap-2"><span className="text-sm font-bold text-[#315e45]">{currency(product.price)}</span><button onClick={() => { update(product.id, 1); toast(product.name + " added to your quick reorder basket."); }} className="rounded-lg border border-[#9eb7a0] bg-white px-2.5 py-1.5 text-[10px] font-bold text-[#315e45]">ADD AGAIN</button></div></article>)}</div> : <div className="mt-4 flex flex-col items-start gap-3 rounded-2xl border border-dashed border-[#c8d7c4] bg-[#f7fbf3] p-4 sm:flex-row sm:items-center sm:justify-between"><p className="max-w-xl text-xs leading-5 text-[#637067]">Save a favorite or open a product comparison to build your private Quick Reorder list.</p><button onClick={() => document.getElementById("quick-add")?.scrollIntoView({ behavior: "smooth" })} className="rounded-lg border border-[#9eb7a0] bg-white px-3 py-2 text-[10px] font-bold text-[#315e45]">Browse daily essentials</button></div>}</section>';
source = source.slice(0, categoryEnd + "</section>".length) + reorderSection + source.slice(categoryEnd + "</section>".length);

const favoritesStart = source.indexOf('<section className="px-4 pt-7 sm:px-7"><div className="flex items-center justify-between"><div><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">Favorites</p>');
if (favoritesStart === -1) throw new Error("Legacy Favorites section was not found");
const favoritesEnd = source.indexOf("</section>", favoritesStart);
if (favoritesEnd === -1) throw new Error("Legacy Favorites section end was not found");
source = source.slice(0, favoritesStart) + source.slice(favoritesEnd + "</section>".length);

const quickAddStart = '<section className="px-4 pt-7 sm:px-7"><div className="flex items-end justify-between"><div><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">Quick add';
if (!source.includes(quickAddStart)) throw new Error("Quick add section was not found");
source = source.replace(quickAddStart, '<section id="quick-add" className="px-4 pt-7 sm:px-7"><div className="flex items-end justify-between"><div><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">Quick add');

fs.writeFileSync(path, source);
console.log("Added Customer Quick Reorder carousel and removed the duplicate Favorites section.");
