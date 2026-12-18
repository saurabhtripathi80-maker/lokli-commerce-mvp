import React, { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, Loader2, ShieldCheck } from "lucide-react";
import { LokliMark } from "@/components/LokliMark";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import CompanyAdminDashboard from "@/pages/CompanyAdminDashboard";

type AuthMode = "signup" | "signin";

export default function CompanyCentralAdmin() {
  const { user, loading: authLoading } = useSupabaseAuth();
  const configured = isSupabaseConfigured();
  const [mode, setMode] = useState<AuthMode>("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [adminAccessReady, setAdminAccessReady] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    let active = true;
    if (!user) {
      setAdminAccessReady(false);
      return () => { active = false; };
    }

    setBusy(true);
    void (async () => {
      try {
        const { error } = await getSupabaseClient().rpc("grant_lokli_company_admin_test_access");
        if (!active) return;
        if (error) {
          setErrorMessage(error.message);
          setAdminAccessReady(false);
          return;
        }
        setErrorMessage("");
        setAdminAccessReady(true);
      } catch (error) {
        if (!active) return;
        setErrorMessage(error instanceof Error ? error.message : "Could not activate the Admin test account.");
        setAdminAccessReady(false);
      } finally {
        if (active) setBusy(false);
      }
    })();

    return () => { active = false; };
  }, [user?.id]);

  async function activateAdminTestAccess() {
    const { error } = await getSupabaseClient().rpc("grant_lokli_company_admin_test_access");
    if (error) throw error;
    setAdminAccessReady(true);
    setErrorMessage("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMessage("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setErrorMessage("Password must contain at least 8 characters.");
      return;
    }
    if (mode === "signup" && password !== confirmPassword) {
      setErrorMessage("Password and Confirm Password do not match.");
      return;
    }
    if (!configured) {
      setErrorMessage("Supabase Auth is not configured for this preview.");
      return;
    }

    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/company-admin/secure`,
            data: { lokli_signup_intent: "company_admin_test" },
          },
        });
        if (error) throw error;
        if (!data.session) {
          setSuccessMessage("Admin account created. If email confirmation is enabled in this test project, confirm your email, then sign in here with the same password.");
          setMode("signin");
          setPassword("");
          setConfirmPassword("");
          return;
        }
        await activateAdminTestAccess();
        setSuccessMessage("Admin test access activated. Opening Company Admin…");
        window.location.assign("/company-admin/secure");
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error) throw error;
        await activateAdminTestAccess();
        setSuccessMessage("Admin test access activated. Opening Company Admin…");
        window.location.assign("/company-admin/secure");
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Admin account could not be created or signed in.");
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) {
    return <main className="grid min-h-screen place-items-center bg-[#f7f8f2] text-sm text-[#526258]">Checking your Lokli session…</main>;
  }
  if (user && adminAccessReady) return <CompanyAdminDashboard />;
  if (user && busy) {
    return <main className="grid min-h-screen place-items-center bg-[#f7f8f2] text-sm text-[#526258]"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> Activating Admin test access…</main>;
  }

  return (
    <main className="min-h-screen bg-[#f7f8f2] px-4 py-8 text-[#203e31] sm:px-8">
      <div className="mx-auto max-w-xl">
        <header className="flex items-center justify-between">
          <LokliMark />
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-[#617267]">
            <ArrowLeft className="h-4 w-4" /> Home
          </Link>
        </header>

        <section className="mt-12 rounded-3xl border border-[#dce3d8] bg-white p-6 shadow-sm sm:mt-16 sm:p-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e8efe5] text-[#315e45]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <p className="mt-7 text-[10px] uppercase tracking-[.18em] text-[#66806a]">Lokli company workspace</p>
          <h1 className="mt-2 text-4xl tracking-[-.05em]">{mode === "signup" ? "Admin account signup" : "Admin sign in"}</h1>
          <p className="mt-4 text-sm leading-6 text-[#657067]">
            Test-phase Company Admin access for the Lokli development environment.
          </p>

          {!configured ? (
            <div className="mt-7 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
              Supabase Auth is not configured. Set the existing preview Supabase URL and publishable key before continuing.
            </div>
          ) : (
            <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
              <div>
                <label htmlFor="company-admin-email" className="mb-2 block text-sm font-medium">Email</label>
                <input id="company-admin-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} className="w-full rounded-xl border border-[#dce3d8] px-4 py-3 text-sm outline-none focus:border-[#65866c]" placeholder="name@example.com" required />
              </div>
              <div>
                <label htmlFor="company-admin-password" className="mb-2 block text-sm font-medium">Password</label>
                <input id="company-admin-password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={event => setPassword(event.target.value)} className="w-full rounded-xl border border-[#dce3d8] px-4 py-3 text-sm outline-none focus:border-[#65866c]" placeholder="At least 8 characters" minLength={8} required />
              </div>
              {mode === "signup" ? (
                <div>
                  <label htmlFor="company-admin-confirm-password" className="mb-2 block text-sm font-medium">Confirm Password</label>
                  <input id="company-admin-confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} className="w-full rounded-xl border border-[#dce3d8] px-4 py-3 text-sm outline-none focus:border-[#65866c]" placeholder="Re-enter password" minLength={8} required />
                </div>
              ) : null}
              <button type="submit" disabled={busy || !configured} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#244b36] px-5 py-3.5 text-sm font-semibold text-white disabled:opacity-60">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                {mode === "signup" ? "Create Admin account" : "Sign in to Admin"}
              </button>
            </form>
          )}

          <button type="button" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setPassword(""); setConfirmPassword(""); setErrorMessage(""); setSuccessMessage(""); }} className="mt-5 w-full rounded-xl border border-[#dce3d8] px-5 py-3 text-sm font-medium text-[#617267]">
            {mode === "signup" ? "Already have an Admin account? Sign in" : "New to Admin testing? Create account"}
          </button>

          {errorMessage && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{errorMessage}</p>}
          {successMessage && <p role="status" className="mt-5 rounded-xl bg-[#edf5eb] p-4 text-sm leading-6 text-[#315e45]">{successMessage}</p>}
          {user && errorMessage ? <button type="button" onClick={() => void getSupabaseClient().auth.signOut()} className="mt-4 w-full rounded-xl border border-[#dce3d8] px-5 py-3 text-sm font-medium">Sign out of current account</button> : null}
        </section>
      </div>
    </main>
  );
}
