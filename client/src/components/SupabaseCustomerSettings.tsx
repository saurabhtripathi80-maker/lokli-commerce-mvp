import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { CustomerMobileNav } from "@/components/CustomerMobileNav";
import { ArrowLeft, Bell, Heart, HelpCircle, LogOut, MapPin, PackageCheck, Plus, Save, Settings, Star, Trash2, UserRound, WalletCards } from "lucide-react";
import { toast } from "sonner";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type CustomerAddress = {
  id: string; label: string; recipient_name: string; phone: string;
  address_line1: string; address_line2: string | null; landmark: string | null;
  locality: string; city: string; state: string; postal_code: string;
  delivery_instructions: string | null; is_default: boolean;
};
const emptyAddress = {
  label: "Home", recipient_name: "", phone: "", address_line1: "", address_line2: "",
  landmark: "", locality: "", city: "", state: "", postal_code: "", delivery_instructions: "",
};
const addressFields = [
  ["label","Label (Home / Work)"],["recipient_name","Recipient name"],["phone","10-digit mobile"],
  ["address_line1","House / street / building"],["address_line2","Area details (optional)"],
  ["landmark","Landmark (optional)"],["locality","Locality / area"],["city","City"],
  ["state","State"],["postal_code","6-digit PIN code"],["delivery_instructions","Delivery instructions (optional)"],
] as const;

