import React,{useCallback,useEffect,useState} from "react";
import {PlatformTopbar} from "@/components/PlatformTopbar";
import {useOptionalSupabaseAuth} from "@/contexts/SupabaseAuthContext";
import {getSupabaseClient} from "@/lib/supabase";
import {Boxes,Building2,Clock3,PlusCircle,Trash2} from "lucide-react";
import {Link} from "wouter";
import {SupplierProcurementPanel} from "@/components/SupplierProcurementPanel";
import {SupplierProductSubmission} from "@/components/SupplierProductSubmission";
import {SupplierWarehouseInventory} from "@/components/SupplierWarehouseInventory";
import {SupplierTradeTermsPanel} from "@/components/SupplierTradeTermsPanel";
import SupplierOnboardingDocuments from "@/components/SupplierOnboardingDocuments";
import {SupplierNotifications} from "@/components/SupplierNotifications";
import {SupplierDashboard} from "@/components/SupplierDashboard";
import {SupplierRfqWorkspace} from "@/components/SupplierRfqWorkspace";
import {RetailerRfqWorkspace} from "@/components/RetailerRfqWorkspace";
import {SupplierPriceListWorkspace} from "@/components/SupplierPriceListWorkspace";
import {SupplierWorkspaceShell} from "@/components/SupplierWorkspaceShell";

type Org={id:string;name:string;organization_type:string;status:string};
type SKU={id:string;sku_code:string;pack_size_label:string|null;mrp_paise:number;products?:{title?:string}|{title?:string}[]};
type Draft={sku_id:string;label:string;unit_price:string;minimum:string;max:string};
type Campaign={id:string;supplier_organization_id:string;supplier_name:string;title:string;description:string|null;starts_at:string;ends_at:string;status:string};
type CampaignItem={id:string;campaign_id:string;sku_id:string;unit_price_paise:number;minimum_order_quantity:number;max_quantity_per_mart:number|null;product_skus?:SKU|SKU[]};
type RetailerBooking={id:string;campaign_id:string;status:string;booked_at:string};
type RetailerBookingItem={id:string;booking_id:string;campaign_item_id:string;sku_id:string;quantity:number;unit_price_paise:number;product_skus?:SKU|SKU[]};

