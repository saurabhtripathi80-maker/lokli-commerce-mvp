import React, { useEffect, useState, type FormEvent } from "react";
import { Copy, X } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

export default function CompanyAdminSupplierAccounts({
  organizationId,
  initialBusinessName,
  organizationType = "supplier",
  onClose,
  onCreated,
}: {
  organizationId?: string;
  initialBusinessName?: string;
  organizationType?: "supplier" | "manufacturer";
  onClose?: () => void;
  onCreated?: () => void;
}) {
  const [businessName, setBusinessName] = useState(initialBusinessName ?? "");
  const [address, setAddress] = useState("");
  const [legalName, setLegalName] = useState("");
  const [gstin, setGstin] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [area, setArea] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [businessType, setBusinessType] = useState("distributor_supplier");
  const [connectionModel, setConnectionModel] = useState("admin_assigned");
  const [dispatchResponsibility, setDispatchResponsibility] = useState("self_dispatch");
  const [notes, setNotes] = useState("");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [issuedUsername, setIssuedUsername] = useState("");
  const [issuedPassword, setIssuedPassword] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => setBusinessName(initialBusinessName ?? ""), [initialBusinessName]);

  function continueToCredentials() {
    setError("");
    if (businessName.trim().length < 2) {
      setError("Supplier business name is required (minimum 2 characters).");
      return;
    }
    if (!organizationId && address.trim().length < 5) {
      setError("Supplier business address is required.");
      return;
    }
    setStep(2);
  }

  async function createSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setIssuedUsername("");
    if (!/^[A-Za-z0-9._-]{4,32}$/.test(loginId.trim())) {
      setError("Login ID must be 4–32 characters: letters, numbers, dot, underscore or hyphen.");
      return;
    }
    if (password.length < 8 || password.length > 72) {
      setError("Password must contain 8–72 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Password and Confirm Password do not match.");
      return;
    }

    setBusy(true);
    try {
      const { data, error: invokeError } = await getSupabaseClient().functions.invoke(
        "lokli-supplier-admin-accounts",
        { body: {
          action: "create",
          businessName: businessName.trim(),
          password,
          loginId: loginId.trim().toUpperCase(),
          requireManualLoginId: true,
          organizationType,
          ...(organizationId ? { organizationId } : {}),
          legalName: legalName.trim(),
          gstin: gstin.trim().toUpperCase(),
          businessType,
          connectionModel,
          dispatchResponsibility,
          onboardingDetails: {
            address: address.trim(), contactName: contactName.trim(), contactEmail: contactEmail.trim(),
            contactPhone: contactPhone.trim(), area: area.trim(), city: city.trim(), state: stateName.trim(),
            postalCode: postalCode.trim(), notes: notes.trim(),
          },
        } },
      );
      if (invokeError) {
        const response = (invokeError as typeof invokeError & { context?: Response }).context;
        const payload = response?.clone ? await response.clone().json().catch(() => null) as { detail?: string; error?: string } | null : null;
        throw new Error(payload?.detail || payload?.error || invokeError.message);
      }
      if (!data?.username) throw new Error(data?.detail || data?.error || "Supplier login could not be created.");
      setIssuedUsername(String(data.username));
      setIssuedPassword(password);
      setNotice("Supplier business and login created. Share these credentials securely. Supplier can sign in with this Login ID and password.");
      setPassword("");
      setConfirmPassword("");
      setLoginId("");
      onCreated?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Supplier onboarding failed.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setError("Clipboard access unavailable. Select and copy the credential manually.");
    }
  }

  const panel = <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#dce6da] bg-white shadow-2xl">
    <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-[#153e68] via-[#4d3d8c] to-[#823f88] p-5 text-white">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[.15em] text-violet-100">Admin-controlled onboarding</p>
        <h2 className="mt-1 text-lg font-semibold">Add supplier</h2>
        <p className="mt-1 text-xs text-violet-100">All recommended business details are available. Only business name and address are mandatory.</p>
      </div>
      {onClose ? <button type="button" aria-label="Close supplier onboarding" title="Close onboarding" onClick={onClose} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/40 bg-white/15 text-white hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white"><X className="h-6 w-6"/></button> : null}
    </div>
    <div className="px-5 pt-4">
      <div className="flex items-center gap-2">
        {[1,2].map(n=><div key={n} className="flex flex-1 items-center gap-2"><span className={"grid h-7 w-7 place-items-center rounded-full text-xs font-bold "+(step>=n?"bg-[#174d39] text-white":"bg-slate-100 text-slate-500")}>{n}</span><span className="text-xs font-semibold text-slate-600">{n===1?"Supplier details":"Login ID & password"}</span><div className="h-1 flex-1 rounded bg-slate-100 last:hidden"/></div>)}
      </div>
    </div>
    <form onSubmit={createSupplier} className="space-y-4 p-5">
      {step===1 ? <>
        <div>
          <label htmlFor="supplier-business-name" className="block text-xs font-semibold text-[#263f2e]">Business name <span className="text-red-600">*</span></label>
          <input id="supplier-business-name" autoFocus required minLength={2} maxLength={160} value={businessName} onChange={e=>setBusinessName(e.target.value)} placeholder="Enter supplier business name" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm outline-none focus:border-[#65866c]"/>
        </div>
        {!organizationId ? <>
          <div>
            <label htmlFor="supplier-business-address" className="block text-xs font-semibold text-[#263f2e]">Business address <span className="text-red-600">*</span></label>
            <textarea id="supplier-business-address" required minLength={5} maxLength={500} rows={2} value={address} onChange={e=>setAddress(e.target.value)} placeholder="Enter complete business address" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm outline-none focus:border-[#65866c]"/>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold">Legal / registered name (optional)<input value={legalName} onChange={e=>setLegalName(e.target.value)} maxLength={200} placeholder="Registered business name" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
            <label className="block text-xs font-semibold">GSTIN (optional)<input value={gstin} onChange={e=>setGstin(e.target.value.toUpperCase())} maxLength={15} placeholder="15-character GSTIN" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
            <label className="block text-xs font-semibold">Contact person (optional)<input value={contactName} onChange={e=>setContactName(e.target.value)} maxLength={160} placeholder="Owner / representative" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
            <label className="block text-xs font-semibold">Contact email (optional)<input type="email" value={contactEmail} onChange={e=>setContactEmail(e.target.value)} maxLength={240} placeholder="name@business.com" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
            <label className="block text-xs font-semibold">Contact phone (optional)<input value={contactPhone} onChange={e=>setContactPhone(e.target.value)} maxLength={40} placeholder="Mobile / phone number" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
            <label className="block text-xs font-semibold">Area / locality (optional)<input value={area} onChange={e=>setArea(e.target.value)} maxLength={160} placeholder="Area or locality" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
            <label className="block text-xs font-semibold">City (optional)<input value={city} onChange={e=>setCity(e.target.value)} maxLength={120} placeholder="City" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
            <label className="block text-xs font-semibold">State (optional)<input value={stateName} onChange={e=>setStateName(e.target.value)} maxLength={120} placeholder="State" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
            <label className="block text-xs font-semibold">PIN code (optional)<input value={postalCode} onChange={e=>setPostalCode(e.target.value)} maxLength={12} placeholder="PIN / postal code" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
            <label className="block text-xs font-semibold">Business type (optional)<select value={businessType} onChange={e=>setBusinessType(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-sm font-normal"><option value="distributor_supplier">Distributor / Supplier</option><option value="manufacturer_distributor">Manufacturer + Distributor</option></select></label>
            <label className="block text-xs font-semibold">Retailer connection model (optional)<select value={connectionModel} onChange={e=>setConnectionModel(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-sm font-normal"><option value="admin_assigned">Admin assigned</option><option value="direct_retailers">Direct retailers</option><option value="through_distributors">Through distributors</option><option value="both">Direct + distributor network</option></select></label>
            <label className="block text-xs font-semibold">Dispatch responsibility (optional)<select value={dispatchResponsibility} onChange={e=>setDispatchResponsibility(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] bg-white px-3 py-2.5 text-sm font-normal"><option value="self_dispatch">Self dispatch</option><option value="assigned_distributor">Assigned distributor</option></select></label>
          </div>
          <label className="block text-xs font-semibold">Additional onboarding notes (optional)<textarea value={notes} onChange={e=>setNotes(e.target.value)} maxLength={2000} rows={2} placeholder="Product categories, coverage, business notes…" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
        </> : <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">Existing supplier address and business profile will remain unchanged.</p>}
      </> : <>
        <div>
          <h3 className="text-sm font-semibold text-[#263f2e]">Set supplier login credentials</h3>
          <p className="mt-1 text-xs leading-5 text-[#87948a]">Admin chooses the Login ID and initial password. Supplier will use these credentials in the Supplier workspace.</p>
        </div>
        <label htmlFor="supplier-login-id" className="block text-xs font-semibold">Login ID <span className="text-red-600">*</span>
          <input id="supplier-login-id" required minLength={4} maxLength={32} pattern="[A-Za-z0-9._-]{4,32}" autoComplete="off" value={loginId} onChange={e=>setLoginId(e.target.value.toUpperCase())} placeholder="e.g. ABCSUPPLIER01" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/>
          <span className="mt-1 block text-[10px] font-normal text-[#87948a]">4–32 characters. Must be unique.</span>
        </label>
        <label htmlFor="supplier-password" className="block text-xs font-semibold">Password <span className="text-red-600">*</span>
          <input id="supplier-password" required type="password" minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/>
        </label>
        <label htmlFor="supplier-confirm-password" className="block text-xs font-semibold">Confirm password <span className="text-red-600">*</span>
          <input id="supplier-confirm-password" required type="password" minLength={8} maxLength={72} autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/>
        </label>
        <div className="rounded-xl bg-violet-50 p-3 text-xs leading-5 text-violet-900">Login ID and password are created for this supplier account. Password is stored by Supabase Auth, not as plain text in the supplier record.</div>
      </>}
      {error?<p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
      {notice?<p role="status" className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</p>:null}
      {issuedUsername ? <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <p className="text-sm font-semibold text-emerald-900">Supplier login created successfully</p>
        <div><p className="text-[10px] font-bold uppercase text-emerald-700">Login ID</p><p className="mt-1 font-mono text-lg font-bold">{issuedUsername}</p><button type="button" onClick={()=>void copy(issuedUsername)} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800"><Copy className="h-3 w-3"/>Copy Login ID</button></div>
        <div><p className="text-[10px] font-bold uppercase text-emerald-700">Password (shown once)</p><p className="mt-1 break-all font-mono text-sm font-semibold">{issuedPassword}</p><button type="button" onClick={()=>void copy(issuedPassword)} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800"><Copy className="h-3 w-3"/>Copy password</button></div>
        <p className="text-[10px] text-emerald-800">Share securely. This password is not stored in supplier profile fields.</p>
      </div> : null}
      <div className="flex items-center justify-between gap-2 border-t border-[#edf1ec] pt-4">
        {step===2 ? <button type="button" disabled={busy} onClick={()=>{setError("");setStep(1);}} className="rounded-xl border border-[#dce3d8] px-4 py-2.5 text-xs font-semibold text-[#53665a]">Back</button> : <span/>}
        <div className="ml-auto flex items-center gap-2">
          {onClose ? <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-[#dce3d8] px-4 py-2.5 text-xs font-semibold text-[#53665a] disabled:opacity-50">Close</button> : null}
          {step===1 ? <button type="button" onClick={continueToCredentials} className="rounded-xl bg-[#174d39] px-5 py-2.5 text-xs font-semibold text-white">Continue to Step 2</button> :
            <button type="submit" disabled={busy||Boolean(issuedUsername)} className="rounded-xl bg-[#174d39] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy?"Creating supplier…":"Save supplier & credentials"}</button>}
        </div>
      </div>
    </form>
  </div>;

  if (onClose) return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Add supplier">{panel}</div>;
  return <div className="mt-4">{panel}</div>;
}
