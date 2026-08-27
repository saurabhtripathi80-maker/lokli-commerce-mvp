import fs from "node:fs";

const path = "client/src/pages/CustomerHome.tsx";
let source = fs.readFileSync(path, "utf8");
const sectionStart = source.indexOf('<section className="px-4 pt-7 sm:px-7"><div className="rounded-[24px] bg-[#1e4938] p-5 text-[#f9faef] sm:p-6">');
if (sectionStart === -1) throw new Error("Customer Group Buying banner was not found");
const sectionEnd = source.indexOf("</section>", sectionStart);
if (sectionEnd === -1) throw new Error("Customer Group Buying banner end was not found");
source = source.slice(0, sectionStart) + source.slice(sectionEnd + "</section>".length);
source = source.replace(", Ticket", "");
fs.writeFileSync(path, source);
console.log("Removed remaining Customer Group Buying banner and unused Ticket import.");
