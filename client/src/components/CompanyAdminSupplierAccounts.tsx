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
  const [confirmPassword, setConfirmPassword] = useState("");
  const [accounts, setAccounts] = useState<SupplierAccount[]>([]);
  const [issuedUsername, setIssuedUsername] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [businessType, setBusinessType] = useState<"manufacturer"|"distributor_supplier"|"manufacturer_distributor">("distributor_supplier");
  const [connectionModel, setConnectionModel] = useState<"direct_retailers"|"through_distributors"|"both"|"admin_assigned">("admin_assigned");
  const [dispatchResponsibility, setDispatchResponsibility] = useState<"self_dispatch"|"assigned_distributor">("self_dispatch");
  const [legalName, setLegalName] = useState("");
  const [gstin, setGstin] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => { setBusinessName(initialBusinessName ?? ""); }, [initialBusinessName]);

  const loadAccounts = useCallback(async () => {
    setError("");
    const { data, error: invokeError } = await getSupabaseClient().functions.invoke(
      "lokli-supplier-test-accounts",
      { body: { action: "list", ...(organizationId ? { organizationId } : {}) } },
    );
    if (invokeError) {
      setError(invokeError.message || "Could not load supplier accounts.");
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
    setCopied(false);
    if (businessName.trim().length < 2) {
      setError("Enter a supplier business name with at least 2 characters.");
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
        "lokli-supplier-test-accounts",
        { body: {
          action: "create", businessName: businessName.trim(), password, organizationType: linkedOrganizationId && !organizationId ? "manufacturer" : organizationType,
          ...(linkedOrganizationId ? { organizationId: linkedOrganizationId } : {}),
          businessType: organizationId ? (organizationType === "manufacturer" ? "manufacturer" : "distributor_supplier") : businessType, connectionModel, dispatchResponsibility, legalName, gstin,
          onboardingDetails: { contactName, contactEmail, contactPhone, address, city, state: stateName, postalCode, notes }
        } },
      );
      if (invokeError) throw invokeError;
      if (!data?.username) throw new Error(data?.error ?? "Supplier account was not created.");
      setIssuedUsername(String(data.username));
      setNotice("Supplier account created and activated. Share the Supplier Login ID and temporary password with the supplier through a safe channel. The supplier must set a new password on first login.");
      setBusinessName(initialBusinessName ?? "");
      setPassword("");
      setConfirmPassword("");
      setLegalName(""); setGstin(""); setContactName(""); setContactEmail(""); setContactPhone("");
      setAddress(""); setCity(""); setStateName(""); setPostalCode(""); setNotes("");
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

  return <section className="mt-5 grid gap-4 lg:grid-cols-[.85fr_1.15fr]">
    <form onSubmit={createAccount} className="rounded-2xl border border-[#dce3d8] bg-white p-4 sm:p-5">
      <div className="flex items-center gap-2"><UserPlus className="h-5 w-5 text-[#42664b]"/><h2 className="font-semibold">{organizationId ? (organizationType === "manufacturer" ? "Create Manufacturer login" : "Create Supplier login") : "Add New Business & Login"}</h2></div>
      <p className="mt-2 text-xs text-[#718176]">{organizationId ? (organizationType === "manufacturer" ? "Links a login to this existing manufacturer brand. It will not create a duplicate supplier organisation." : "Links a login to this existing supplier organisation.") : "Creates a live Supplier workspace account in the current dev test environment."} The system generates a unique 9-character Supplier Login ID.</p>
      <label className="mt-4 block text-xs font-semibold">{organizationId && organizationType === "manufacturer" ? "Manufacturer / brand name" : "Supplier / business name"}<input required minLength={2} maxLength={160} disabled={Boolean(organizationId)} value={businessName} onChange={event=>setBusinessName(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
      {!organizationId ? <>
        <label className="mt-3 block text-xs font-semibold">Business type<select className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal" value={businessType} onChange={event=>setBusinessType(event.target.value as typeof businessType)}><option value="manufacturer">Manufacturer</option><option value="distributor_supplier">Distributor / Supplier</option><option value="manufacturer_distributor">Manufacturer + Distributor</option></select></label>
        <label className="mt-3 block text-xs font-semibold">Business connection model<select className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal" value={connectionModel} onChange={event=>setConnectionModel(event.target.value as typeof connectionModel)}><option value="direct_retailers">Directly with Retailers</option><option value="through_distributors">Through Suppliers / Distributors</option><option value="both">Both Retailers and Suppliers</option><option value="admin_assigned">Admin-controlled / Assigned relationships</option></select></label>
        <label className="mt-3 block text-xs font-semibold">Dispatch responsibility<select className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal" value={dispatchResponsibility} onChange={event=>setDispatchResponsibility(event.target.value as typeof dispatchResponsibility)}><option value="self_dispatch">Self dispatch</option><option value="assigned_distributor">Assigned supplier / distributor dispatch</option></select></label>
        <label className="mt-3 block text-xs font-semibold">Legal name<input value={legalName} onChange={event=>setLegalName(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
        <label className="mt-3 block text-xs font-semibold">GSTIN<input value={gstin} onChange={event=>setGstin(event.target.value.toUpperCase())} maxLength={15} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
        <label className="mt-3 block text-xs font-semibold">Contact person<input value={contactName} onChange={event=>setContactName(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
        <label className="mt-3 block text-xs font-semibold">Contact email<input type="email" value={contactEmail} onChange={event=>setContactEmail(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
        <label className="mt-3 block text-xs font-semibold">Contact phone<input value={contactPhone} onChange={event=>setContactPhone(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
        <label className="mt-3 block text-xs font-semibold">Address<input value={address} onChange={event=>setAddress(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
        <div className="mt-3 grid grid-cols-2 gap-2"><label className="text-xs font-semibold">City<input value={city} onChange={event=>setCity(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label><label className="text-xs font-semibold">State<input value={stateName} onChange={event=>setStateName(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label></div>
        <label className="mt-3 block text-xs font-semibold">PIN code<input value={postalCode} onChange={event=>setPostalCode(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
        <label className="mt-3 block text-xs font-semibold">Notes<textarea value={notes} onChange={event=>setNotes(event.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
      </> : null}
      <label className="mt-3 block text-xs font-semibold">Temporary password to issue<input required type="password" minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={event=>setPassword(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
      <label className="mt-3 block text-xs font-semibold">Confirm password<input required type="password" minLength={8} maxLength={72} autoComplete="new-password" value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dce3d8] px-3 py-2.5 text-sm font-normal"/></label>
      <button disabled={busy} className="mt-4 rounded-full bg-[#244b36] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy?"Creating login…":organizationId?(organizationType === "manufacturer"?"Create & activate manufacturer login":"Create & activate supplier login"):"Create business & login"}</button>
      {error?<p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
      {notice?<p role="status" className="mt-3 rounded-xl bg-[#edf5eb] p-3 text-xs text-[#315e45]">{notice}</p>:null}
      {issuedUsername?<div className="mt-3 rounded-xl border border-[#cbd8c8] bg-[#f7f8f4] p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#68756b]">Generated Supplier Login ID</p><div className="mt-2 flex items-center justify-between gap-2"><code className="text-lg font-bold tracking-[.12em]">{issuedUsername}</code><button type="button" onClick={()=>void copyUsername()} className="inline-flex items-center gap-1 rounded-full border border-[#dce3d8] bg-white px-3 py-2 text-xs font-semibold"><Copy className="h-3.5 w-3.5"/>{copied?"Copied":"Copy"}</button></div><p className="mt-2 text-[10px] text-[#718176]">The password is never stored in readable form or shown again.</p></div>:null}
    </form>
    <div className="rounded-2xl border border-[#dce3d8] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Supplier Login IDs</h2><p className="mt-1 text-xs text-[#718176]">{organizationId ? (organizationType === "manufacturer" ? "Login attached to this manufacturer organisation." : "Login attached to this supplier organisation.") : "Active test suppliers created by Company Admin."}</p></div><button type="button" onClick={()=>void loadAccounts()} className="inline-flex items-center gap-2 rounded-full border border-[#dce3d8] px-3 py-2 text-xs font-semibold"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button></div>
      {accounts.length===0?<p className="mt-4 rounded-xl bg-[#f7f8f4] p-4 text-sm text-[#718176]">No supplier test accounts created yet.</p>:<div className="mt-4 space-y-2">{accounts.map(account=><article key={account.username} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7ece4] p-3"><div><p className="text-sm font-semibold">{organizationName(account)}</p><p className="mt-1 font-mono text-xs tracking-wider">{account.username}</p><p className="mt-1 text-[10px] text-[#718176]">{new Date(account.created_at).toLocaleString("en-IN")}</p><p className="mt-1 text-[10px] font-semibold text-[#718176]">{account.must_change_password?"First login · Password change required":"Password updated by supplier"}</p></div><span className="rounded-full bg-[#edf5eb] px-3 py-1 text-[10px] font-semibold capitalize text-[#315e45]">{account.status}</span></article>)}</div>}
    </div>
  </section>;
}
