import { useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, ArrowRight, CheckCircle2, Link2, Loader2, ShieldCheck } from "lucide-react";
import { startLogin } from "@/const";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { trpc } from "@/lib/trpc";

export default function LegacyIdentityLinkPage() {
  const { user, loading, configured } = useSupabaseAuth();
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const utils = trpc.useUtils();
  const status = trpc.auth.legacyLinkStatus.useQuery(undefined, {
    enabled: Boolean(user && configured),
    retry: false,
  });
  const legacySession = trpc.auth.legacyLinkSession.useQuery(undefined, {
    enabled: Boolean(user && configured),
    retry: false,
  });
  const link = trpc.auth.linkLegacyIdentity.useMutation({
    onSuccess: async () => {
      await utils.auth.legacyLinkStatus.invalidate();
      await utils.auth.legacyLinkSession.invalidate();
      setErrorMessage("");
      setSuccessMessage("Your verified accounts are now linked. Legacy workspace requests can resolve through your Supabase session.");
    },
    onError: error => setErrorMessage(error.message),
  });

  const verifyExistingAccount = () => {
    setErrorMessage("");
    const started = startLogin("/auth/link-legacy");
    if (!started) {
      setErrorMessage("Existing account verification is not configured in this preview yet.");
    }
  };

  return (
    <main className="min-h-screen bg-[#f8f7ef] px-4 py-8 text-[#203e31] sm:px-8">
      <div className="mx-auto max-w-2xl">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8efe5] text-[#315e45]"><Link2 className="h-5 w-5" /></span><div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#66806a]">Lokli account security</p><h1 className="text-2xl font-semibold tracking-[-.04em]">Link existing account</h1></div></div>
          <Link href="/auth" className="inline-flex items-center gap-2 text-xs font-semibold text-[#617267]"><ArrowLeft className="h-4 w-4" />Account</Link>
        </header>

        <section className="mt-6 rounded-2xl border border-[#dce3d8] bg-white p-5 sm:p-7">
          <div className="flex items-start gap-3 rounded-xl bg-[#f7f8f2] p-4 text-xs leading-5 text-[#617267]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#315e45]" />
            <p>Linking requires a signed-in Supabase account and a separately verified existing Lokli session. Lokli never matches accounts by email or phone. Company Admin accounts remain separate.</p>
          </div>

          {loading ? <div className="flex items-center gap-2 py-10 text-sm text-[#788279]"><Loader2 className="h-4 w-4 animate-spin" />Checking your Supabase account…</div>
          : !configured ? <p className="py-8 text-sm text-red-700">Supabase sign-in is not configured in this preview.</p>
          : !user ? <div className="py-8"><h2 className="text-lg font-semibold">Sign in to your Supabase account first</h2><p className="mt-2 text-sm text-[#68756b]">After signing in, return here to verify your existing Lokli account.</p><Link href="/auth?next=/auth/link-legacy" className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white">Sign in <ArrowRight className="h-4 w-4" /></Link></div>
          : status.isLoading || legacySession.isLoading ? <div className="flex items-center gap-2 py-10 text-sm text-[#788279]"><Loader2 className="h-4 w-4 animate-spin" />Checking account-link status…</div>
          : status.error || legacySession.error ? <div className="py-6"><p role="alert" className="text-sm text-red-700">{status.error?.message ?? legacySession.error?.message}</p><p className="mt-2 text-xs text-[#788279]">No identity mapping was created.</p></div>
          : status.data?.linked ? <div className="py-8"><CheckCircle2 className="h-9 w-9 text-[#4d8059]" /><h2 className="mt-3 text-lg font-semibold">Your accounts are linked</h2><p className="mt-2 text-sm leading-6 text-[#68756b]">The verified account link is active. Your existing legacy permissions remain controlled by the original Lokli account record.</p><Link href="/" className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white">Continue to Lokli <ArrowRight className="h-4 w-4" /></Link></div>
          : legacySession.data?.hasLegacySession ? <div className="py-6"><h2 className="text-lg font-semibold">Confirm both accounts belong to you</h2><div className="mt-4 rounded-xl border border-[#e7ece4] p-4"><p className="text-[10px] uppercase tracking-wide text-[#788279]">Existing verified Lokli account</p><p className="mt-1 text-sm font-semibold">{legacySession.data.legacyDisplayName ?? "Existing Lokli user"}</p><p className="mt-1 break-all text-xs text-[#788279]">{legacySession.data.legacyEmail ?? "Email not available"}</p><p className="mt-4 text-[10px] uppercase tracking-wide text-[#788279]">Current Supabase account</p><p className="mt-1 break-all text-sm font-semibold">{user.email}</p></div><p className="mt-4 text-xs leading-5 text-[#68756b]">Only continue if the existing Lokli account shown above is the same account you intend to use. This creates a permanent one-to-one link; it cannot be reassigned from this page.</p><button type="button" onClick={() => { setErrorMessage(""); setSuccessMessage(""); link.mutate(); }} disabled={link.isPending} className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{link.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}Confirm and link these accounts</button></div>
          : <div className="py-6"><h2 className="text-lg font-semibold">Verify your existing Lokli account</h2><p className="mt-2 text-sm leading-6 text-[#68756b]">If you have used Lokli before, verify that existing account in a separate secure sign-in step. Do not create a new link to a different account.</p><button type="button" onClick={verifyExistingAccount} className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white">Verify existing account <ArrowRight className="h-4 w-4" /></button></div>}

          {errorMessage && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{errorMessage}</p>}
          {successMessage && <p role="status" className="mt-4 rounded-xl bg-[#eef4eb] p-3 text-sm leading-6 text-[#355b40]">{successMessage}</p>}
        </section>
      </div>
    </main>
  );
}
