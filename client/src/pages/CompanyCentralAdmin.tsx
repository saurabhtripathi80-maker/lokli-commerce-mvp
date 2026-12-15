import React from "react";
import { Link } from "wouter";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { LokliMark } from "@/components/LokliMark";

/**
 * Temporary neutral landing page while the Company Admin workspace is rebuilt.
 * Intentionally contains no login, signup, bootstrap identity, grant, or legacy
 * dashboard behavior. The replacement authorization model will be introduced
 * only after its owner identity and access lifecycle are agreed and tested.
 */
export default function CompanyCentralAdmin() {
  return (
    <main className="min-h-screen bg-[#f7f8f2] px-4 py-8 text-[#203e31] sm:px-8">
      <div className="mx-auto max-w-3xl">
        <header className="flex items-center justify-between">
          <LokliMark />
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-[#617267]">
            <ArrowLeft className="h-4 w-4" /> Home
          </Link>
        </header>
        <section className="mt-16 rounded-3xl border border-[#dce3d8] bg-white p-7 shadow-sm sm:p-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e8efe5] text-[#315e45]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <p className="mono-face mt-7 text-[10px] uppercase tracking-[.18em] text-[#66806a]">
            Lokli company workspace
          </p>
          <h1 className="display-face mt-2 text-4xl tracking-[-.05em] sm:text-5xl">
            Admin is being rebuilt
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-[#657067]">
            The previous Admin setup has been retired from this preview. A new company-owned
            control centre will be introduced separately after its secure owner access,
            permissions, and recovery process are finalized.
          </p>
          <p className="mt-6 rounded-xl bg-[#f7f8f2] p-4 text-sm leading-6 text-[#617267]">
            Admin sign-in and sign-up are temporarily unavailable. Customer, Retailer,
            and Supplier workspaces continue to use their existing sign-in flows.
          </p>
        </section>
      </div>
    </main>
  );
}
