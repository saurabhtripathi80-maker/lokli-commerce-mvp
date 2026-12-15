import React, { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, CheckCircle2, Loader2, Mail, ShieldCheck } from "lucide-react";
import { LokliMark } from "@/components/LokliMark";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import CompanyAdminDashboard from "@/pages/CompanyAdminDashboard";

type SetupStep = "details" | "otp" | "complete";

export default function CompanyCentralAdmin() {
  const { user, loading: authLoading } = useSupabaseAuth();
  const configured = isSupabaseConfigured();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<SetupStep>("details");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const cooldownSeconds = Math.max(0, Math.ceil((cooldownUntil - clockNow) / 1000));

  useEffect(() => {
    const saved = Number(window.localStorage.getItem("lokli-company-admin-otp-cooldown") || 0);
    if (saved > Date.now()) setCooldownUntil(saved);
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const normalizedEmail = email.trim().toLowerCase();

  if (authLoading) return <main className="grid min-h-screen place-items-center bg-[#f7f8f2] text-sm text-[#526258]">Checking your Lokli session…</main>;
  if (user) return <CompanyAdminDashboard />;

  async function sendOtp(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    if (cooldownUntil > Date.now()) {
      setErrorMessage("Email sending is temporarily paused because Supabase reached its email limit. Please wait for the displayed cooldown to finish before trying again.");
      return;
    }
    const activeHost = window.location.hostname;
    const isLokliVercelHost =
      activeHost === "lokli-ecommerce-mvp.vercel.app" ||
      (activeHost.startsWith("lokli-ecommerce-") && activeHost.endsWith(".vercel.app"));
    if (!(isLokliVercelHost || activeHost === "localhost")) {
      setErrorMessage("Company Admin verification can only be requested from the official Lokli Vercel deployment. Please open the Vercel Company Admin URL.");
      return;
    }

    if (fullName.trim().length < 2) {
      setErrorMessage("Enter the company owner's full name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMessage("Enter a valid owner email address.");
      return;
    }
    if (!configured) {
      setErrorMessage("Supabase Auth is not configured for this preview.");
      return;
    }

    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      const { data: bootstrapReady, error: readinessError } = await supabase.rpc("lokli_company_admin_bootstrap_ready");
      if (readinessError) throw readinessError;
      if (bootstrapReady !== true) {
        throw new Error("The private first-owner record is not configured yet. No OTP was sent and no Admin access was granted.");
      }
      const { data: emailMatches, error: emailMatchError } = await supabase.rpc(
        "lokli_company_admin_bootstrap_email_matches",
        { p_email: normalizedEmail },
      );
      if (emailMatchError) throw emailMatchError;
      if (emailMatches !== true) {
        throw new Error("This email is not eligible for first-owner setup. No OTP was sent and no Admin access was granted.");
      }
      const { error } = await supabase.auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/company-admin/secure`,
          data: { full_name: fullName.trim() },
        },
      });

      if (error) throw error;
      setStep("otp");
      setSuccessMessage("Email verification code requested. Enter the six-digit OTP sent to the configured company owner email.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not send the verification code.";
      const status = typeof error === "object" && error !== null && "status" in error ? Number((error as { status?: unknown }).status) : 0;
      if (status === 429 || /email rate limit exceeded|over_email_send_rate_limit/i.test(message)) {
        const retryAt = Date.now() + 60 * 60 * 1000;
        window.localStorage.setItem("lokli-company-admin-otp-cooldown", String(retryAt));
        setCooldownUntil(retryAt);
        setErrorMessage("Supabase has temporarily limited email sending. No more emails will be requested from this browser for 60 minutes. The old Apper build may also be consuming the shared Supabase email quota. Use only the official Vercel deployment.");
      } else {
        setErrorMessage(message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    const token = otp.replace(/\s/g, "");
    if (!/^\d{6}$/.test(token)) {
      setErrorMessage("Enter the 6-digit verification code.");
      return;
    }

    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      const verification = await supabase.auth.verifyOtp({ email: normalizedEmail, token, type: "email" });

      if (verification.error) throw verification.error;
      if (!verification.data.user || !verification.data.session) {
        throw new Error("Supabase did not return a verified owner session. Please request a new code.");
      }

      const { error } = await supabase.rpc("claim_lokli_company_admin_bootstrap", {
        p_full_name: fullName.trim(),
      });
      if (error) {
        throw new Error(
          error.message.includes("not configured")
            ? "The private company owner identity has not been configured yet. No Admin access was granted."
            : error.message,
        );
      }

      setStep("complete");
      setSuccessMessage("Owner verification succeeded and the one-time Super Admin grant was created. Opening the protected dashboard…");
      window.location.assign("/company-admin/secure");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Owner verification failed. No Admin access was granted.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f8f2] px-4 py-8 text-[#203e31] sm:px-8">
      <div className="mx-auto max-w-3xl">
        <header className="flex items-center justify-between">
          <LokliMark />
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-[#617267]">
            <ArrowLeft className="h-4 w-4" /> Home
          </Link>
        </header>

        <section className="mt-12 rounded-3xl border border-[#dce3d8] bg-white p-6 shadow-sm sm:mt-16 sm:p-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e8efe5] text-[#315e45]">
            {step === "complete" ? <CheckCircle2 className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
          </div>
          <p className="mono-face mt-7 text-[10px] uppercase tracking-[.18em] text-[#66806a]">
            Lokli company workspace
          </p>
          <h1 className="display-face mt-2 text-4xl tracking-[-.05em] sm:text-5xl">
            {step === "complete" ? "Owner verified" : "First Super Admin setup"}
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-[#657067]">
            The first Company Super Admin is created only after Supabase verifies the configured
            owner’s email address. Mobile OTP remains disabled until the SMS provider is configured. This setup is one-time; normal marketplace accounts
            cannot grant themselves company permissions.
          </p>

          {!configured ? (
            <div className="mt-7 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
              Supabase Auth is not configured. Set the existing preview Supabase URL and publishable key before continuing.
            </div>
          ) : step === "complete" ? (
            <div className="mt-7 rounded-xl bg-[#edf5eb] p-5 text-sm leading-6 text-[#315e45]">
              {successMessage}
              <p className="mt-2 text-[#617267]">Your verified session is being redirected to the protected Company Admin dashboard.</p>
            </div>
          ) : step === "details" ? (
            <form className="mt-8 space-y-5" onSubmit={sendOtp}>
              <div>
                <label htmlFor="company-owner-name" className="mb-2 block text-sm font-medium">Owner full name</label>
                <input id="company-owner-name" autoComplete="name" value={fullName} onChange={event => setFullName(event.target.value)} className="w-full rounded-xl border border-[#dce3d8] px-4 py-3 text-sm outline-none focus:border-[#65866c]" placeholder="Enter the configured owner name" required minLength={2} maxLength={100} />
              </div>
              <div>
                <label htmlFor="company-owner-email" className="mb-2 block text-sm font-medium">Owner email</label>
                <input id="company-owner-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} className="w-full rounded-xl border border-[#dce3d8] px-4 py-3 text-sm outline-none focus:border-[#65866c]" placeholder="name@example.com" required />
              </div>
              <div className="rounded-xl border border-[#dce3d8] bg-[#f7f8f2] p-4 text-sm text-[#617267]">
                <strong className="block text-[#315e45]">Email OTP enabled</strong>
                Mobile OTP is temporarily disabled. It will be enabled only after the SMS provider setup is finalized.
              </div>

              <button type="submit" disabled={busy || !configured || cooldownSeconds > 0} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#244b36] px-5 py-3.5 text-sm font-semibold text-white disabled:opacity-60">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                {cooldownSeconds > 0 ? `Try again in ${Math.floor(cooldownSeconds / 60)}m ${cooldownSeconds % 60}s` : "Send email verification"}
              </button>
            </form>
          ) : (
            <form className="mt-8 space-y-5" onSubmit={verifyOtp}>
              <div className="rounded-xl bg-[#f7f8f2] p-4 text-sm text-[#617267]">
                Enter the six-digit code sent using email verification.
              </div>
              <div>
                <label htmlFor="company-owner-otp" className="mb-2 block text-sm font-medium">Verification code</label>
                <input id="company-owner-otp" inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={event => setOtp(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))} className="w-full rounded-xl border border-[#dce3d8] px-4 py-3 text-center text-xl tracking-[.35em] outline-none focus:border-[#65866c]" placeholder="000000" required maxLength={6} />
              </div>
              <button type="submit" disabled={busy || otp.length !== 6} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#244b36] px-5 py-3.5 text-sm font-semibold text-white disabled:opacity-60">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                Verify and create first Super Admin
              </button>
              <button type="button" disabled={busy} onClick={() => { setStep("details"); setOtp(""); setErrorMessage(""); setSuccessMessage(""); }} className="w-full rounded-xl border border-[#dce3d8] px-5 py-3 text-sm font-medium text-[#617267] disabled:opacity-60">
                Change owner details
              </button>
            </form>
          )}

          {errorMessage && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{errorMessage}</p>}
          {successMessage && step !== "complete" && <p role="status" className="mt-5 rounded-xl bg-[#edf5eb] p-4 text-sm leading-6 text-[#315e45]">{successMessage}</p>}
          <p className="mt-7 border-t border-[#edf0e9] pt-5 text-xs leading-5 text-[#7a857d]">
            OTP verification alone is not sufficient: Lokli also checks the private, one-time company owner record before granting Super Admin access. No password or OTP should be shared with support.
          </p>
        </section>
      </div>
    </main>
  );
}
