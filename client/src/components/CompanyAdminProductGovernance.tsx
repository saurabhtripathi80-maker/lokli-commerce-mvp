import React, { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type Category={id:string;name:string;slug:string;parent_id:string|null;is_active:boolean;product_count:number};
type Brand={id:string;name:string;is_active:boolean;product_count:number};
type Supplier={id:string;name:string};
type Product={id:string;title:string;brand_name:string|null;owner_store_id:string|null};
type Mapping={id:string;supplier_organization_id:string;supplier_name:string;supplier_product_name:string;supplier_sku:string|null;lokli_product_id:string;lokli_product_name:string;status:string};
type MatchProduct={id:string;title:string;brand_name:string|null;store_id:string|null;store_name:string|null;status:string};
type MatchGroup={normalized_title:string;normalized_brand:string;product_title:string;brand_name:string;listing_count:number;store_count:number;products:MatchProduct[]};
type ConfirmedMatch={id:string;canonical_product_id:string;matched_product_id:string;canonical_title:string;matched_title:string;reason:string};
type Snapshot={categories:Category[];brands:Brand[];suppliers:Supplier[];products:Product[];supplier_mappings:Mapping[];confirmed_matches:ConfirmedMatch[]};

const field="w-full rounded-lg border border-[#dce3d8] bg-white px-3 py-2 text-xs outline-none focus:border-[#65866c]";
const action="rounded-lg border border-[#dce3d8] px-3 py-2 text-xs font-semibold text-[#315e45] disabled:opacity-50";
const tabs=["Categories","Brands","Product Matching","Supplier Mapping"] as const;
type Tab=typeof tabs[number];

export default function CompanyAdminProductGovernance(){
 const [tab,setTab]=useState<Tab>("Categories");
 const [data,setData]=useState<Snapshot>({categories:[],brands:[],suppliers:[],products:[],supplier_mappings:[],confirmed_matches:[]});
 const [matches,setMatches]=useState<MatchGroup[]>([]);
 const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const [categoryId,setCategoryId]=useState("");const [categoryName,setCategoryName]=useState("");const [parentId,setParentId]=useState("");const [categoryActive,setCategoryActive]=useState(true);
 const [brandId,setBrandId]=useState("");const [brandName,setBrandName]=useState("");const [brandActive,setBrandActive]=useState(true);
 const [taxonomyProductId,setTaxonomyProductId]=useState("");const [taxonomyCategoryId,setTaxonomyCategoryId]=useState("");const [taxonomyBrandId,setTaxonomyBrandId]=useState("");
 const [supplierId,setSupplierId]=useState("");const [supplierProductName,setSupplierProductName]=useState("");const [supplierSku,setSupplierSku]=useState("");const [lokliProductId,setLokliProductId]=useState("");
 const [matchChoices,setMatchChoices]=useState<Record<string,{canonical:string;matched:string;reason:string}>>({});
 const client=getSupabaseClient();
 const refresh=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const [catalogue,dupes]=await Promise.all([
    client.rpc("admin_list_product_governance"),
    client.rpc("admin_list_product_match_candidates",{p_limit:100})
   ]);
   if(catalogue.error)throw catalogue.error;if(dupes.error)throw dupes.error;
   setData(catalogue.data as Snapshot);setMatches((dupes.data??[]) as MatchGroup[]);
  }catch(e){setError(e instanceof Error?e.message:"Unable to load product governance data.");}
  finally{setLoading(false);}
 },[client]);
 useEffect(()=>{void refresh();},[refresh]);
 const save=async(fn:string,args:Record<string,unknown>,success:string)=>{
  setBusy(true);setError("");setNotice("");
  try{const {error}=await client.rpc(fn,args);if(error)throw error;setNotice(success);await refresh();}
  catch(e){setError(e instanceof Error?e.message:"Unable to save this change.");}
  finally{setBusy(false);}
 };
 const resetCategory=()=>{setCategoryId("");setCategoryName("");setParentId("");setCategoryActive(true);};
 const resetBrand=()=>{setBrandId("");setBrandName("");setBrandActive(true);};
 
 return <section className="mt-5 rounded-2xl border border-[#e3eae2] bg-[#fbfdfb] p-4 sm:p-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-semibold text-[#244a32]">Product Catalogue Governance</h3><p className="mt-1 text-[11px] text-[#87948a]">Manage shared catalogue references, review duplicate identities and map supplier products. Retailer prices and stock are not changed here.</p></div><button type="button" className={action} onClick={()=>void refresh()} disabled={loading}>{loading?"Refreshing…":"Refresh"}</button></div>
  <div className="mt-4 flex flex-wrap gap-2">{tabs.map(t=><button type="button" key={t} onClick={()=>setTab(t)} className={"rounded-lg px-3 py-2 text-xs font-semibold "+(tab===t?"bg-[#315e45] text-white":"border border-[#dce3d8] bg-white text-[#53665a]")}>{t}</button>)}</div>
  {error?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-800">{error}</p>:null}
  {notice?<p role="status" className="mt-3 rounded-lg bg-[#f2f8f1] p-3 text-xs text-[#315e45]">{notice}</p>:null}
  {loading?<p className="py-8 text-xs text-[#87948a]">Loading governance records…</p>:<>
   {tab==="Categories"?<div className="mt-4 space-y-3">
    <div className="rounded-xl border border-[#e5ece4] bg-white p-3"><p className="mb-3 text-xs font-semibold">{categoryId?"Edit category":"Add category / subcategory"}</p><div className="grid gap-2 md:grid-cols-3"><input className={field} value={categoryName} onChange={e=>setCategoryName(e.target.value)} placeholder="Category name"/><select className={field} value={parentId} onChange={e=>setParentId(e.target.value)}><option value="">Top-level category</option>{data.categories.filter(c=>c.id!==categoryId&&c.is_active).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><select className={field} value={categoryActive?"true":"false"} onChange={e=>setCategoryActive(e.target.value==="true")}><option value="true">Active</option><option value="false">Inactive</option></select></div><div className="mt-3 flex gap-2"><button className={action} disabled={busy||!categoryName.trim()} onClick={()=>void save("admin_save_product_category",{p_id:categoryId||null,p_name:categoryName,p_parent_id:parentId||null,p_is_active:categoryActive},"Category saved successfully.")}>{busy?"Saving…":"Save category"}</button><button className={action} onClick={resetCategory}>Clear</button></div></div>
    <div className="space-y-2">{data.categories.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5ece4] bg-white p-3"><div><p className="text-xs font-semibold">{c.name} {!c.is_active?<span className="text-[#a56b31]">(Inactive)</span>:null}</p><p className="mt-1 text-[10px] text-[#87948a]">{c.parent_id?"Subcategory":"Top-level"} · {c.product_count} linked products · {c.slug}</p></div><button className={action} onClick={()=>{setCategoryId(c.id);setCategoryName(c.name);setParentId(c.parent_id??"");setCategoryActive(c.is_active);}}>Edit</button></div>)}{!data.categories.length?<p className="text-xs text-[#87948a]">No categories found.</p>:null}</div>
    <div className="rounded-xl border border-[#e5ece4] bg-white p-3"><p className="mb-2 text-xs font-semibold">Assign category and brand to a product</p><div className="grid gap-2 md:grid-cols-3"><select className={field} value={taxonomyProductId} onChange={e=>setTaxonomyProductId(e.target.value)}><option value="">Select product listing</option>{data.products.map(p=><option key={p.id} value={p.id}>{p.title}{p.brand_name?" · "+p.brand_name:""}</option>)}</select><select className={field} value={taxonomyCategoryId} onChange={e=>setTaxonomyCategoryId(e.target.value)}><option value="">No category</option>{data.categories.filter(x=>x.is_active).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><select aria-label="Select product brand" className={field} value={taxonomyBrandId} onChange={e=>setTaxonomyBrandId(e.target.value)}><option value="">No brand</option>{data.brands.filter(x=>x.is_active).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></div><div className="mt-2"><button type="button" className="text-xs font-semibold text-[#315e45] underline underline-offset-2" onClick={()=>{setTab("Brands");resetBrand();}}>+ Add / manage brands</button><span className="ml-2 text-[10px] text-[#87948a]">Create a brand here, then select it from this product classification field.</span></div><p className="mt-2 text-[10px] text-[#87948a]">Updates product classification only. Retailer stock, SKU and selling price remain unchanged.</p><button className={action+" mt-3"} disabled={busy||!taxonomyProductId} onClick={()=>void save("admin_assign_product_taxonomy",{p_product_id:taxonomyProductId,p_category_id:taxonomyCategoryId||null,p_brand_id:taxonomyBrandId||null},"Product category and brand assignment saved.")}>Save product classification</button></div>
   </div>:null}
   {tab==="Brands"?<div className="mt-4 space-y-3">
    <div className="rounded-xl border border-[#e5ece4] bg-white p-3"><p className="mb-3 text-xs font-semibold">{brandId?"Edit brand":"Add brand"}</p><div className="grid gap-2 md:grid-cols-2"><input className={field} value={brandName} onChange={e=>setBrandName(e.target.value)} placeholder="Brand name"/><select className={field} value={brandActive?"true":"false"} onChange={e=>setBrandActive(e.target.value==="true")}><option value="true">Active</option><option value="false">Inactive</option></select></div><div className="mt-3 flex gap-2"><button className={action} disabled={busy||!brandName.trim()} onClick={()=>void save("admin_save_product_brand",{p_id:brandId||null,p_name:brandName,p_is_active:brandActive},"Brand saved successfully.")}>{busy?"Saving…":"Save brand"}</button><button className={action} onClick={resetBrand}>Clear</button></div></div>
    <div className="space-y-2">{data.brands.map(b=><div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5ece4] bg-white p-3"><div><p className="text-xs font-semibold">{b.name} {!b.is_active?<span className="text-[#a56b31]">(Inactive)</span>:null}</p><p className="mt-1 text-[10px] text-[#87948a]">{b.product_count} products currently use this brand name</p></div><button className={action} onClick={()=>{setBrandId(b.id);setBrandName(b.name);setBrandActive(b.is_active);}}>Edit</button></div>)}{!data.brands.length?<p className="text-xs text-[#87948a]">No brand master records yet. Existing product brand text remains unchanged until mapped.</p>:null}</div>
   </div>:null}
   {tab==="Product Matching"?<div className="mt-4 space-y-3"><p className="text-[11px] text-[#87948a]">Candidates are grouped by normalized product name + brand. Confirming a match records catalogue identity only; it does not merge records or move retailer inventory, stock, price or SKU data.</p>
    {matches.map(g=>{const key=g.normalized_title+"|"+g.normalized_brand;const choice=matchChoices[key]??{canonical:g.products[0]?.id??"",matched:g.products[1]?.id??"",reason:"Same normalized product name and brand"};return <div key={key} className="rounded-xl border border-[#e5ece4] bg-white p-3"><div className="flex flex-wrap justify-between gap-2"><p className="text-xs font-semibold">{g.product_title} · {g.brand_name||"Unbranded"}</p><span className="text-[10px] text-[#87948a]">{g.listing_count} listings / {g.store_count} stores</span></div><div className="mt-2 space-y-1">{g.products.map(p=><p key={p.id} className="text-[10px] text-[#68786d]">{p.store_name??"Master catalogue"} · {p.title} · {p.status}</p>)}</div><div className="mt-3 grid gap-2 md:grid-cols-2"><select className={field} value={choice.canonical} onChange={e=>setMatchChoices(s=>({...s,[key]:{...choice,canonical:e.target.value}}))}>{g.products.map(p=><option key={p.id} value={p.id}>Canonical: {p.store_name??"Master"} — {p.title}</option>)}</select><select className={field} value={choice.matched} onChange={e=>setMatchChoices(s=>({...s,[key]:{...choice,matched:e.target.value}}))}>{g.products.map(p=><option key={p.id} value={p.id}>Match: {p.store_name??"Master"} — {p.title}</option>)}</select></div><div className="mt-2 flex flex-wrap gap-2"><input className={field+" md:flex-1"} value={choice.reason} onChange={e=>setMatchChoices(s=>({...s,[key]:{...choice,reason:e.target.value}}))} placeholder="Reason for confirming identity"/><button className={action} disabled={busy||choice.canonical===choice.matched||choice.reason.trim().length<5} onClick={()=>void save("admin_confirm_product_identity_match",{p_canonical_product_id:choice.canonical,p_matched_product_id:choice.matched,p_reason:choice.reason},"Product identity match recorded.")}>Confirm match</button></div></div>})}
    {!matches.length?<p className="rounded-xl border border-[#e5ece4] bg-white p-4 text-xs text-[#87948a]">No duplicate identity candidates found in the current catalogue.</p>:null}
    {data.confirmed_matches.length?<div className="mt-4 rounded-xl border border-[#dce8dc] bg-white p-3"><p className="mb-2 text-xs font-semibold">Confirmed identity links</p>{data.confirmed_matches.map(m=><p key={m.id} className="border-t border-[#edf1ec] py-2 text-[10px] text-[#53665a]">{m.canonical_title} ↔ {m.matched_title} · {m.reason}</p>)}</div>:null}
   </div>:null}
   {tab==="Supplier Mapping"?<div className="mt-4 space-y-3">
    <div className="rounded-xl border border-[#e5ece4] bg-white p-3"><p className="mb-3 text-xs font-semibold">Map a supplier product to Lokli catalogue</p><div className="grid gap-2 md:grid-cols-2"><select className={field} value={supplierId} onChange={e=>setSupplierId(e.target.value)}><option value="">Select supplier / manufacturer</option>{data.suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><input className={field} value={supplierProductName} onChange={e=>setSupplierProductName(e.target.value)} placeholder="Supplier's product name"/><input className={field} value={supplierSku} onChange={e=>setSupplierSku(e.target.value)} placeholder="Supplier SKU (optional)"/><select className={field} value={lokliProductId} onChange={e=>setLokliProductId(e.target.value)}><option value="">Select Lokli catalogue product</option>{data.products.map(p=><option key={p.id} value={p.id}>{p.title}{p.brand_name?" · "+p.brand_name:""}</option>)}</select></div><div className="mt-3"><button className={action} disabled={busy||!supplierId||!supplierProductName.trim()||!lokliProductId} onClick={()=>void save("admin_save_supplier_product_mapping",{p_id:null,p_supplier_organization_id:supplierId,p_supplier_product_name:supplierProductName,p_supplier_sku:supplierSku||null,p_lokli_product_id:lokliProductId,p_status:"active"},"Supplier product mapping saved.")}>{busy?"Saving…":"Save supplier mapping"}</button></div></div>
    <div className="space-y-2">{data.supplier_mappings.map(m=><div key={m.id} className="rounded-xl border border-[#e5ece4] bg-white p-3"><p className="text-xs font-semibold">{m.supplier_name} · {m.supplier_product_name}</p><p className="mt-1 text-[10px] text-[#87948a]">Supplier SKU: {m.supplier_sku??"Not provided"} → Lokli: {m.lokli_product_name} · {m.status}</p></div>)}{!data.supplier_mappings.length?<p className="text-xs text-[#87948a]">No supplier mappings created yet.</p>:null}</div>
   </div>:null}
  </>}
 </section>;
}
