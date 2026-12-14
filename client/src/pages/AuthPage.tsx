import { useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft, ArrowRight, Loader2, LogOut, ShieldCheck } from "lucide-react";
import { LokliMark } from "@/components/LokliMark";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";

type AuthMode = "sign-in" | "sign-up";

function getSafeNextPath() {
  if (typeof window === "undefined") return "/";
  const candidate = new URLSearchParams(window.location.search).get("next");
  return candidate && candidate.startsWith("/") && !candidate.startsWith("//")
    ? candidate
    : "/";
}

export default function AuthPage() {
  const [, setLocation] = useLocation();
  const { configured, loading, user, signIn, signUp, signOut } = useSupabaseAuth();
  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const nextPath = getSafeNextPath();
  const isCompanyAdminLogin = nextPath === "/company-admin";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const result = isCompanyAdminLogin || mode === "sign-in"
        ? await signIn(email, password)
        : await signUp(fullName, email, password);

      if (result.error) {
        setErrorMessage(result.error);
        return;
      }

      if (result.needsEmailConfirmation) {
        setSuccessMessage("Account request received. Please check your email and confirm your address, then return here to login.");
        setMode("sign-in");
        setPassword("");
        return;
      }

      setLocation(nextPath);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    setErrorMessage("");
    try {
      const result = await signOut();
      if (result.error) setErrorMessage(result.error);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Sign out failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8f7ef] text-[#223c2f]">
      <div className="container py-6 sm:py-9">
        <header className="flex items-center justify-between">
          <LokliMark />
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-[#627267] hover:text-[#203e31]">
            <ArrowLeft className="h-4 w-4" /> Home
          </Link>
        </header>

        <main className="mx-auto grid min-h-[calc(100vh-150px)] max-w-5xl items-center gap-10 py-10 lg:grid-cols-[1fr_.9fr]">
          <section className="max-w-xl">
            <p className="mono-face text-[10px] uppercase tracking-[.2em] text-[#66806a]">Lokli account</p>
            <h1 className="display-face mt-5 text-5xl leading-[.96] tracking-[-.055em] sm:text-6xl">
              Your local commerce network starts here.
            </h1>
            <p className="mt-6 max-w-lg text-base leading-7 text-[#657067]">
              {isCompanyAdminLogin ? "Sign in with the company staff account invited by Lokli. A normal Customer, Retailer or Supplier account cannot enter Company Admin." : "Create an account or login to access your own Lokli workspace. Retailer accounts use real Supabase authentication and store-scoped permissions."}
            </p>
            <div className="mt-8 flex items-center gap-3 text-sm text-[#607068]">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-[#e2ece0] text-[#315e45]">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <span>{isCompanyAdminLogin ? "This sign-in does not create Admin rights. Company Admin access is checked separately against Lokli’s private staff authorization registry." : "Account identity is handled by Supabase. Your workspace permissions are not granted by this form."}</span>
            </div>
          </section>

          <section className="rounded-[28px] border border-[#ded8c8] bg-white/85 p-6 shadow-[0_24px_70px_rgba(32,62,49,.08)] sm:p-8">
            {loading ? (
              <div className="flex min-h-64 items-center justify-center gap-3 text-sm text-[#68756b]">
                <Loader2 className="h-4 w-4 animate-spin" /> Checking account session…
              </div>
            ) : !configured ? (
              <div className="py-8">
                <h2 className="text-xl font-semibold">Sign-in is not configured</h2>
                <p className="mt-3 text-sm leading-6 text-[#69766d]">
                  This preview is missing its public Supabase connection settings. No password was sent or stored.
                </p>
                <Link href="/" className="mt-6 inline-flex items-center gap-2 rounded-full border border-[#d8ddcf] px-5 py-3 text-sm font-semibold text-[#526258]">
                  Return home <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ) : user ? (
              <div className="py-5">
                <p className="mono-face text-[10px] uppercase tracking-[.18em] text-[#66806a]">Logged in</p>
                <h2 className="mt-3 text-2xl font-semibold tracking-[-.04em]">Welcome to Lokli</h2>
                <p className="mt-3 break-all text-sm text-[#66736a]">{user.email}</p>
                <p className="mt-5 rounded-2xl bg-[#f4f5ed] p-4 text-sm leading-6 text-[#66736a]">
                  {isCompanyAdminLogin ? "You are signed in. The next step checks whether this account has an active Lokli Company Admin grant. Participant accounts will be denied." : "Your Supabase account is active. Continue to your selected workspace; access to store records is limited to your verified memberships."}
                </p>
                {errorMessage && <p role="alert" className="mt-4 text-sm text-red-700">{errorMessage}</p>}
                <button onClick={() => setLocation(nextPath)} className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[#203e31] px-5 py-3.5 text-sm font-semibold text-white hover:bg-[#2c513f]">
                  {isCompanyAdminLogin ? "Check company access" : "Continue"} <ArrowRight className="h-4 w-4" />
                </button>
                <Link href="/auth/link-legacy" className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-[#d8ddcf] px-5 py-3 text-sm font-semibold text-[#526258]">Link existing Lokli account <ArrowRight className="h-4 w-4" /></Link>
                <button onClick={handleSignOut} disabled={busy} className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-[#d8ddcf] px-5 py-3 text-sm font-semibold text-[#526258] disabled:opacity-60">
                  <LogOut className="h-4 w-4" /> Sign out
                </button>
              </div>
            ) : (
              <>
                {!isCompanyAdminLogin && <div className="flex rounded-full bg-[#f1f2e9] p-1">
                  <button type="button" onClick={() => { setMode("sign-in"); setErrorMessage(""); setSuccessMessage(""); }} className={`flex-1 rounded-full px-4 py-2.5 text-sm font-semibold transition ${mode === "sign-in" ? "bg-white text-[#203e31] shadow-sm" : "text-[#718075]"}`}>
                    Login
                  </button>
                  <button type="button" onClick={() => { setMode("sign-up"); setErrorMessage(""); setSuccessMessage(""); }} className={`flex-1 rounded-full px-4 py-2.5 text-sm font-semibold transition ${mode === "sign-up" ? "bg-white text-[#203e31] shadow-sm" : "text-[#718075]"}`}>
                    Create account
                  </button>
                </div>}

                <h2 className="mt-7 text-2xl font-semibold tracking-[-.04em]">
                  {isCompanyAdminLogin ? "Company Admin sign in" : mode === "sign-in" ? "Welcome back" : "Create your Lokli account"}
                </h2>
                <p className="mt-2 text-sm text-[#738075]">
                  {isCompanyAdminLogin ? "Use admin@lokli.com and the password created during first-time company setup." : mode === "sign-in" ? "Use your email and password to login." : "Start with your name, email, and a secure password."}
                </p>

                <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                  {mode === "sign-up" && (
                    <label className="block text-sm font-medium text-[#526258]">
                      Full name
                      <input value={fullName} onChange={event => setFullName(event.target.value)} required autoComplete="name" maxLength={120} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#67866e] focus:ring-2 focus:ring-[#67866e]/15" placeholder="Your full name" />
                    </label>
                  )}
                  <label className="block text-sm font-medium text-[#526258]">
                    Email address
                    <input type="email" value={email} onChange={event => setEmail(event.target.value)} required autoComplete="email" maxLength={254} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#67866e] focus:ring-2 focus:ring-[#67866e]/15" placeholder="you@example.com" />
                  </label>
                  <label className="block text-sm font-medium text-[#526258]">
                    Password
                    <input type="password" value={password} onChange={event => setPassword(event.target.value)} required minLength={8} autoComplete={mode === "sign-in" ? "current-password" : "new-password"} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#67866e] focus:ring-2 focus:ring-[#67866e]/15" placeholder="At least 8 characters" />
                  </label>

                  {errorMessage && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{errorMessage}</p>}
                  {successMessage && <p role="status" className="rounded-xl bg-[#eef4eb] px-4 py-3 text-sm leading-6 text-[#355b40]">{successMessage}</p>}

                  <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#203e31] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#2c513f] disabled:cursor-not-allowed disabled:opacity-60">
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    {mode === "sign-in" ? "Login" : "Create account"}
                    {!busy && <ArrowRight className="h-4 w-4" />}
                  </button>
                </form>
              </>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