export default function SupplierGroupBuying({mode="supplier",view="dashboard"}:{mode?:"supplier"|"retailer";view?:string}) {
  const {user,signOut}=useOptionalSupabaseAuth();
  const [loginUsername,setLoginUsername]=useState("");
  const [loginPassword,setLoginPassword]=useState("");
  const [loginError,setLoginError]=useState("");
  const [loginBusy,setLoginBusy]=useState(false);
  const [supplierAuthState,setSupplierAuthState]=useState<"signed-out"|"checking"|"must-change"|"change-password"|"ready"|"error">("signed-out");
  const [supplierAuthUserId,setSupplierAuthUserId]=useState<string|null>(null);
  const [supplierAuthError,setSupplierAuthError]=useState("");
  const [newSupplierPassword,setNewSupplierPassword]=useState("");
  const [confirmSupplierPassword,setConfirmSupplierPassword]=useState("");
  const [passwordChangeBusy,setPasswordChangeBusy]=useState(false);
  const [orgs,setOrgs]=useState<Org[]>([]);
  const [selectedOrg,setSelectedOrg]=useState("");
  const [pendingOrgId,setPendingOrgId]=useState("");
  const [pendingOrgName,setPendingOrgName]=useState("");
  const [newOrgName,setNewOrgName]=useState("");
  const [legalName,setLegalName]=useState("");
  const [gstin,setGstin]=useState("");
  const [skus,setSkus]=useState<SKU[]>([]);
  const [campaigns,setCampaigns]=useState<Campaign[]>([]);
  const [items,setItems]=useState<CampaignItem[]>([]);
  const [retailerBookings,setRetailerBookings]=useState<RetailerBooking[]>([]);
  const [retailerBookingItems,setRetailerBookingItems]=useState<RetailerBookingItem[]>([]);
  const [drafts,setDrafts]=useState<Draft[]>([]);
  const [skuChoice,setSkuChoice]=useState("");
  const [title,setTitle]=useState("");
  const [editingCampaignId,setEditingCampaignId]=useState<string|null>(null);
  const [description,setDescription]=useState("");
  const [startsAt,setStartsAt]=useState(()=>new Date().toISOString().slice(0,16));
  const [endsAt,setEndsAt]=useState(()=>new Date(Date.now()+7*86400000).toISOString().slice(0,16));
  const [quantities,setQuantities]=useState<Record<string,string>>({});
  const [summaries,setSummaries]=useState<Record<string,any[]>>({});
  const [partnerQuery,setPartnerQuery]=useState("");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState("");
  const money=(p:number)=>"₹"+(Number(p)/100).toLocaleString("en-IN",{maximumFractionDigits:2});
  const productName=(s?:SKU)=>{const p=Array.isArray(s?.products)?s?.products[0]:s?.products;return p?.title??"Catalogue product";};
  const itemSku=(i:CampaignItem)=>Array.isArray(i.product_skus)?i.product_skus[0]:i.product_skus;
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const db=getSupabaseClient();
      if(!user)return;
      if(mode==="supplier"&&(supplierAuthState!=="ready"||supplierAuthUserId!==user.id))return;
      const orgResult=await db.from("organization_memberships").select("organization_id,role,status,organizations(id,name,organization_type,status)").eq("user_id",user.id).eq("status","active").in("role",["owner","admin","manager"]);
      if(orgResult.error)throw orgResult.error;
      const allMemberOrgs=(orgResult.data??[]).flatMap((m:any)=>Array.isArray(m.organizations)?m.organizations:m.organizations?[m.organizations]:[]).filter((o:Org)=>o.organization_type===(mode==="supplier"?"supplier":"retailer")) as Org[];
    setPendingOrgName(allMemberOrgs.find(o=>o.status==="pending")?.name??"");setPendingOrgId(allMemberOrgs.find(o=>o.status==="pending")?.id??"");
    const membershipOrgs=allMemberOrgs.filter(o=>o.status==="active"||(mode==="supplier"&&o.status==="pending"));
    setOrgs(membershipOrgs);if(!selectedOrg&&membershipOrgs[0])setSelectedOrg(membershipOrgs[0].id);
    if(mode==="supplier"&&view!=="group-buying")return;
    if(mode==="supplier"){
      const [skuResult,campaignResult]=await Promise.all([
        db.from("product_skus").select("id,sku_code,pack_size_label,mrp_paise,products(title)").eq("status","active").limit(500),
        membershipOrgs.length?db.from("supplier_group_buy_campaigns").select("id,supplier_organization_id,supplier_name,title,description,starts_at,ends_at,status").in("supplier_organization_id",membershipOrgs.map(o=>o.id)).order("created_at",{ascending:false}).limit(100):Promise.resolve({data:[],error:null})
      ]);
      if(skuResult.error)setError(skuResult.error.message);setSkus((skuResult.data??[]) as SKU[]);if(!skuChoice&&skuResult.data?.[0])setSkuChoice(skuResult.data[0].id);
      if(campaignResult.error)setError(campaignResult.error.message);const cs=(campaignResult.data??[]) as Campaign[];setCampaigns(cs);
      if(cs.length){const ir=await db.from("supplier_group_buy_items").select("id,campaign_id,sku_id,unit_price_paise,minimum_order_quantity,max_quantity_per_mart,product_skus(id,sku_code,pack_size_label,mrp_paise,products(title))").in("campaign_id",cs.map(c=>c.id));if(ir.error)setError(ir.error.message);setItems((ir.data??[]) as CampaignItem[]);
        const summariesNext:Record<string,any[]>={};for(const c of cs){const sr=await db.rpc("get_lokli_supplier_group_buy_summary",{p_campaign_id:c.id});if(sr.error)throw sr.error;summariesNext[c.id]=(sr.data??[]) as any[];}setSummaries(summariesNext);
      }else{setItems([]);setSummaries({});}
    }else{
      const [activeResult,bookingResult,skuResult]=await Promise.all([
        db.from("supplier_group_buy_campaigns").select("id,supplier_organization_id,supplier_name,title,description,starts_at,ends_at,status").eq("status","active").lte("starts_at",new Date().toISOString()).gt("ends_at",new Date().toISOString()).order("ends_at").limit(100),
        membershipOrgs.length?db.from("supplier_group_buy_bookings").select("id,campaign_id,status,booked_at").in("retailer_organization_id",membershipOrgs.map(o=>o.id)).order("booked_at",{ascending:false}).limit(200):Promise.resolve({data:[],error:null}),
        db.from("product_skus").select("id,sku_code,pack_size_label,mrp_paise,products(title)").eq("status","active").limit(500)
      ]);
      if(activeResult.error)setError(activeResult.error.message);if(bookingResult.error)setError(bookingResult.error.message);
      const bs=(bookingResult.data??[]) as RetailerBooking[];setRetailerBookings(bs);
      const activeCampaigns=(activeResult.data??[]) as Campaign[];
      const campaignIds=Array.from(new Set([...activeCampaigns.map(c=>c.id),...bs.map(b=>b.campaign_id)]));
      let cs=activeCampaigns;
      if(campaignIds.length){const allResult=await db.from("supplier_group_buy_campaigns").select("id,supplier_organization_id,supplier_name,title,description,starts_at,ends_at,status").in("id",campaignIds);if(allResult.error)setError(allResult.error.message);cs=(allResult.data??[]) as Campaign[];}
      setCampaigns(cs.sort((a,b)=>a.ends_at.localeCompare(b.ends_at)));
      if(skuResult.error)setError(skuResult.error.message);setSkus((skuResult.data??[]) as SKU[]);
      if(campaignIds.length){const [ir,br]=await Promise.all([
        db.from("supplier_group_buy_items").select("id,campaign_id,sku_id,unit_price_paise,minimum_order_quantity,max_quantity_per_mart,product_skus(id,sku_code,pack_size_label,mrp_paise,products(title))").in("campaign_id",campaignIds),
        bs.length?db.from("supplier_group_buy_booking_items").select("id,booking_id,campaign_item_id,sku_id,quantity,unit_price_paise,product_skus(id,sku_code,pack_size_label,mrp_paise,products(title))").in("booking_id",bs.map(b=>b.id)):Promise.resolve({data:[],error:null})
      ]);if(ir.error)setError(ir.error.message);if(br.error)setError(br.error.message);setItems((ir.data??[]) as CampaignItem[]);setRetailerBookingItems((br.data??[]) as RetailerBookingItem[]);}
      else{setItems([]);setRetailerBookingItems([]);}
    }
    }catch(error){
      setError(error instanceof Error?error.message:"The supplier workspace could not be loaded. Please retry.");
    }finally{
      setLoading(false);
    }
  },[user,mode,view,selectedOrg,skuChoice,supplierAuthState,supplierAuthUserId]);
  useEffect(()=>{void load();},[load]);
  useEffect(()=>{
    if(mode!=="supplier")return;
    if(!user){setSupplierAuthUserId(null);setSupplierAuthState("signed-out");setSupplierAuthError("");return;}
    let active=true;
    setSupplierAuthUserId(null);setSupplierAuthState("checking");setSupplierAuthError("");
    void getSupabaseClient().functions.invoke("lokli-supplier-test-accounts",{body:{action:"status"}})
      .then(({data,error:invokeError})=>{
        if(!active)return;
        if(invokeError)throw invokeError;
        if(data?.status!=="active")throw new Error(data?.error??"An active Admin-issued supplier login was not found.");
        setSupplierAuthUserId(user.id);
        setSupplierAuthState(data.mustChangePassword===true?"must-change":"ready");
      })
      .catch(cause=>{
        if(!active)return;
        setSupplierAuthUserId(user.id);
        setSupplierAuthError(cause instanceof Error?cause.message:"Supplier account verification failed.");
        setSupplierAuthState("error");
      });
    return()=>{active=false;};
  },[mode,user?.id]);
  const changeSupplierPassword=async(event:React.FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setSupplierAuthError("");
    if(newSupplierPassword.length<8){setSupplierAuthError("Use at least 8 characters for the new password.");return;}
    if(newSupplierPassword!==confirmSupplierPassword){setSupplierAuthError("New password and confirmation do not match.");return;}
    setPasswordChangeBusy(true);
    try{
      const {data,error:invokeError}=await getSupabaseClient().functions.invoke("lokli-supplier-test-accounts",{body:{action:"change_password",newPassword:newSupplierPassword}});
      if(invokeError)throw invokeError;
      if(data?.success!==true)throw new Error(data?.error??"Password could not be changed.");
      setNewSupplierPassword("");setConfirmSupplierPassword("");setSupplierAuthUserId(user?.id??null);setSupplierAuthState("ready");setSupplierAuthError("");
    }catch(cause){setSupplierAuthError(cause instanceof Error?cause.message:"Password could not be changed. Please retry.");}
    finally{setPasswordChangeBusy(false);}
  };
  const registerSupplier=async()=>{
    const businessName=newOrgName.trim();
    if(!user){setError("Sign in before registering a supplier organisation.");return;}
    if(businessName.length<2){setError("Enter your supplier business name.");return;}
    setBusy("register");setError("");
    try{
      const {error:rpcError}=await getSupabaseClient().rpc("create_lokli_organization",{
        p_name:businessName,
        p_organization_type:"supplier",
        p_legal_name:legalName.trim()||null,
        p_gstin:gstin.trim().toUpperCase()||null
      });
      if(rpcError)throw rpcError;
      setPendingOrgName(businessName);
      setNewOrgName("");
      await load();
    }catch(error){
      setError(error instanceof Error?error.message:"Supplier registration could not be submitted. Please try again.");
    }finally{
      setBusy(null);
    }
  };
  const addSku=()=>{const s=skus.find(x=>x.id===skuChoice);if(!s||drafts.some(x=>x.sku_id===s.id))return;setDrafts(v=>[...v,{sku_id:s.id,label:productName(s)+" · "+(s.pack_size_label??s.sku_code),unit_price:"",minimum:"1",max:""}]);};
  const updateDraft=(id:string,field:"unit_price"|"minimum"|"max",value:string)=>setDrafts(v=>v.map(x=>x.sku_id===id?{...x,[field]:value}:x));
  const publish=async()=>{
    const start=new Date(startsAt),end=new Date(endsAt);if(!user||!selectedOrg||title.trim().length<3||drafts.length===0||Number.isNaN(start.getTime())||Number.isNaN(end.getTime())||end<=start||end<=new Date()){setError("Choose a supplier organisation, title, products and a valid expiry.");return;}
    for(const d of drafts){if(!Number.isFinite(Number(d.unit_price))||Number(d.unit_price)<=0||!Number.isFinite(Number(d.minimum))||Number(d.minimum)<=0||(d.max!==""&&(!Number.isFinite(Number(d.max))||Number(d.max)<Number(d.minimum)))){setError("Enter a valid wholesale price, MOQ and optional per-mart maximum for every SKU.");return;}}
    setBusy("publish");setError("");const payload=drafts.map(d=>({sku_id:d.sku_id,unit_price_paise:Math.round(Number(d.unit_price)*100),minimum_order_quantity:Number(d.minimum),max_quantity_per_mart:d.max===""?null:Number(d.max)}));
    try{
      const {error:rpcError}=await getSupabaseClient().rpc(editingCampaignId?"update_lokli_supplier_group_buy_campaign":"create_lokli_supplier_group_buy_campaign",editingCampaignId?{p_campaign_id:editingCampaignId,p_title:title.trim(),p_description:description.trim()||null,p_starts_at:start.toISOString(),p_ends_at:end.toISOString(),p_items:payload}:{p_supplier_organization_id:selectedOrg,p_title:title.trim(),p_description:description.trim()||null,p_starts_at:start.toISOString(),p_ends_at:end.toISOString(),p_items:payload});
      if(rpcError)throw rpcError;
      setTitle("");setDescription("");setDrafts([]);setEditingCampaignId(null);
      await load();
    }catch(error){setError(error instanceof Error?error.message:"The supplier campaign could not be published. Please retry.");}
    finally{setBusy(null);}
  };
  const editCampaign=(campaign:Campaign)=>{
    setEditingCampaignId(campaign.id);setSelectedOrg(campaign.supplier_organization_id);setTitle(campaign.title);setDescription(campaign.description??"");
    const local=(value:string)=>{const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
    setStartsAt(local(campaign.starts_at));setEndsAt(local(campaign.ends_at));
    setDrafts(items.filter(item=>item.campaign_id===campaign.id).map(item=>({sku_id:item.sku_id,label:productName(itemSku(item))+" · "+(itemSku(item)?.pack_size_label??itemSku(item)?.sku_code??"SKU"),unit_price:String(Number(item.unit_price_paise)/100),minimum:String(item.minimum_order_quantity),max:item.max_quantity_per_mart==null?"":String(item.max_quantity_per_mart)})));
    setError("");
  };
  const cancelCampaignEdit=()=>{setEditingCampaignId(null);setTitle("");setDescription("");setDrafts([]);};
  const editingHasBookings=Boolean(editingCampaignId&&(summaries[editingCampaignId]??[]).length>0);
  const retailerPartners=Object.values(summaries).flat().reduce((acc:any[],booking:any)=>{
    const id=String(booking.retailer_organization_id??"");
    if(!id)return acc;
    const existing=acc.find(x=>x.id===id);
    if(existing){existing.bookings+=1;if(new Date(booking.booked_at)>new Date(existing.lastBookedAt)){existing.lastBookedAt=booking.booked_at;existing.lastStatus=booking.status;}return acc;}
    acc.push({id,name:String(booking.retailer_name??"Retailer organisation"),bookings:1,lastBookedAt:booking.booked_at,lastStatus:booking.status});
    return acc;
  },[]).sort((a:any,b:any)=>new Date(b.lastBookedAt).getTime()-new Date(a.lastBookedAt).getTime());
  const visibleRetailerPartners=retailerPartners.filter((partner:any)=>partner.name.toLowerCase().includes(partnerQuery.trim().toLowerCase()));
  if(mode==="supplier"&&!user)return <div className="min-h-screen bg-[#f7f8f4] text-[#20382c]"><PlatformTopbar role="supplier"/><main className="mx-auto max-w-xl px-4 py-12"><div className="rounded-2xl border border-[#dbe0d7] bg-white p-6"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#6d836f]">LOKLI · Supplier network</p><h1 className="mt-2 text-2xl font-semibold">Supplier sign in</h1><p className="mt-2 text-sm text-[#68756b]">Enter the unique Supplier Login ID and temporary password issued by Lokli Company Admin.</p><p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">Forgot your Login ID or password? Contact Lokli Company Admin and ask them to use Supplier Management → Reset Login & Password. Your supplier business data and orders will remain unchanged.</p><form className="mt-5 space-y-3" onSubmit={async event=>{event.preventDefault();setLoginError("");setLoginBusy(true);try{const result=await getSupabaseClient().auth.signInWithPassword({email:loginUsername.trim().toLowerCase()+"@suppliers.lokli.test",password:loginPassword});if(result.error)setLoginError(result.error.message);}catch(error){setLoginError(error instanceof Error?error.message:"Supplier sign-in failed.");}finally{setLoginBusy(false);}}}><label className="block text-xs font-semibold">Supplier Login ID<input required minLength={4} maxLength={32} autoCapitalize="characters" autoComplete="username" value={loginUsername} onChange={event=>setLoginUsername(event.target.value.toUpperCase())} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-mono tracking-wider"/></label><label className="block text-xs font-semibold">Temporary / current password<input required type="password" autoComplete="current-password" value={loginPassword} onChange={event=>setLoginPassword(event.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm"/></label>{loginError?<p role="alert" className="rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{loginError}</p>:null}<button type="submit" disabled={loginBusy||!/^[A-Za-z0-9._-]{4,32}$/.test(loginUsername.trim())||!loginPassword} className="w-full rounded-full px-5 py-3 text-xs font-bold ink-button disabled:opacity-50">{loginBusy?"Signing in…":"Sign in to Supplier workspace"}</button></form><Link href="/" className="mt-5 inline-flex text-xs font-semibold text-[#58715e]">Back to Lokli home</Link></div></main></div>;
  if(mode==="supplier"&&user&&(supplierAuthUserId!==user.id||supplierAuthState==="checking"))return <div className="min-h-screen grid place-items-center bg-[#f7f8f4] text-sm text-[#68756b]">Verifying supplier account…</div>;
  if(mode==="supplier"&&user&&supplierAuthUserId===user.id&&(supplierAuthState==="must-change"||supplierAuthState==="change-password"))return <div className="min-h-screen bg-[#f7f8f4] text-[#20382c]"><PlatformTopbar role="supplier"/><main className="mx-auto max-w-xl px-4 py-12"><div className="rounded-2xl border border-[#dbe0d7] bg-white p-6"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#6d836f]">LOKLI · Supplier account security</p><h1 className="mt-2 text-2xl font-semibold">{supplierAuthState==="must-change"?"Set your new password":"Change your password"}</h1><p className="mt-2 text-sm text-[#68756b]">{supplierAuthState==="must-change"?"This is your first login. Change the temporary password issued by Lokli Company Admin before opening the Supplier workspace.":"Choose a new password for your Supplier Login ID."}</p><form className="mt-5 space-y-3" onSubmit={changeSupplierPassword}><label className="block text-xs font-semibold">New password<input required minLength={8} maxLength={72} type="password" autoComplete="new-password" value={newSupplierPassword} onChange={event=>setNewSupplierPassword(event.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm"/></label><label className="block text-xs font-semibold">Confirm new password<input required minLength={8} maxLength={72} type="password" autoComplete="new-password" value={confirmSupplierPassword} onChange={event=>setConfirmSupplierPassword(event.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm"/></label>{supplierAuthError?<p role="alert" className="rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{supplierAuthError}</p>:null}<button type="submit" disabled={passwordChangeBusy||newSupplierPassword.length<8||newSupplierPassword!==confirmSupplierPassword} className="w-full rounded-full px-5 py-3 text-xs font-bold ink-button disabled:opacity-50">{passwordChangeBusy?"Saving password…":"Save new password"}</button></form>{supplierAuthState==="change-password"?<button type="button" onClick={()=>setSupplierAuthState("ready")} className="mt-4 text-xs font-semibold text-[#58715e]">Cancel</button>:null}<button type="button" onClick={()=>void signOut()} className="mt-4 ml-4 text-xs font-semibold text-[#58715e]">Sign out</button></div></main></div>;
  if(mode==="supplier"&&user&&supplierAuthUserId===user.id&&supplierAuthState==="error")return <div className="min-h-screen grid place-items-center bg-[#f7f8f4] p-5"><div className="max-w-md rounded-2xl border border-[#dbe0d7] bg-white p-6"><h1 className="text-xl font-semibold">Supplier account unavailable</h1><p className="mt-2 text-sm text-[#68756b]">{supplierAuthError}</p><button type="button" onClick={()=>void signOut()} className="mt-4 rounded-full bg-[#244b36] px-5 py-2.5 text-xs font-semibold text-white">Sign out</button></div></div>;
  const book=async(c:Campaign)=>{
    if(!selectedOrg){setError("Select your retailer organisation before booking.");return;}
    const lines=items.filter(i=>i.campaign_id===c.id).map(i=>({campaign_item_id:i.id,quantity:Number(quantities[i.id]||0)})).filter(x=>x.quantity>0);
    if(!lines.length){setError("Enter quantity for at least one product.");return;}
    for(const line of lines){const item=items.find(i=>i.id===line.campaign_item_id)!;if(line.quantity<Number(item.minimum_order_quantity)){setError("Each selected SKU must meet its MOQ.");return;}if(item.max_quantity_per_mart!==null&&line.quantity>Number(item.max_quantity_per_mart)){setError("Quantity exceeds supplier's per-mart limit.");return;}}
    setBusy(c.id);setError("");
    try{
      const {error:rpcError}=await getSupabaseClient().rpc("book_lokli_supplier_group_buy",{p_campaign_id:c.id,p_retailer_organization_id:selectedOrg,p_items:lines});
      if(rpcError)throw rpcError;
      setQuantities(v=>{const n={...v};for(const x of lines)n[x.campaign_item_id]="";return n;});
      await load();
    }catch(error){setError(error instanceof Error?error.message:"The supplier group-buy booking could not be completed. Please retry.");}
    finally{setBusy(null);}
  };
  const workspaceContent = <div className="min-h-screen bg-[#f7f8f4] text-[#20382c]">{mode==="retailer"?<PlatformTopbar role={mode}/>:null}<main className="mx-auto max-w-6xl px-4 py-7 sm:px-7">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#6d836f]">LOKLI · Supplier network</p><h1 className="mt-2 text-3xl font-semibold">{mode==="retailer"?"Supplier offers":({dashboard:"Supplier Dashboard",profile:"Business Profile & Documents",rfq:"RFQ & Quotations",catalogue:"Product Catalogue","price-lists":"Price Lists & Pricing","trade-terms":"Retailer Trade Terms","group-buying":"Wholesale & Bulk Deals","purchase-orders":"Purchase Orders & Dispatch",warehouse:"Warehouse & Inventory",quality:"Quality & Compliance",invoices:"Invoices & Payments",returns:"Returns & Claims",analytics:"Analytics & Reports",retailers:"Retailer Network",notifications:"Notifications"} as Record<string,string>)[view]??"Supplier workspace"}</h1><p className="mt-2 max-w-2xl text-sm text-[#68756b]">{mode==="supplier"?"Publish wholesale deals for multiple marts and track consolidated demand.":"Supplier-created wholesale campaigns for your mart. Manufacturer volume pricing is available in the separate Manufacturer Bulk Offers segment."}</p></div><div className="flex flex-wrap gap-2">{mode==="supplier"&&user?<button type="button" onClick={()=>{setNewSupplierPassword("");setConfirmSupplierPassword("");setSupplierAuthState("change-password");}} className="rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold">Change password</button>:null}<Link href="/support" className="rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold">Help & disputes</Link><Link href={mode==="supplier"?"/supplier":"/retailer"} className="rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold">Back to workspace</Link></div></div>
    {mode==="retailer"?<nav aria-label="Retailer bulk offer categories" className="mt-5 flex flex-wrap gap-2"><span className="rounded-full bg-[#1d4837] px-4 py-2 text-xs font-semibold text-white">Supplier offers</span><Link href="/retailer/manufacturer-bulk-offers" className="rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold text-[#52665a]">Manufacturer bulk offers</Link><Link href="/retailer/purchasing" className="rounded-full border border-[#cbd8c8] bg-white px-4 py-2 text-xs font-semibold text-[#52665a]">Purchasing</Link></nav>:null}
    {mode==="retailer"&&user&&orgs.length>0?<RetailerRfqWorkspace orgs={orgs}/>:null}
    {mode==="supplier"&&user&&orgs.length>0?<>{view==="dashboard"?(<section id="supplier-dashboard" hidden={view!=="dashboard"} className="scroll-mt-24"><SupplierDashboard orgs={orgs}/></section>):null}{view==="rfq"?(<section id="supplier-rfq" hidden={view!=="rfq"} className="scroll-mt-24"><SupplierRfqWorkspace orgs={orgs}/></section>):null}{view==="notifications"?(<div id="supplier-notifications-panel" hidden={view!=="notifications"} className="scroll-mt-24"><SupplierNotifications/></div>):null}</>:null}{error?<p role="alert" className="mt-4 rounded-xl bg-[#fff1e8] p-3 text-xs text-[#9a4934]">{error}</p>:null}
    {!user?<div className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-6"><h2 className="font-semibold">Sign in to your supplier workspace</h2><p className="mt-1 text-sm text-[#68756b]">Existing supplier? Sign in to manage wholesale offers, retailer orders, dispatches and invoices. New supplier? Create an account and submit your business for Lokli verification.</p><Link href="/auth?next=/supplier" className="mt-4 inline-flex rounded-full px-5 py-3 text-xs font-bold ink-button">Sign in / Create supplier account</Link></div>:loading?<div className="mt-6 rounded-2xl bg-white p-6 text-sm">Loading supplier network…</div>:orgs.length===0?<div className="mt-6 rounded-2xl border border-dashed border-[#cbd8c8] bg-white p-8"><Building2 className="h-6 w-6 text-[#6d836f]"/><h2 className="mt-3 font-semibold">No active {mode==="supplier"?"supplier":"retailer"} organisation found</h2>{mode==="supplier"?(pendingOrgName?<><p className="mt-2 text-sm text-[#68756b]">Your supplier registration <strong>{pendingOrgName}</strong> is pending Lokli verification. Campaign publishing will unlock after approval.</p>{pendingOrgId&&user?<SupplierOnboardingDocuments organizationId={pendingOrgId} userId={user.id}/>:null}</>:<><p className="mt-1 text-sm text-[#68756b]">Register your supplier organisation. It will remain pending until Lokli verifies it.</p><div className="mt-4 grid max-w-xl gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Business name<input value={newOrgName} onChange={e=>setNewOrgName(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label><label className="text-xs font-semibold">Legal name (optional)<input value={legalName} onChange={e=>setLegalName(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label><label className="text-xs font-semibold sm:col-span-2">GSTIN (optional)<input value={gstin} onChange={e=>setGstin(e.target.value.toUpperCase())} maxLength={15} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label></div><button onClick={()=>void registerSupplier()} disabled={busy==="register"} className="mt-4 rounded-full px-5 py-3 text-xs font-bold ink-button disabled:opacity-50">{busy==="register"?"Submitting…":"Submit supplier registration"}</button></>):<p className="mt-2 text-sm text-[#68756b]">Create or activate your retailer organisation first.</p>}</div>:mode==="supplier"?<>
      {view==="profile"?(<div id="supplier-business-profile" hidden={view!=="profile"} className="scroll-mt-24"><SupplierOnboardingDocuments organizationId={selectedOrg} userId={user.id}/></div>):null}<div id="supplier-price-management" className="mt-6">{view==="price-lists"?(<div id="supplier-price-lists" hidden={view!=="price-lists"} className="scroll-mt-24"><SupplierPriceListWorkspace mode="supplier" orgs={orgs}/></div>):null}{view==="trade-terms"?(<div id="supplier-trade-terms" hidden={view!=="trade-terms"} className="mt-6 scroll-mt-24"><SupplierTradeTermsPanel mode="supplier" orgs={orgs}/></div>):null}</div>{view==="group-buying"?(<div hidden={view!=="group-buying"} className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-5"><label className="text-xs font-semibold text-[#52665a]">Supplier organisation<select value={selectedOrg} onChange={e=>setSelectedOrg(e.target.value)} className="mt-1 w-full max-w-md rounded-xl border border-[#d9ddd3] bg-white px-3 py-2.5 text-sm">{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label><h2 className="mt-5 font-semibold">{editingCampaignId?"Edit wholesale group offer":"Publish a wholesale group offer"}</h2>{editingHasBookings?<p className="mt-2 rounded-lg bg-[#fff7e6] p-2 text-[11px] text-[#8a6834]">This campaign already has retailer bookings. Its products and prices are locked; you can still update the title, description and schedule.</p>:null}<div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-[#52665a] sm:col-span-2">Campaign title<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={160} placeholder="e.g. Monthly staples bulk buy" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label><label className="text-xs font-semibold text-[#52665a] sm:col-span-2">Description<input value={description} onChange={e=>setDescription(e.target.value)} maxLength={2000} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label><label className="text-xs font-semibold text-[#52665a]">Starts at<input type="datetime-local" value={startsAt} onChange={e=>setStartsAt(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label><label className="text-xs font-semibold text-[#52665a]">Auto close at<input type="datetime-local" value={endsAt} onChange={e=>setEndsAt(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label></div><div className="mt-4 flex gap-2"><select value={skuChoice} onChange={e=>setSkuChoice(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-[#d9ddd3] bg-white px-3 py-2.5 text-xs">{skus.map(s=><option key={s.id} value={s.id}>{productName(s)} · {s.pack_size_label??s.sku_code}</option>)}</select><button onClick={addSku} disabled={!skus.length||editingHasBookings} className="rounded-xl border border-[#cbd8c8] px-4 text-xs font-bold">Add SKU</button></div><div className="mt-3 space-y-2">{drafts.map(d=><div key={d.sku_id} className="rounded-xl bg-[#f7f8f4] p-3"><div className="flex items-center justify-between"><p className="text-sm font-semibold">{d.label}</p><button disabled={editingHasBookings} onClick={()=>setDrafts(v=>v.filter(x=>x.sku_id!==d.sku_id))} aria-label="Remove SKU"><Trash2 className="h-4 w-4 text-[#9a4934]"/></button></div><div className="mt-2 grid grid-cols-3 gap-2"><label className="text-[10px] font-semibold">Wholesale price ₹<input type="number" min="0.01" step="0.01" value={d.unit_price} disabled={editingHasBookings} onChange={e=>updateDraft(d.sku_id,"unit_price",e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[10px] font-semibold">MOQ / mart<input type="number" min="0.001" step="0.001" value={d.minimum} disabled={editingHasBookings} onChange={e=>updateDraft(d.sku_id,"minimum",e.target.value)} className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label><label className="text-[10px] font-semibold">Max / mart<input type="number" min="0.001" step="0.001" value={d.max} disabled={editingHasBookings} onChange={e=>updateDraft(d.sku_id,"max",e.target.value)} placeholder="No cap" className="mt-1 w-full rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm font-normal"/></label></div></div>)}</div><button disabled={busy==="publish"||!drafts.length} onClick={()=>void publish()} className="mt-4 inline-flex items-center gap-2 rounded-full px-5 py-3 text-xs font-bold ink-button disabled:opacity-50"><PlusCircle className="h-4 w-4"/>{busy==="publish"?(editingCampaignId?"Saving…":"Publishing…"):editingCampaignId?"Save campaign changes":"Publish supplier offer"}</button>{editingCampaignId?<button type="button" onClick={cancelCampaignEdit} className="ml-2 rounded-full border border-[#cbd8c8] bg-white px-4 py-3 text-xs font-semibold">Cancel edit</button>:null}</div>
      {view==="catalogue"?():null}<div id="supplier-product-catalogue" hidden={view!=="catalogue"} className="scroll-mt-24"><SupplierProductSubmission orgs={orgs}/></div>):null}{view==="warehouse"?(<div id="supplier-warehouse" hidden={view!=="warehouse"} className="scroll-mt-24"><SupplierWarehouseInventory orgs={orgs}/></div>):null}{view==="group-buying"?(<section id="supplier-group-buying" hidden={view!=="group-buying"} className="mt-6 scroll-mt-24 space-y-3"><h2 className="font-semibold">Your supplier offers & mart bookings</h2>{campaigns.length===0?<div className="rounded-2xl bg-white p-5 text-sm text-[#68756b]">No supplier campaigns yet.</div>:campaigns.map(c=><article key={c.id} className="rounded-2xl border border-[#dbe0d7] bg-white p-5"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold">{c.title}</h3><p className="mt-1 text-[11px] text-[#68756b]">{c.supplier_name}</p><p className="mt-1 text-xs text-[#68756b]">Closes {new Date(c.ends_at).toLocaleString("en-IN")} · {c.status}</p></div><span className="text-xs text-[#68756b]">{(summaries[c.id]??[]).length} mart bookings</span></div>{c.status!=="completed"&&c.status!=="cancelled"&&new Date(c.ends_at)>new Date()?<button type="button" onClick={()=>editCampaign(c)} className="mt-3 rounded-full border border-[#cbd8c8] px-3 py-2 text-[10px] font-semibold">Edit / reschedule</button>:null}<div className="mt-3 space-y-2">{items.filter(i=>i.campaign_id===c.id).map(i=><p key={i.id} className="text-xs text-[#68756b]">{productName(itemSku(i))} · {money(i.unit_price_paise)} · MOQ {i.minimum_order_quantity}</p>)}</div>{(summaries[c.id]??[]).map((b:any)=><div key={b.booking_id} className="mt-3 rounded-xl bg-[#f7f8f4] p-3"><p className="text-sm font-semibold">{b.retailer_name??"Retailer organisation"}</p>{(b.items??[]).map((x:any)=><p key={x.sku_id} className="mt-1 text-xs text-[#68756b]">{x.product_name} · {x.quantity} × {money(x.unit_price_paise)}</p>)}</div>)}</article>)}</section>):null}
    {view==="retailers"?(<section id="supplier-retailer-network" hidden={view!=="retailers"} className="mt-6 space-y-3" aria-labelledby="supplier-retailer-partners">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 id="supplier-retailer-partners" className="font-semibold">Retailer partners</h2><p className="mt-1 text-xs text-[#68756b]">Marts that have booked your wholesale campaigns</p></div>
        <input value={partnerQuery} onChange={e=>setPartnerQuery(e.target.value)} placeholder="Search retailer name" aria-label="Search retailer partners" className="w-full max-w-xs rounded-xl border border-[#d9ddd3] bg-white px-3 py-2.5 text-xs"/>
      </div>
      {visibleRetailerPartners.length===0?<div className="rounded-2xl border border-dashed border-[#cbd8c8] bg-white p-5 text-sm text-[#68756b]">{retailerPartners.length?"No retailer matches your search.":"Retailer partners will appear here after a mart books one of your offers."}</div>:<div className="grid gap-3 md:grid-cols-2">{visibleRetailerPartners.map((partner:any)=><article key={partner.id} className="rounded-2xl border border-[#dbe0d7] bg-white p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="truncate text-sm font-semibold">{partner.name}</h3><p className="mt-1 text-[10px] text-[#68756b]">Latest booking · {new Date(partner.lastBookedAt).toLocaleDateString("en-IN")}</p></div><span className="shrink-0 rounded-full bg-[#eef4e9] px-2.5 py-1 text-[10px] font-semibold text-[#42604b]">{partner.bookings} bookings</span></div><p className="mt-3 text-[11px] text-[#68756b]">Latest booking status: <strong className="capitalize text-[#20382c]">{String(partner.lastStatus).replaceAll("_"," ")}</strong></p></article>)}</div>}
    </section>):null}
    </>:<>
      <SupplierPriceListWorkspace mode="retailer" orgs={orgs}/><SupplierTradeTermsPanel mode="retailer" orgs={orgs}/><div className="mt-6 rounded-2xl border border-[#dbe0d7] bg-white p-5"><label className="text-xs font-semibold text-[#52665a]">Book for retailer organisation<select value={selectedOrg} onChange={e=>setSelectedOrg(e.target.value)} className="mt-1 w-full max-w-md rounded-xl border border-[#d9ddd3] bg-white px-3 py-2.5 text-sm">{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label></div>
      {campaigns.length===0?<div className="mt-5 rounded-2xl bg-white p-6 text-sm text-[#68756b]">No active supplier bulk offers right now.</div>:<div className="mt-5 grid gap-4 lg:grid-cols-2">{campaigns.map(c=><article key={c.id} className="rounded-2xl border border-[#dbe0d7] bg-white p-5"><p className="text-[10px] font-bold uppercase tracking-wide text-[#6d836f]">Supplier network offer</p><h2 className="mt-1 text-lg font-semibold">{c.title}</h2><p className="mt-1 text-[11px] text-[#68756b]">{c.supplier_name}</p>{c.description?<p className="mt-1 text-xs text-[#68756b]">{c.description}</p>:null}<div className="mt-4 space-y-3">{items.filter(i=>i.campaign_id===c.id).map(i=>{const isOpen=c.status==="active"&&new Date(c.ends_at)>new Date();return <div key={i.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0e9] pt-3"><div><p className="text-sm font-semibold">{productName(itemSku(i))}</p><p className="text-xs text-[#68756b]">{money(i.unit_price_paise)} / unit · MOQ {i.minimum_order_quantity}{i.max_quantity_per_mart?" · Max "+i.max_quantity_per_mart:""}</p></div>{isOpen?<input aria-label={"Quantity for "+productName(itemSku(i))} type="number" min={i.minimum_order_quantity} max={i.max_quantity_per_mart??undefined} step="0.001" value={quantities[i.id]??""} onChange={e=>setQuantities(v=>({...v,[i.id]:e.target.value}))} placeholder="Qty" className="w-28 rounded-lg border border-[#d9ddd3] px-2 py-2 text-sm"/>:null}</div>;})}</div>{retailerBookings.filter(b=>b.campaign_id===c.id).map(b=><div key={b.id} className="mt-3 rounded-xl bg-[#f1f5ed] p-3"><p className="text-xs font-semibold">Your booking · {b.status} · {new Date(b.booked_at).toLocaleString("en-IN")}</p>{retailerBookingItems.filter(x=>x.booking_id===b.id).map(x=><p key={x.id} className="mt-1 text-xs text-[#68756b]">{productName(Array.isArray(x.product_skus)?x.product_skus[0]:x.product_skus)} · {x.quantity} × {money(x.unit_price_paise)}</p>)}</div>)}<div className="mt-4 flex items-center justify-between gap-3 text-xs text-[#68756b]"><span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5"/>{c.status==="completed"?"Closed": "Ends"} {new Date(c.ends_at).toLocaleDateString("en-IN")}</span>{c.status==="active"&&new Date(c.ends_at)>new Date()?<button disabled={busy===c.id||!selectedOrg} onClick={()=>void book(c)} className="rounded-full px-4 py-2.5 text-xs font-bold ink-button disabled:opacity-50">{busy===c.id?"Booking…":"Book for my mart"}</button>:<span className="rounded-full bg-[#f1f5ed] px-3 py-1.5 text-xs font-semibold capitalize">{c.status}</span>}</div></article>)}</div>}
    </>}
    {["purchase-orders","quality","invoices","returns","analytics"].includes(view)?(<div id="supplier-purchase-orders" hidden={!["purchase-orders","quality","invoices","returns","analytics"].includes(view)}><SupplierProcurementPanel mode={mode} orgs={orgs} view={view}/></div>):null}
    <p hidden={view!=="group-buying"} className="mt-8 flex items-center gap-2 text-[11px] text-[#778077]"><Boxes className="h-4 w-4"/>Booking is the purchase commitment. PO confirmation, dispatch and GRN are tracked separately; payment is not collected in this workflow.</p>
  </main></div>;
  return mode==="supplier"?<SupplierWorkspaceShell companyName={orgs[0]?.name??"Supplier workspace"} email={user?.email??""}>{workspaceContent}</SupplierWorkspaceShell>:workspaceContent;
}