export default function SupabaseCustomerSettings() {
  const { user, loading: authLoading, configured, signOut } = useSupabaseAuth();
  const [profileName,setProfileName]=useState("");
  const [profilePhone,setProfilePhone]=useState("");
  const [profileSaving,setProfileSaving]=useState(false);
  const [addresses,setAddresses]=useState<CustomerAddress[]>([]);
  const [draft,setDraft]=useState(emptyAddress);
  const [editingId,setEditingId]=useState<string|null>(null);
  const [formOpen,setFormOpen]=useState(false);
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");

  const load=useCallback(async()=>{
    if(!user){setLoading(false);return;}
    setLoading(true);setError("");
    const supabase=getSupabaseClient();
    const [profileResult,addressResult]=await Promise.all([
      supabase.from("profiles").select("full_name,phone").eq("id",user.id).maybeSingle(),
      supabase.from("customer_addresses").select("id,label,recipient_name,phone,address_line1,address_line2,landmark,locality,city,state,postal_code,delivery_instructions,is_default").eq("user_id",user.id).order("is_default",{ascending:false}).order("created_at",{ascending:false}),
    ]);
    if(profileResult.error)setError(profileResult.error.message);
    else {setProfileName(profileResult.data?.full_name??"");setProfilePhone(profileResult.data?.phone??"");}
    if(addressResult.error)setError(addressResult.error.message);
    else setAddresses((addressResult.data??[]) as CustomerAddress[]);
    setLoading(false);
  },[user]);
  useEffect(()=>{void load();},[load]);

  const logout=async()=>{ const result=await signOut(); if(result.error){setError(result.error);return;} window.location.assign("/auth"); };

  const saveProfile=async()=>{
    if(!user||profileSaving)return;
    if(profilePhone.trim()&&!/^[6-9]\d{9}$/.test(profilePhone.trim())){setError("Enter a valid 10-digit Indian mobile number.");return;}
    setProfileSaving(true);setError("");
    const {data,error:saveError}=await getSupabaseClient().from("profiles").update({full_name:profileName.trim()||null,phone:profilePhone.trim()||null}).eq("id",user.id).select("id").maybeSingle();
    if(saveError)setError(saveError.message);
    else if(!data)setError("Customer profile is not initialized yet. Please sign out and sign in again.");
    else toast.success("Profile updated.");
    setProfileSaving(false);
  };

  const saveAddress=async()=>{
    if(!user||saving)return;
    if(!draft.recipient_name.trim()||! /^[6-9]\d{9}$/.test(draft.phone.trim())||!draft.address_line1.trim()||!draft.locality.trim()||!draft.city.trim()||!draft.state.trim()||! /^\d{6}$/.test(draft.postal_code.trim())){
      setError("Recipient, valid mobile, complete street/locality, city, state and 6-digit PIN are required.");return;
    }
    setSaving(true);setError("");
    const payload={...draft,label:draft.label.trim()||"Home",recipient_name:draft.recipient_name.trim(),phone:draft.phone.trim(),address_line1:draft.address_line1.trim(),address_line2:draft.address_line2.trim()||null,landmark:draft.landmark.trim()||null,locality:draft.locality.trim(),city:draft.city.trim(),state:draft.state.trim(),postal_code:draft.postal_code.trim(),delivery_instructions:draft.delivery_instructions.trim()||null};
    const query=editingId
      ? getSupabaseClient().from("customer_addresses").update(payload).eq("id",editingId).eq("user_id",user.id).select("id").maybeSingle()
      : getSupabaseClient().from("customer_addresses").insert({...payload,user_id:user.id,is_default:addresses.length===0}).select("id").single();
    const {data,error:saveError}=await query;
    if(saveError)setError(saveError.message);
    else if(!data)setError("Address could not be updated. Refresh and try again.");
    else {toast.success(editingId?"Address updated.":"Address saved.");setFormOpen(false);setEditingId(null);setDraft(emptyAddress);await load();}
    setSaving(false);
  };

  const makeDefault=async(id:string)=>{
    const {error:rpcError}=await getSupabaseClient().rpc("set_lokli_customer_default_address",{p_address_id:id});
    if(rpcError)setError(rpcError.message);else {toast.success("Default delivery address updated.");await load();}
  };
  const removeAddress=async(id:string)=>{
    if(!window.confirm("Remove this saved delivery address?"))return;
    const {error:rpcError}=await getSupabaseClient().rpc("delete_lokli_customer_address",{p_address_id:id});
    if(rpcError)setError(rpcError.message);else {toast.success("Address removed.");await load();}
  };
  const editAddress=(address:CustomerAddress)=>{
    setEditingId(address.id);
    setDraft({label:address.label,recipient_name:address.recipient_name,phone:address.phone,address_line1:address.address_line1,address_line2:address.address_line2??"",landmark:address.landmark??"",locality:address.locality,city:address.city,state:address.state,postal_code:address.postal_code,delivery_instructions:address.delivery_instructions??""});
    setFormOpen(true);
  };

  if(authLoading||loading)return <main className="mx-auto max-w-3xl p-6 text-sm text-[#68776b]">Loading your account…</main>;
  if(!configured||!user)return <main className="mx-auto max-w-3xl p-6"><Link href="/auth" className="font-semibold text-[#315e45]">Sign in to manage your account</Link></main>;

  return <div className="min-h-screen bg-[#f5f7fb] pb-24 text-[#18233d] sm:pb-0"><PlatformTopbar role="customer" />
    <header className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-5"><Link href="/customer" className="rounded-full border border-[#d7e1d5] bg-white p-2"><ArrowLeft className="h-4 w-4"/></Link><div><p className="text-[10px] uppercase tracking-[.15em] text-[#718176]">Customer account</p><h1 className="text-xl font-semibold">Profile & addresses</h1></div></header>
    <main className="mx-auto grid max-w-3xl gap-4 px-4 pb-12">
      {error?<div role="alert" className="rounded-xl border border-[#e8c7b8] bg-[#fff2eb] p-3 text-sm text-[#934b35]">{error}</div>:null}
      <section className="overflow-hidden rounded-3xl border border-[#e7defb] bg-white shadow-[0_12px_32px_rgba(49,30,100,.07)]">
        <div className="bg-gradient-to-r from-[#281078] via-[#6425bd] to-[#a52fc0] px-5 py-6 text-white sm:px-7">
          <div className="flex items-center gap-4">
            <div aria-label="Default customer avatar" role="img" className="grid h-20 w-20 shrink-0 place-items-center rounded-full border-4 border-white/70 bg-gradient-to-br from-[#e7ddff] to-[#ffd9ef] text-[#5926a0] shadow-lg">
              <UserRound className="h-10 w-10" strokeWidth={1.7}/>
            </div>
            <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#e6d8ff]">Lokli customer</p><h2 className="mt-1 truncate text-xl font-extrabold">{profileName.trim() || user.email?.split("@")[0] || "Welcome"}</h2><p className="mt-1 truncate text-xs text-white/80">{user.email || "Your Lokli account"}</p><span className="mt-2 inline-flex rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-[9px] font-semibold">Default avatar · You can add a photo later</span></div>
          </div>
        </div>
        <div className="grid grid-cols-3 divide-x divide-[#eee8f8] bg-[#fcfaff]">
          <Link href="/customer/orders?view=all" className="px-2 py-4 text-center transition hover:bg-[#f3edff]"><span className="block text-xs font-bold text-[#54249b]">My orders</span><span className="mt-1 block text-[10px] text-[#7d718e]">Track & reorder</span></Link>
          <Link href="/customer/loyalty" className="px-2 py-4 text-center transition hover:bg-[#f3edff]"><span className="block text-xs font-bold text-[#54249b]">Rewards</span><span className="mt-1 block text-[10px] text-[#7d718e]">Loyalty benefits</span></Link>
          <Link href="/support" className="px-2 py-4 text-center transition hover:bg-[#f3edff]"><span className="block text-xs font-bold text-[#54249b]">Help</span><span className="mt-1 block text-[10px] text-[#7d718e]">Get support</span></Link>
        </div>
      </section>
      <section className="overflow-hidden rounded-2xl border border-[#e7defb] bg-white shadow-[0_8px_26px_rgba(49,30,100,.05)]">
        <div className="divide-y divide-[#eee8f8]">
          <Link href="/customer/orders?view=all" className="flex items-center gap-3 px-4 py-4 text-sm font-semibold hover:bg-[#faf7ff]"><PackageCheck className="h-5 w-5 text-[#54249b]"/> My Orders & Reorder <span className="ml-auto text-[#8a7a9d]">›</span></Link>
          <a href="#delivery-addresses" className="flex items-center gap-3 px-4 py-4 text-sm font-semibold hover:bg-[#faf7ff]"><MapPin className="h-5 w-5 text-[#e34a72]"/> My Addresses <span className="ml-auto text-[#8a7a9d]">›</span></a>
          <Link href="/customer/loyalty" className="flex items-center gap-3 px-4 py-4 text-sm font-semibold hover:bg-[#faf7ff]"><WalletCards className="h-5 w-5 text-[#e8a32a]"/> Loyalty & Rewards <span className="ml-auto text-[#8a7a9d]">›</span></Link>
          <a href="#personal-details" className="flex items-center gap-3 px-4 py-4 text-sm font-semibold hover:bg-[#faf7ff]"><Settings className="h-5 w-5 text-[#7b35ce]"/> Account Settings <span className="ml-auto text-[#8a7a9d]">›</span></a>
          <Link href="/customer/orders?view=all" className="flex items-center gap-3 px-4 py-4 text-sm font-semibold hover:bg-[#faf7ff]"><Bell className="h-5 w-5 text-[#26964a]"/> Order Notifications <span className="ml-auto text-[#8a7a9d]">›</span></Link>
          <Link href="/support" className="flex items-center gap-3 px-4 py-4 text-sm font-semibold hover:bg-[#faf7ff]"><HelpCircle className="h-5 w-5 text-[#256bd7]"/> Help & Support <span className="ml-auto text-[#8a7a9d]">›</span></Link>
        </div>
        <button type="button" onClick={()=>void logout()} className="m-3 flex w-[calc(100%-1.5rem)] items-center justify-center gap-2 rounded-xl border border-[#ffccd5] py-3 text-sm font-bold text-[#e11d48] hover:bg-[#fff5f6]"><LogOut className="h-4 w-4"/> Log Out</button>
      </section>
      <section id="personal-details" className="rounded-2xl border border-[#e2dccd] bg-white p-4">
        <h2 className="flex items-center gap-2 font-semibold"><UserRound className="h-4 w-4"/> Personal details</h2>
        <p className="mt-1 text-xs text-[#718176]">Signed in as {user.email||"your Lokli account"}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold">Full name<input value={profileName} onChange={e=>setProfileName(e.target.value)} maxLength={120} className="mt-1 w-full rounded-xl border border-[#d7e1d5] px-3 py-2.5 text-sm font-normal"/></label>
          <label className="text-xs font-semibold">Mobile number<input value={profilePhone} onChange={e=>setProfilePhone(e.target.value)} inputMode="numeric" maxLength={10} placeholder="10-digit Indian mobile" className="mt-1 w-full rounded-xl border border-[#d7e1d5] px-3 py-2.5 text-sm font-normal"/></label>
        </div>
        <button type="button" onClick={()=>void saveProfile()} disabled={profileSaving} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#1e4938] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"><Save className="h-3.5 w-3.5"/>{profileSaving?"Saving…":"Save profile"}</button>
      </section>
      <section id="delivery-addresses" className="rounded-2xl border border-[#e2dccd] bg-white p-4">
        <div className="flex items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4"/> Delivery addresses</h2><p className="mt-1 text-xs text-[#718176]">Only your account can view and manage these addresses.</p></div><button type="button" onClick={()=>{setEditingId(null);setDraft(emptyAddress);setFormOpen(v=>!v);}} className="inline-flex items-center gap-1 rounded-full border border-[#9eb7a0] px-3 py-2 text-xs font-semibold text-[#315e45]"><Plus className="h-3.5 w-3.5"/> Add</button></div>
        <div className="mt-4 grid gap-3">
          {addresses.map(address=><article key={address.id} className={`rounded-xl border p-3 ${address.is_default?"border-[#8eb394] bg-[#f0f7ec]":"border-[#e2dccd] bg-white"}`}>
            <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="flex items-center gap-2"><strong className="text-sm">{address.label}</strong>{address.is_default?<span className="rounded-full bg-[#d5e8d1] px-2 py-1 text-[9px] font-bold text-[#315e45]">DEFAULT</span>:null}</div><p className="mt-1 text-sm">{address.recipient_name} · {address.phone}</p><p className="mt-1 text-xs leading-5 text-[#68776b]">{address.address_line1}{address.address_line2?", "+address.address_line2:""}{address.landmark?", Near "+address.landmark:""}, {address.locality}, {address.city}, {address.state} – {address.postal_code}</p></div>
              <div className="flex gap-3"><button type="button" onClick={()=>editAddress(address)} className="text-xs font-semibold text-[#315e45]">Edit</button><button type="button" onClick={()=>void removeAddress(address.id)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#9b5142]"><Trash2 className="h-3 w-3"/>Remove</button></div>
            </div>
            {!address.is_default?<button type="button" onClick={()=>void makeDefault(address.id)} className="mt-3 inline-flex items-center gap-1 rounded-full border border-[#9eb7a0] px-3 py-1.5 text-[10px] font-semibold text-[#315e45]"><Star className="h-3 w-3"/>Make default</button>:null}
          </article>)}
          {!addresses.length?<p className="rounded-xl border border-dashed border-[#c8d7c4] p-4 text-sm text-[#68776b]">No saved addresses yet. Add one for faster checkout.</p>:null}
        </div>
        {formOpen?<div className="mt-4 rounded-xl border border-dashed border-[#b9cbb5] bg-[#f7fbf3] p-3"><h3 className="text-sm font-semibold">{editingId?"Edit address":"New delivery address"}</h3><div className="mt-3 grid gap-2 sm:grid-cols-2">
          {addressFields.map(([field,label])=><label key={field} className="text-[10px] font-semibold text-[#637067]">{label}<input value={draft[field]} onChange={e=>setDraft(current=>({...current,[field]:e.target.value}))} maxLength={field==="delivery_instructions"?300:field==="address_line1"||field==="address_line2"?180:field==="postal_code"?6:120} className="mt-1 w-full rounded-lg border border-[#d7e1d5] bg-white px-3 py-2 text-xs font-normal"/></label>)}
        </div><div className="mt-3 flex gap-2"><button type="button" onClick={()=>void saveAddress()} disabled={saving} className="rounded-lg bg-[#1e4938] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving?"Saving…":"Save address"}</button><button type="button" onClick={()=>{setFormOpen(false);setEditingId(null);setDraft(emptyAddress);}} className="rounded-lg border border-[#9eb7a0] px-4 py-2 text-xs font-semibold text-[#315e45]">Cancel</button></div></div>:null}
      </section>
    </main>
    <CustomerMobileNav active="account" />
  </div>;
}
