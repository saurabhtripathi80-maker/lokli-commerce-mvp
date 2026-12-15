import React, { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, CheckCircle2, Loader2, Mail, MessageSquareText, ShieldCheck } from "lucide-react";
import { LokliMark } from "@/components/LokliMark";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";

type VerificationMethod = "email" | "sms";
type SetupStep = "details" | "otp" | "complete";

function normalizeIndianPhone(value: string): string {
  const trimmed = value.trim().replace(/[\s()-]/g, "");
  if (/^\d{10}$/.test(trimmed)) return `+91${trimmed}`;
  if (/^\+91\d{10}$/.test(trimmed)) return trimmed;
  return trimmed;
}

function isValidPhone(value: string): boolean {
  return /^\+[1-9][0-9]{7,14}$/.test(value);
}

export default function CompanyCentralAdmin() {
  const configured = isSupabaseConfigured();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [method, setMethod] = useState<VerificationMethod>("email");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<SetupStep>("details");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedPhone = normalizeIndianPhone(phone);

  async function sendOtp(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    if (fullName.trim().length < 2) {
      setErrorMessage("Enter the company owner's full name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMessage("Enter a valid owner email address.");
      return;
    }
    if (!isValidPhone(normalizedPhone)) {
      setErrorMessage("Enter a valid Indian mobile number with 10 digits or +91 country code.");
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
      const { error } = method === "email"
        ? await supabase.auth.signInWithOtp({
            email: normalizedEmail,
            options: {
              shouldCreateUser: true,
              data: { full_name: fullName.trim() },
            },
          })
        : await supabase.auth.signInWithOtp({
            phone: normalizedPhone,
            options: {
              shouldCreateUser: true,
              channel: "sms",
              data: { full_name: fullName.trim() },
            },
          });

      if (error) throw error;
      setStep("otp");
      setSuccessMessage(
        method === "email"
          ? "Verification message requested. If the Supabase email template is configured for OTP codes, enter the code below; otherwise open the sign-in link from the same browser."
          : "Mobile verification code requested. SMS delivery requires an active Supabase phone provider.",
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not send the verification code.");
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
      const verification = method === "email"
        ? await supabase.auth.verifyOtp({ email: normalizedEmail, token, type: "email" })
        : await supabase.auth.verifyOtp({ phone: normalizedPhone, token, type: "sms" });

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
      setSuccessMessage("Owner verification succeeded and the one-time Super Admin grant was created.");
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
            owner’s email or mobile number. This setup is one-time; normal marketplace accounts
            cannot grant themselves company permissions.
          </p>

          {!configured ? (
            <div className="mt-7 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
              Supabase Auth is not configured. Set the existing preview Supabase URL and publishable key before continuing.
            </div>
          ) : step === "complete" ? (
            <div className="mt-7 rounded-xl bg-[#edf5eb] p-5 text-sm leading-6 text-[#315e45]">
              {successMessage}
              <p className="mt-2 text-[#617267]">The company Admin dashboard will be connected after the fresh Admin workspace is completed.</p>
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
              <div>
                <label htmlFor="company-owner-phone" className="mb-2 block text-sm font-medium">Owner mobile number</label>
                <input id="company-owner-phone" type="tel" autoComplete="tel" value={phone} onChange={event => setPhone(event.target.value)} className="w-full rounded-xl border border-[#dce3d8] px-4 py-3 text-sm outline-none focus:border-[#65866c]" placeholder="10-digit Indian mobile number" required />
              </div>

              <fieldset>
                <legend className="mb-3 text-sm font-medium">Verify ownership using</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button type="button" onClick={() => setMethod("email")} className={`flex items-center gap-3 rounded-xl border p-4 text-left text-sm ${method === "email" ? "border-[#527b5d] bg-[#edf5eb]" : "border-[#dce3d8]"}`}>
                    <Mail className="h-5 w-5" />
                    <span><strong className="block">Email OTP</strong><span className="text-xs text-[#718077]">Verify company email</span></span>
                  </button>
                  <button type="button" onClick={() => setMethod("sms")} className={`flex items-center gap-3 rounded-xl border p-4 text-left text-sm ${method === "sms" ? "border-[#527b5d] bg-[#edf5eb]" : "border-[#dce3d8]"}`}>
                    <MessageSquareText className="h-5 w-5" />
                    <span><strong className="block">Mobile OTP</strong><span className="text-xs text-[#718077]">Requires SMS provider</span></span>
                  </button>
                </div>
              </fieldset>

              <button type="submit" disabled={busy || !configured} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#244b36] px-5 py-3.5 text-sm font-semibold text-white disabled:opacity-60">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : method === "email" ? <Mail className="h-4 w-4" /> : <MessageSquareText className="h-4 w-4" />}
                Send {method === "email" ? "email" : "mobile"} verification
              </button>
            </form>
          ) : (
            <form className="mt-8 space-y-5" onSubmit={verifyOtp}>
              <div className="rounded-xl bg-[#f7f8f2] p-4 text-sm text-[#617267]">
                Enter the six-digit code sent using {method === "email" ? "email" : "SMS"} verification.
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
                Change details or verification method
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
