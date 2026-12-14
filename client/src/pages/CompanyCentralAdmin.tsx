import React from "react";
import { Link } from "wouter";
import { ArrowLeft, LockKeyhole, ShieldCheck } from "lucide-react";
import { LokliMark } from "@/components/LokliMark";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";

export default function CompanyCentralAdmin() {
  const { configured, loading, user } = useSupabaseAuth();

  return (
    <main className="min-h-screen bg-[#f7f8f2] px-4 py-8 text-[#203e31] sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="flex items-center justify-between">
          <LokliMark />
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-[#617267]">
            <ArrowLeft className="h-4 w-4" /> Home
          </Link>
        </header>
        <section className="mt-16 rounded-[28px] border border-[#dce3d8] bg-white p-7 shadow-sm sm:p-10">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e8efe5] text-[#315e45]">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <p className="mono-face mt-7 text-[10px] uppercase tracking-[.18em] text-[#66806a]">Lokli company workspace</p>
          <h1 className="display-face mt-3 text-4xl tracking-[-.05em] sm:text-5xl">Central Admin</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-[#657067]">
            The company-owned control centre for platform KPIs, participant governance, disputes, module permissions, operations and audit.
          </p>
          <div className="mt-8 rounded-2xl border border-[#eadfc8] bg-[#fbf7ed] p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#775c28]">
              <LockKeyhole className="h-4 w-4" /> Secure company access is not provisioned yet
            </div>
            <p className="mt-2 text-sm leading-6 text-[#746b5a]">
              {loading
                ? "Checking the account session…"
                : !configured
                  ? "Supabase sign-in is not configured in this deployment."
                  : user
                    ? "You are signed in to Lokli, but a normal account is not a Company Admin grant. Access remains blocked until the company-owner verification and private server-side authorization setup is complete."
                    : "Sign-in alone does not grant Company Admin permissions. Access will be enabled only after the company-owner verification and private server-side authorization setup is complete."}
            </p>
            {!loading && !user && configured && (
              <Link href="/auth?next=/company-admin" className="mt-5 inline-flex rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white">
                Sign in to Lokli
              </Link>
            )}
          </div>
          <p className="mt-6 text-xs leading-6 text-[#788279]">
            Company Central Admin is a separate company-owned identity—not a Customer, Retailer or Supplier account. It receives no store or organization membership. Participant accounts cannot enter or promote themselves into this workspace.
          </p>
        </section>
      </div>
    </main>
  );
}
