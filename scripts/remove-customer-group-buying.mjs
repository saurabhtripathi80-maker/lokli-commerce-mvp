import fs from "node:fs";

const path = "client/src/pages/CustomerHome.tsx";
let source = fs.readFileSync(path, "utf8");
const dataStart = source.indexOf("const groupBuyOpportunities = ");
if (dataStart === -1) throw new Error("Group Buying data was not found");
const dataEnd = source.indexOf(";", dataStart) + 1;
source = source.slice(0, dataStart) + source.slice(dataEnd);
const sectionStart = source.indexOf('<section className="px-4 pt-7 sm:px-7"><div className="flex items-center justify-between"><div><p className="mono-face text-[10px] uppercase tracking-[.16em] text-[#6d816f]">Group buying near you</p>');
if (sectionStart === -1) throw new Error("Group Buying section was not found");
const sectionEnd = source.indexOf("</section>", sectionStart);
if (sectionEnd === -1) throw new Error("Group Buying section end was not found");
source = source.slice(0, sectionStart) + source.slice(sectionEnd + "</section>".length);
fs.writeFileSync(path, source);
console.log("Removed Customer Group Buying data and section.");
