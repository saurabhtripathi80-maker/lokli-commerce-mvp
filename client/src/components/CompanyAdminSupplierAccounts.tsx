import React, { useCallback, useEffect, useState, type FormEvent } from "react";
import { Copy, RefreshCw, UserPlus } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

type SupplierAccount = {
  username: string;
  status: string;
  must_change_password: boolean;
  created_at: string;
  organization?: { name?: string } | Array<{ name?: string }> | null;
};

function organizationName(account: SupplierAccount) {
  const relation = account.organization;
  return Array.isArray(relation) ? relation[0]?.name ?? "Supplier" : relation?.name ?? "Supplier";
}

export default function CompanyAdminSupplierAccounts({ organizationId, initialBusinessName, organizationType = "supplier" }: { organizationId?: string; initialBusinessName?: string; organizationType?: "supplier" | "manufacturer" }) {
  const [businessName, setBusinessName] = useState(initialBusinessName ?? "");
  const [password, setPassword] = useState("");
  const [loginId, setLoginId] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [accounts, setAccounts] = useState<SupplierAccount[]>([]);
  const [issuedUsername, setIssuedUsername] = useState("");
  const [issuedTemporaryPassword, setIssuedTemporaryPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [businessType, setBusinessType] = useState<"distributor_supplier"|"manufacturer_distributor">("distributor_supplier");
  const [connectionModel, setConnectionModel] = useState<"direct_retailers"|"through_distributors"|"both"|"admin_assigned">("admin_assigned");
  const [dispatchResponsibility, setDispatchResponsibility] = useState<"self_dispatch"|"assigned_distributor">("self_dispatch");
  const [legalName, setLegalName] = useState("");
  const [gstin, setGstin] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [address, setAddress] = useState("");
  const [area, setArea] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [step, setStep] = useState(0);
  const [postalCode, setPostalCode] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => { setBusinessName(initialBusinessName ?? ""); }, [initialBusinessName]);

  const loadAccounts = useCallback(async () => {
    setError("");
    const { data, error: invokeError } = await getSupabaseClient().functions.invoke(
      "lokli-supplier-admin-accounts",
      { body: { action: "list", ...(organizationId ? { organizationId } : {}) } },
    );
    if (invokeError) {
      let detail = "";
      const response = (invokeError as typeof invokeError & { context?: Response }).context;
      if (response && typeof response.clone === "function") {
        const payload = await response.clone().json().catch(() => null) as { detail?: string; error?: string } | null;
        detail = payload?.detail || payload?.error || "";
      }
      setError(detail || invokeError.message || "Could not load supplier accounts.");
      return;
    }
    setAccounts((data?.accounts ?? []) as SupplierAccount[]);
  }, [organizationId]);

  useEffect(() => { void loadAccounts(); }, [loadAccounts]);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setIssuedUsername("");
    setIssuedTemporaryPassword("");
    setCopied(false);
    if (businessName.trim().length < 2) {
      setError("Enter a supplier business name with at least 2 characters.");
      return;
    }
    if (organizationId && organizationType === "manufacturer" && !/^[A-Za-z0-9._-]{4,32}$/.test(loginId.trim())) {
      setError("Enter a 4–32 character Manufacturer Login ID using letters, numbers, dot, underscore or hyphen.");
      return;
    }
    if (password.length < 8) {
      setError("Supplier password must contain at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Password and Confirm Password do not match.");
      return;
    }

    setBusy(true);
    try {
      let linkedOrganizationId = organizationId;
      if (!organizationId && businessType !== "distributor_supplier") {
        const { data: manufacturerId, error: manufacturerError } = await getSupabaseClient().rpc("admin_create_lokli_manufacturer", {
          p_brand_name: businessName.trim(), p_legal_name: legalName.trim() || null, p_gstin: gstin.trim().toUpperCase() || null,
          p_contact_name: contactName.trim() || null, p_contact_email: contactEmail.trim().toLowerCase() || null,
          p_contact_phone: contactPhone.trim() || null, p_address_line: address.trim() || null, p_city: city.trim() || null,
          p_state: stateName.trim() || null, p_postal_code: postalCode.trim() || null, p_delivery_frequency: "weekly",
          p_delivery_days: [], p_etd_window: null, p_payment_mode: "cash", p_credit_days: 0, p_credit_limit_paise: 0,
          p_sampling_available: false, p_quality_certified: false, p_quality_certificate_name: null,
          p_quality_certificate_reference: null, p_quality_certificate_valid_until: null, p_is_emerging_brand: true,
          p_is_lokli_promoted: false, p_notes: notes.trim() || null
        });
        if (manufacturerError) throw manufacturerError;
        if (typeof manufacturerId !== "string") throw new Error("Manufacturer profile was not created.");
        linkedOrganizationId = manufacturerId;
      }
      const { data, error: invokeError } = await getSupabaseClient().functions.invoke(
        "lokli-supplier-admin-accounts",
        { body: {
          action: "create", businessName: businessName.trim(), password, organizationType: linkedOrganizationId && !organizationId ? "manufacturer" : organizationType,
          ...(organizationId && organizationType === "manufacturer" ? { loginId: loginId.trim().toUpperCase(), requireManualLoginId: true } : {}),
          ...(linkedOrganizationId ? { organizationId: linkedOrganizationId } : {}),
          businessType: organizationId ? (organizationType === "manufacturer" ? "manufacturer" : "distributor_supplier") : businessType, connectionModel, dispatchResponsibility, legalName, gstin,
          onboardingDetails: { contactName, contactEmail, contactPhone, address, area, city, state: stateName, postalCode, notes }
        } },
      );
      if (invokeError) {
        let detail = "";
        const response = (invokeError as typeof invokeError & { context?: Response }).context;
        if (response && typeof response.clone === "function") {
          const payload = await response.clone().json().catch(() => null) as { detail?: string; error?: string } | null;
          detail = payload?.detail || payload?.error || "";
        }
        throw new Error(detail || invokeError.message);
      }
      if (!data?.username) throw new Error(data?.error ?? "Supplier account was not created.");
      setIssuedUsername(String(data.username));
      setIssuedTemporaryPassword(password);
      setNotice("Supplier account created and activated. Share the Supplier Login ID and temporary password with the supplier through a safe channel. The supplier must set a new password on first login.");
      setBusinessName(initialBusinessName ?? "");
      setPassword("");
      setConfirmPassword("");
      setLoginId("");
      setLegalName(""); setGstin(""); setContactName(""); setContactEmail(""); setContactPhone("");
      setAddress(""); setArea(""); setCity(""); setStateName(""); setPostalCode(""); setNotes(""); setStep(0);
      await loadAccounts();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Supplier account could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function copyUsername() {
    if (!issuedUsername) return;
    try {
      await navigator.clipboard.writeText(issuedUsername);
      setCopied(true);
    } catch {
      setError("Clipboard access was blocked. Select and copy the username manually.");
    }
  }

  const steps = organizationId
    ? ["Login credentials", "Review & create"]
    : ["Business profile", "Territory & operations", "Contact & documents", "Login credentials", "Review & create"];
  const stepIndex = organizationId ? Math.max(0, step) : step;
  const canContinue = organizationId || stepIndex !== 0 || businessName.trim().length >= 2;
  function goNext() {
    if (!canContinue) {
      setError("Enter the supplier business name before continuing.");
      return;
    }
    setError("");
    setStep(value => Math.min(steps.length - 1, value + 1));
  }
  function goBack() { setError(""); setStep(value => Math.max(0, value - 1)); }

  return <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(360px,.95fr)]">
    <form onSubmit={createAccount} className="overflow-hidden rounded-2xl border border-[#dce6da] bg-white shadow-sm">
      <div className="bg-gradient-to-r from-[#243b83] via-[#51408f] to-[#7a3f91] p-5 text-white sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-violet-100">Admin-controlled onboarding</p><h2 className="mt-1 text-lg font-semibold">{organizationId ? (organizationType === "manufacturer" ? "Create manufacturer login" : "Create supplier login") : "Register a supplier business"}</h2><p className="mt-1 text-xs text-violet-100">Business profile, operating territory and Admin-issued login in one guided flow.</p></div>
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15"><UserPlus className="h-5 w-5"/></div>
        </div>
        <div className="mt-5 flex items-center gap-1.5">{steps.map((label,index)=><div key={label} className="h-1.5 flex-1 rounded-full" style={{background:index<=stepIndex?"#b9d6bd":"rgba(255,255,255,.2)"}}/>)}</div>
        <div className="mt-2 flex items-center justify-between gap-2"><span className="text-[10px] font-semibold text-violet-100">Step {stepIndex+1} of {steps.length}</span><span className="text-[10px] text-[#dce9dd]">{steps[stepIndex]}</span></div>
      </div>

      <div className="p-5 sm:p-6">
        {!organizationId && stepIndex===0 ? <div className="space-y-4">
          <div><h3 className="text-sm font-semibold text-[#263f2e]">Business identity</h3><p className="mt-1 text-xs text-[#87948a]">Create one supplier organisation. Existing organisations should use their profile’s “Create Supplier login” action.</p></div>
          <label className="block text-xs font-semibold">Supplier / business display name<input required minLength={2} maxLength={160} value={businessName} onChange={event=>setBusinessName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label>
          <label className="block text-xs font-semibold">Business type<select className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal" value={businessType} onChange={event=>setBusinessType(event.target.value as typeof businessType)}><option value="distributor_supplier">Distributor / Supplier</option> <option value="manufacturer_distributor">Manufacturer + Distributor</option></select></label>
          <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold">Legal name<input value={legalName} onChange={event=>setLegalName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label><label className="block text-xs font-semibold">GSTIN<input value={gstin} onChange={event=>setGstin(event.target.value.toUpperCase())} maxLength={15} placeholder="15-character GSTIN" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label></div>
        </div> : null}

        {!organizationId && stepIndex===1 ? <div className="space-y-4">
          <div><h3 className="text-sm font-semibold text-[#263f2e]">Territory & operating model</h3><p className="mt-1 text-xs text-[#87948a]">These details power area-wise and state-wise supplier discovery in Admin.</p></div>
          <label className="block text-xs font-semibold">Area / locality<input value={area} onChange={event=>setArea(event.target.value)} placeholder="e.g. Transport Nagar, Civil Lines" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label>
          <label className="block text-xs font-semibold">Full business address<textarea value={address} onChange={event=>setAddress(event.target.value)} rows={2} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label>
          <div className="grid gap-3 sm:grid-cols-3"><label className="block text-xs font-semibold">City<input value={city} onChange={event=>setCity(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label><label className="block text-xs font-semibold">State<input value={stateName} onChange={event=>setStateName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label><label className="block text-xs font-semibold">PIN code<input value={postalCode} onChange={event=>setPostalCode(event.target.value)} maxLength={12} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label></div>
          <label className="block text-xs font-semibold">Business connection model<select className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal" value={connectionModel} onChange={event=>setConnectionModel(event.target.value as typeof connectionModel)}><option value="direct_retailers">Directly with Retailers</option><option value="through_distributors">Through Suppliers / Distributors</option><option value="both">Both Retailers and Suppliers</option><option value="admin_assigned">Admin-controlled / Assigned relationships</option></select></label>
          <label className="block text-xs font-semibold">Dispatch responsibility<select className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal" value={dispatchResponsibility} onChange={event=>setDispatchResponsibility(event.target.value as typeof dispatchResponsibility)}><option value="self_dispatch">Self dispatch</option><option value="assigned_distributor">Assigned supplier / distributor dispatch</option></select></label>
        </div> : null}

        {!organizationId && stepIndex===2 ? <div className="space-y-4">
          <div><h3 className="text-sm font-semibold text-[#263f2e]">Contact person & documents</h3><p className="mt-1 text-xs text-[#87948a]">Contact details help Admin coordinate onboarding and operational follow-up.</p></div>
          <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold">Contact person<input value={contactName} onChange={event=>setContactName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label><label className="block text-xs font-semibold">Contact phone<input value={contactPhone} onChange={event=>setContactPhone(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label></div>
          <label className="block text-xs font-semibold">Contact email<input type="email" value={contactEmail} onChange={event=>setContactEmail(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label>
          <label className="block text-xs font-semibold">Internal onboarding notes<textarea value={notes} onChange={event=>setNotes(event.target.value)} rows={3} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal" placeholder="Commercial context, assigned territory, follow-up…"/></label>
          <div className="rounded-xl border border-dashed border-blue-200 bg-blue-50/70 p-4"><p className="text-xs font-semibold text-violet-900">Optional business documents</p><p className="mt-1 text-[10px] leading-5 text-slate-600">GST certificate, PAN, FSSAI or other supporting files can be uploaded and reviewed from the supplier’s profile after the organisation is created. Document verification remains optional and does not block activation.</p></div>
        </div> : null}

        {(organizationId ? stepIndex===0 : stepIndex===3) ? <div className="space-y-4">
          <div><h3 className="text-sm font-semibold text-[#263f2e]">Admin-issued login credentials</h3><p className="mt-1 text-xs text-[#87948a]">Admin sets the initial password. The system generates a unique 9-character Supplier Login ID; the supplier must change the password at first login.</p></div>
          {organizationId && organizationType === "manufacturer" ? <label className="block text-xs font-semibold">Manufacturer Login ID<input required minLength={4} maxLength={32} pattern="[A-Za-z0-9._-]{4,32}" autoComplete="off" value={loginId} onChange={event=>setLoginId(event.target.value.toUpperCase())} placeholder="e.g. ABCMANUF01" className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/><span className="mt-1 block text-[10px] font-normal text-[#87948a]">Admin chooses and assigns this Login ID. It must be unique.</span></label> : null}
          <label className="block text-xs font-semibold">Temporary password<input required type="password" minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={event=>setPassword(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label>
          <label className="block text-xs font-semibold">Confirm temporary password<input required type="password" minLength={8} maxLength={72} autoComplete="new-password" value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dce3d8] px-3 py-3 text-sm font-normal"/></label>
          <div className="rounded-xl border border-violet-100 bg-violet-50/70 p-4"><p className="text-xs font-semibold text-[#36513f]">Credential security</p><p className="mt-1 text-[10px] leading-5 text-[#718176]">The password is stored only as an authentication credential. It is never displayed again after creation. Share it with the supplier through a secure channel.</p></div>
        </div> : null}

        {(organizationId ? stepIndex===1 : stepIndex===4) ? <div className="space-y-4">
          <div><h3 className="text-sm font-semibold text-[#263f2e]">Review before creating</h3><p className="mt-1 text-xs text-[#87948a]">Confirm the business profile and Admin-issued access before the account is created.</p></div>
          <div className="grid gap-2 sm:grid-cols-2">
            {(!organizationId ? [["Business",businessName],["Business type",businessType==="manufacturer_distributor"?"Manufacturer + Distributor":"Distributor / Supplier"],["Legal name",legalName||"Not provided"],["GSTIN",gstin||"Not provided"],["Area",area||"Not provided"],["City / State",[city,stateName].filter(Boolean).join(", ")||"Not provided"],["PIN code",postalCode||"Not provided"],["Contact",contactName||"Not provided"],["Email",contactEmail||"Not provided"],["Phone",contactPhone||"Not provided"],["Connection",connectionModel.replaceAll("_"," ")],["Dispatch",dispatchResponsibility.replaceAll("_"," ")]] : [["Business",businessName||initialBusinessName||"Existing supplier"],["Login type",organizationType],["Login ID",loginId.trim().toUpperCase()||"Admin-entered"]]).map(([label,value])=><div key={label} className="rounded-xl border border-[#edf1ec] p-3"><p className="text-[9px] uppercase tracking-wide text-[#87948a]">{label}</p><p className="mt-1 break-words text-xs font-semibold text-[#36513f]">{value}</p></div>)}
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><p className="text-xs font-semibold text-emerald-800">What happens next</p><p className="mt-1 text-[10px] leading-5 text-emerald-800">A supplier organisation and login are created together, the Login ID is generated, and first-login password change is enabled. The new supplier appears in the Admin Supplier directory.</p></div>
        </div> : null}

        {error?<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
        {notice?<p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</p>:null}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1ec] pt-4">
          <button type="button" onClick={goBack} disabled={stepIndex===0||busy} className="rounded-xl border border-[#dce3d8] px-4 py-2.5 text-xs font-semibold text-[#53665a] disabled:opacity-40">Back</button>
          {(organizationId ? stepIndex===1 : stepIndex===4)
            ? <button type="submit" disabled={busy} className="rounded-xl bg-gradient-to-r from-violet-700 to-indigo-700 px-5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-200 disabled:opacity-50">{busy?"Creating account…":organizationId?"Create & activate login":"Create supplier & login"}</button>
            : <button type="button" onClick={goNext} disabled={busy} className="rounded-xl bg-gradient-to-r from-violet-700 to-indigo-700 px-5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-200 disabled:opacity-50">Continue</button>}
        </div>
      </div>
    </form>

    {issuedUsername ? <section role="status" className="mb-5 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-blue-50 p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-emerald-700">Created successfully · one-time credentials</p><h3 className="mt-1 text-sm font-semibold text-emerald-950">Share this supplier login securely</h3><p className="mt-1 text-[10px] leading-5 text-emerald-800">This initial password is shown only in this session. The supplier must change it after first login.</p></div><button type="button" onClick={()=>{setIssuedUsername("");setIssuedTemporaryPassword("");}} className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-[10px] font-semibold text-emerald-800">Hide credentials</button></div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-blue-200 bg-white p-3"><p className="text-[9px] font-bold uppercase tracking-wide text-blue-700">Supplier Login ID</p><p className="mt-1 font-mono text-lg font-bold tracking-[.14em] text-blue-950">{issuedUsername}</p><button type="button" onClick={()=>void copyUsername()} className="mt-2 rounded-lg bg-blue-700 px-3 py-1.5 text-[10px] font-semibold text-white">{copied?"Copied":"Copy Login ID"}</button></div><div className="rounded-xl border border-violet-200 bg-white p-3"><p className="text-[9px] font-bold uppercase tracking-wide text-violet-700">Temporary password</p><p className="mt-1 break-all font-mono text-sm font-semibold text-violet-950">{issuedTemporaryPassword}</p><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(issuedTemporaryPassword);setNotice("Temporary password copied. Share it only through a secure channel.");}catch{setError("Clipboard access was blocked. Select and copy the temporary password manually.");}}} className="mt-2 rounded-lg bg-violet-700 px-3 py-1.5 text-[10px] font-semibold text-white">Copy temporary password</button></div></div>
    </section> : null}
    <div className="rounded-2xl border border-blue-100 bg-gradient-to-br from-white via-blue-50/40 to-violet-50/50 p-5 shadow-sm shadow-blue-100 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#718777]">Access directory</p><h2 className="mt-1 text-base font-semibold">Supplier Login IDs</h2><p className="mt-1 text-xs text-[#718176]">{organizationId ? "Login attached to this supplier organisation." : "Admin-issued accounts created in the current Dev test environment."}</p></div><button type="button" onClick={()=>void loadAccounts()} className="inline-flex items-center gap-2 rounded-full border border-[#dce3d8] px-3 py-2 text-xs font-semibold"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button></div>
      {accounts.length===0?<p className="mt-4 rounded-xl bg-[#f7f8f4] p-4 text-sm text-[#718176]">No supplier accounts created yet.</p>:<div className="mt-4 space-y-2">{accounts.map(account=><article key={account.username} className="rounded-xl border border-[#e7ece4] p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">{organizationName(account)}</p><p className="mt-1 font-mono text-xs tracking-wider">{account.username}</p></div><span className="rounded-full bg-[#edf5eb] px-3 py-1 text-[10px] font-semibold capitalize text-[#315e45]">{account.status}</span></div><p className="mt-1 text-[10px] text-[#718176]">{new Date(account.created_at).toLocaleString("en-IN")} · {account.must_change_password?"First login · Password change required":"Password updated by supplier"}</p></article>)}</div>}
    </div>
  </section>;
}
