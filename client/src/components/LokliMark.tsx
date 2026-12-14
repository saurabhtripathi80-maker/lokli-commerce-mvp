import React from "react";
import { Link } from "wouter";

export function LokliMark({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link href="/" className={`inline-flex items-center gap-2.5 ${inverse ? "text-[#fbf8ee]" : "text-[#203e31]"}`} aria-label="LOKLI home">
      <span className={`grid h-8 w-8 place-items-center rounded-[11px] border ${inverse ? "border-[#fbf8ee]/35 bg-[#fbf8ee]/10" : "border-[#203e31]/25 bg-[#f8f4e9]"}`}>
        <span className="h-2.5 w-2.5 rounded-full bg-current" />
      </span>
      <span className="text-[15px] font-bold tracking-[-0.06em]">LOKLI</span>
    </Link>
  );
}
