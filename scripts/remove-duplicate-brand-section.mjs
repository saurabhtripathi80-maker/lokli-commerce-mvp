import fs from "node:fs";
const path = "client/src/pages/CustomerHome.tsx";
const source = fs.readFileSync(path, "utf8");
const start = source.indexOf('<section className="px-4 pt-7 sm:px-7"><div className="flex items-center justify-between"><div><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">Discover local brands');
const end = source.indexOf('<section className="px-4 pt-7 sm:px-7"><div className="flex items-end justify-between"><div><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">Quick add', start);
if (start < 0 || end < 0) throw new Error("Duplicate brand section markers not found");
fs.writeFileSync(path, source.slice(0, start) + source.slice(end));
