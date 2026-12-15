import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Boxes, Check, CircleAlert, PackagePlus, RefreshCw, Search, Tags } from "lucide-react";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { PlatformTopbar } from "@/components/PlatformTopbar";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type Product = { id: string; title: string; brand_name: string | null; description: string | null; image_path: string | null; category_id: string | null };
type SKU = { id: string; product_id: string; sku_code: string; barcode: string | null; pack_size_label: string | null; quantity_unit: string; pack_quantity: number | null; mrp_paise: number; gst_rate: number; hsn_code: string | null };
type Assortment = { sku_id: string; status: "selected" | "active" | "removed" };
type Offer = { id: string; sku_id: string; selling_price_paise: number; status: "draft" | "published" | "paused"; available_for_sale: boolean };
type Stock = { sku_id: string; on_hand_quantity: number; reserved_quantity: number };
type Row = { sku: SKU; product: Product; assortment: Assortment | null; offer: Offer | null; stock: Stock | null };
const inr = (paise: number) => "₹" + (Number(paise || 0) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moneyToPaise = (value: string) => Math.round(Number(value) * 100);

export function SupabaseRetailerCataloguePage() {
  const { user, authorization, authorizationLoading } = useOptionalSupabaseAuth();
  const [location, setLocation] = useLocation();
  const membership = authorization?.storeMemberships.find(m => m.status === "active" && m.store?.[0]?.status === "active");
  const organizationAdmin = Boolean(membership && authorization?.organizationMemberships.some(m => m.organization_id === membership.organization_id && m.status === "active" && ["owner", "admin"].includes(m.role) && m.organization?.some(o => o.organization_type === "retailer" && o.status === "active")));
  const storeName = membership?.store?.[0]?.name ?? "Browse Lokli catalogue";
  const canManage = organizationAdmin || Boolean(membership && ["owner", "admin", "manager", "stock_manager"].includes(membership.role));
  if (authorizationLoading) return <div className="grid min-h-screen place-items-center bg-[#f4f4ef] text-sm text-[#52665a]">Loading catalogue…</div>;
  if (!user) return <div className="min-h-screen bg-[#f4f4ef]"><PlatformTopbar role="retailer"/><div className="mx-auto max-w-xl p-8"><h1 className="text-2xl font-semibold">Sign in to manage your catalogue</h1><a href="/auth" className="mt-4 inline-flex rounded-full bg-[#1d4837] px-4 py-2.5 text-sm font-semibold text-white">Sign in</a></div></div>;
  return <CatalogueWorkspace storeId={canManage ? membership?.store_id ?? null : null} organizationId={canManage ? membership?.organization_id ?? null : null} storeName={storeName} offersOnly={location.startsWith("/retailer/promotions")} canManageStore={canManage} hasActiveMembership={Boolean(membership)}/>;
}

function CatalogueWorkspace({ storeId, organizationId, storeName, offersOnly, canManageStore, hasActiveMembership }: { storeId: string | null; organizationId: string | null; storeName: string; offersOnly: boolean; canManageStore: boolean; hasActiveMembership: boolean }) {
  const [, setLocation] = useLocation();
  const [rows, setRows] = useState<Row[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "added" | "live">(offersOnly ? "live" : "all");
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [savingSku, setSavingSku] = useState<string | null>(null);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [showMasterNote, setShowMasterNote] = useState(false);

  const load = useCallback(async (append = false, offset = 0) => {
    setLoading(true);
    const db = getSupabaseClient();
    const catalogueResult = await db.rpc("search_lokli_master_catalogue", { p_query: query.trim() || null, p_limit: 100, p_offset: offset });
    if (catalogueResult.error) {
      toast.error(catalogueResult.error.message);
      if (!append) setRows([]);
      setLoading(false);
      return;
    }
    let assortmentRows: Assortment[] = [];
    let offerRows: Offer[] = [];
    let stockRows: Stock[] = [];
    if (storeId && organizationId && canManageStore) {
      const [assortmentResult, offersResult, stockResult] = await Promise.all([
        db.from("retailer_assortments").select("sku_id,status").eq("retailer_organization_id", organizationId),
        db.from("store_product_offers").select("id,sku_id,selling_price_paise,status,available_for_sale").eq("store_id", storeId),
        db.from("store_inventory").select("sku_id,on_hand_quantity,reserved_quantity").eq("store_id", storeId),
      ]);
      const storeError = assortmentResult.error || offersResult.error || stockResult.error;
      if (storeError) {
        toast.error(storeError.message);
        if (!append) setRows([]);
        setLoading(false);
        return;
      }
      assortmentRows = (assortmentResult.data ?? []) as Assortment[];
      offerRows = (offersResult.data ?? []) as Offer[];
      stockRows = (stockResult.data ?? []) as Stock[];
    }
    const masterRows = (catalogueResult.data ?? []) as Array<{
      product_id:string; title:string; brand_name:string|null; description:string|null; image_path:string|null; category_id:string|null;
      sku_id:string; sku_code:string; barcode:string|null; pack_size_label:string|null; quantity_unit:string; pack_quantity:number|null;
      mrp_paise:number; gst_rate:number; hsn_code:string|null;
    }>;
    const assortmentMap = new Map(assortmentRows.map(a => [a.sku_id, a]));
    const offerMap = new Map(offerRows.map(o => [o.sku_id, o]));
    const stockMap = new Map(stockRows.map(s => [s.sku_id, s]));
    const next: Row[] = masterRows.map(item => {
      const product: Product = { id:item.product_id,title:item.title,brand_name:item.brand_name,description:item.description,image_path:item.image_path,category_id:item.category_id };
      const sku: SKU = { id:item.sku_id,product_id:item.product_id,sku_code:item.sku_code,barcode:item.barcode,pack_size_label:item.pack_size_label,quantity_unit:item.quantity_unit,pack_quantity:item.pack_quantity,mrp_paise:item.mrp_paise,gst_rate:item.gst_rate,hsn_code:item.hsn_code };
      return { sku,product,assortment:assortmentMap.get(sku.id)??null,offer:offerMap.get(sku.id)??null,stock:stockMap.get(sku.id)??null };
    });
    setRows(current => append ? [...current,...next] : next);
    setHasMore(masterRows.length === 100);
    setPriceDrafts(current => {
      const updated = { ...current };
      for (const row of next) if (updated[row.sku.id] === undefined) updated[row.sku.id] = ((row.offer?.selling_price_paise ?? row.sku.mrp_paise) / 100).toFixed(2);
      return updated;
    });
    setLoading(false);
  }, [organizationId, storeId, query, canManageStore]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(false, 0), 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("en-IN");
    return rows.filter(row => {
      const added = Boolean(row.assortment && row.assortment.status !== "removed");
      const live = row.offer?.status === "published" && row.offer.available_for_sale;
      if (filter === "added" && !added) return false;
      if (filter === "live" && !live) return false;
      if (!q) return true;
      return [row.product.title, row.product.brand_name ?? "", row.sku.sku_code, row.sku.barcode ?? "", row.sku.pack_size_label ?? "", row.sku.hsn_code ?? ""].some(v => v.toLocaleLowerCase("en-IN").includes(q));
    });
  }, [rows, query, filter]);
  const addedCount = rows.filter(r => r.assortment && r.assortment.status !== "removed").length;
  const liveCount = rows.filter(r => r.offer?.status === "published" && r.offer.available_for_sale).length;

  const addToAssortment = async (row: Row) => {
    if (!storeId || !organizationId || !canManageStore) { toast.error("Set up an active store with manager access before adding this SKU."); return; }
    setSavingSku(row.sku.id);
    const db = getSupabaseClient();
    const { error } = await db.from("retailer_assortments").upsert({ retailer_organization_id: organizationId, sku_id: row.sku.id, status: "active" }, { onConflict: "retailer_organization_id,sku_id" });
    if (error) {
      toast.error(error.message);
      setSavingSku(null);
      return;
    }
    const { error: offerError } = await db.from("store_product_offers").upsert({ store_id: storeId, sku_id: row.sku.id, selling_price_paise: Number(row.sku.mrp_paise), status: "draft", available_for_sale: false }, { onConflict: "store_id,sku_id", ignoreDuplicates: true });
    if (offerError) toast.error("Assortment saved, but store offer setup needs attention: " + offerError.message);
    else toast.success("SKU added to your retailer assortment. Set its price before publishing.");
    await load();
    setSavingSku(null);
  };

  const savePrice = async (row: Row) => {
    if (!storeId || !canManageStore) { toast.error("An active store with manager access is required to change store prices."); return; }
    const paise = moneyToPaise(priceDrafts[row.sku.id] ?? "");
    if (!Number.isFinite(paise) || paise <= 0) { toast.error("Enter a valid selling price greater than ₹0."); return; }
    if (Number(row.sku.mrp_paise) > 0 && paise > Number(row.sku.mrp_paise)) { toast.error("Selling price cannot exceed the product MRP."); return; }
    setSavingSku(row.sku.id);
    const payload = { selling_price_paise: paise, status: row.offer?.status ?? "draft", available_for_sale: row.offer?.available_for_sale ?? false };
    const result = row.offer
      ? await getSupabaseClient().from("store_product_offers").update(payload).eq("id", row.offer.id).eq("store_id", storeId)
      : await getSupabaseClient().from("store_product_offers").insert({ ...payload, store_id: storeId, sku_id: row.sku.id });
    if (result.error) toast.error(result.error.message);
    else { toast.success("Store selling price saved."); await load(); }
    setSavingSku(null);
  };

  const publishOffer = async (row: Row) => {
    if (!storeId || !canManageStore) { toast.error("An active store with manager access is required to publish products."); return; }
    const price = moneyToPaise(priceDrafts[row.sku.id] ?? "");
    const available = Number(row.stock?.on_hand_quantity ?? 0) - Number(row.stock?.reserved_quantity ?? 0);
    if (!row.assortment || row.assortment.status !== "active") { toast.error("Add this SKU to your active assortment first."); return; }
    if (available <= 0) { toast.error("Add physical stock before publishing this product."); return; }
    if (!Number.isFinite(price) || price <= 0 || (Number(row.sku.mrp_paise) > 0 && price > Number(row.sku.mrp_paise))) { toast.error("Enter a valid selling price at or below MRP."); return; }
    setSavingSku(row.sku.id);
    const result = row.offer
      ? await getSupabaseClient().from("store_product_offers").update({ selling_price_paise: price, status: "published", available_for_sale: true }).eq("id", row.offer.id).eq("store_id", storeId)
      : await getSupabaseClient().from("store_product_offers").insert({ store_id: storeId, sku_id: row.sku.id, selling_price_paise: price, status: "published", available_for_sale: true });
    if (result.error) toast.error(result.error.message);
    else toast.success("Product published to your customer marketplace.");
    await load();
    setSavingSku(null);
  };

  const pauseOffer = async (row: Row) => {
    if (!storeId || !canManageStore || !row.offer) return;
    setSavingSku(row.sku.id);
    const { error } = await getSupabaseClient().from("store_product_offers").update({ status: "paused", available_for_sale: false }).eq("id", row.offer.id).eq("store_id", storeId);
    if (error) toast.error(error.message); else toast.success("Store offer paused. It is no longer visible in the marketplace.");
    await load();
    setSavingSku(null);
  };

  const removeFromAssortment = async (row: Row) => {
    if (!storeId || !organizationId || !canManageStore) return;
    if (!window.confirm("Remove " + row.product.title + " · " + (row.sku.pack_size_label ?? row.sku.sku_code) + " from this retailer assortment? The store offer will be paused.")) return;
    setSavingSku(row.sku.id);
    const db = getSupabaseClient();
    if (row.offer) {
      const { error } = await db.from("store_product_offers").update({ status: "paused", available_for_sale: false }).eq("id", row.offer.id).eq("store_id", storeId);
      if (error) { toast.error(error.message); setSavingSku(null); return; }
    }
    const { error } = await db.from("retailer_assortments").update({ status: "removed" }).eq("retailer_organization_id", organizationId).eq("sku_id", row.sku.id);
    if (error) toast.error(error.message); else toast.success("SKU removed from the assortment; its store offer is paused.");
    await load();
    setSavingSku(null);
  };

  return <div className="min-h-screen bg-[#f4f4ef] text-[#20382c]">
    <PlatformTopbar role="retailer"/>
    <main className="mx-auto max-w-7xl p-4 sm:p-7">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#6d836f]">Lokli · {offersOnly ? "Store offers" : "Retailer catalogue"}</p><h1 className="mt-2 text-3xl font-semibold tracking-[-.05em]">{offersOnly && canManageStore ? "Manage your live store offers." : canManageStore ? "Build your store assortment." : "Explore Lokli’s product catalogue."}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#68736a]">{storeName} · {offersOnly && canManageStore ? "Review published offers, update selling prices and manage marketplace availability." : canManageStore ? "Browse and search Lokli’s approved master catalogue, then add products to your store." : "Browse and search Lokli’s approved master catalogue. Store actions require an authorized active store."}</p></div>
        {canManageStore ? <a href="/retailer/catalogue-request" className="inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white"><PackagePlus className="h-3.5 w-3.5"/>Request missing product</a> : null}
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5"/>{loading ? "Refreshing…" : "Refresh catalogue"}</button>
      </header>
      <section className="mt-6 grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-[#dbe0d7] bg-white p-4"><p className="text-xs text-[#718176]">Approved SKUs available</p><p className="mt-2 text-2xl font-semibold">{rows.length.toLocaleString("en-IN")}</p></article>
        <article className="rounded-2xl border border-[#dbe0d7] bg-white p-4"><p className="text-xs text-[#718176]">In your assortment</p><p className="mt-2 text-2xl font-semibold">{addedCount.toLocaleString("en-IN")}</p></article>
        <article className="rounded-2xl border border-[#dbe0d7] bg-white p-4"><p className="text-xs text-[#718176]">Published to customers</p><p className="mt-2 text-2xl font-semibold">{liveCount.toLocaleString("en-IN")}</p></article>
      </section>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="flex min-h-12 flex-1 items-center gap-3 rounded-xl border border-[#d7ddd3] bg-white px-3"><Search className="h-4 w-4 text-[#748178]"/><input aria-label="Search Lokli master catalogue" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search product, brand, SKU, barcode or pack size…" className="w-full bg-transparent text-sm outline-none"/></label>
        <div className="flex gap-2 overflow-x-auto">{(canManageStore ? [{id:"all",label:"All products"},{id:"added",label:"My assortment"},{id:"live",label:"Live in marketplace"}] as const : [{id:"all",label:"All products"}] as const).map(item=><button key={item.id} type="button" onClick={()=>setFilter(item.id)} className={filter===item.id?"shrink-0 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white":"shrink-0 rounded-full border border-[#d8ddd3] bg-white px-4 py-2.5 text-xs font-semibold text-[#315e45]"}>{item.label}</button>)}</div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3"><p className="text-xs text-[#718176]">Showing {visible.length} matching SKUs · Search covers the full approved master catalogue</p><button type="button" onClick={()=>setShowMasterNote(v=>!v)} className="text-xs font-semibold text-[#315e45]">Catalogue ownership</button></div>
      {showMasterNote?<p className="mt-2 rounded-xl border border-[#dbe0d7] bg-white p-3 text-xs leading-5 text-[#68736a]">Lokli controls product identity, brand, pack specification, GST/HSN master data and master images. Retailers control only their own assortment, selling price and store availability. To correct a master record, raise a request with Lokli catalogue operations.</p>:null}
      <section className="mt-4 space-y-3">
        {loading?<div className="rounded-2xl border border-[#dbe0d7] bg-white py-16 text-center text-sm text-[#718176]">Loading approved Lokli catalogue…</div>:visible.length===0?<div className="rounded-2xl border border-dashed border-[#cfd9cd] bg-white py-16 text-center"><Boxes className="mx-auto h-8 w-8 text-[#91a18f]"/><p className="mt-3 font-semibold">No matching approved SKUs</p><p className="mt-1 text-xs text-[#718176]">Try another product name, brand, barcode or pack size.</p></div>:visible.map(row=>{
          const added=Boolean(row.assortment&&row.assortment.status!=="removed");
          const live=row.offer?.status==="published"&&row.offer.available_for_sale;
          const stock=Number(row.stock?.on_hand_quantity??0)-Number(row.stock?.reserved_quantity??0);
          const busy=savingSku===row.sku.id;
          const imageUrl = row.product.image_path ? getSupabaseClient().storage.from("product-media").getPublicUrl(row.product.image_path).data.publicUrl : null;
          return <article key={row.sku.id} className="rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[#edf4e9] text-[#315e45]">{imageUrl?<img src={imageUrl} alt={row.product.title} className="h-full w-full object-contain"/>:<Tags className="h-6 w-6"/>}</div>
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{row.product.title}</h2>{row.product.brand_name?<span className="rounded-full bg-[#f2f4ef] px-2.5 py-1 text-[10px] text-[#637267]">{row.product.brand_name}</span>:null}{live?<span className="rounded-full bg-[#e6f2e3] px-2.5 py-1 text-[10px] font-semibold text-[#315e45]">Live</span>:added?<span className="rounded-full bg-[#eef2fb] px-2.5 py-1 text-[10px] font-semibold text-[#425a83]">In assortment</span>:null}</div>
                <p className="mt-1 text-xs text-[#718176]">{[row.sku.pack_size_label,row.sku.sku_code,row.sku.barcode?"Barcode "+row.sku.barcode:null].filter(Boolean).join(" · ")}</p>
                <p className="mt-1 text-[11px] text-[#8a948a]">MRP {inr(Number(row.sku.mrp_paise))} · GST {Number(row.sku.gst_rate)}%{row.sku.hsn_code?" · HSN "+row.sku.hsn_code:""} · Unit {row.sku.quantity_unit}</p>
              </div>
              {canManageStore ? (!added ? <button type="button" disabled={busy} onClick={()=>void addToAssortment(row)} className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"><PackagePlus className="h-3.5 w-3.5"/>{busy?"Adding…":"Add to assortment"}</button> : <div className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-[10px] font-semibold text-[#718176]">Store price (₹)<input aria-label={"Selling price for "+row.product.title} type="number" min="0.01" step="0.01" value={priceDrafts[row.sku.id]??""} onChange={e=>setPriceDrafts(v=>({...v,[row.sku.id]:e.target.value}))} className="h-10 w-28 rounded-lg border border-[#d8ddd3] bg-[#fbfcf8] px-2 text-sm font-normal text-[#20382c]"/></label>
                <div className="grid gap-1 text-[10px] text-[#718176]"><span>Available stock</span><span className="flex h-10 items-center rounded-lg bg-[#f3f5f1] px-3 text-sm font-semibold text-[#20382c]">{stock.toLocaleString("en-IN")} {row.sku.quantity_unit}</span></div>
                <button type="button" disabled={busy} onClick={()=>void savePrice(row)} className="h-10 rounded-full border border-[#cbd9c8] px-3 text-xs font-semibold text-[#315e45] disabled:opacity-50">Save price</button>
                {live?<button type="button" disabled={busy} onClick={()=>void pauseOffer(row)} className="h-10 rounded-full border border-[#efc7ba] bg-[#fff5f1] px-3 text-xs font-semibold text-[#a14a33] disabled:opacity-50">Pause</button>:<button type="button" disabled={busy||stock<=0} onClick={()=>void publishOffer(row)} className="h-10 rounded-full bg-[#1d4837] px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Publish</button>}
                <button type="button" disabled={busy} onClick={()=>void removeFromAssortment(row)} className="h-10 rounded-full px-2 text-xs font-semibold text-[#a14a33] disabled:opacity-50">Remove</button>
              </div>) : <p className="text-xs text-[#718176]">Browse only · Set up a store to add products to its assortment.</p>}
            </div>
            {added&&!live&&stock<=0?<p className="mt-3 flex items-center gap-2 rounded-xl bg-[#fff8e9] px-3 py-2 text-[11px] text-[#86631e]"><CircleAlert className="h-3.5 w-3.5"/>Add stock through Inventory or receive a supplier GRN before publishing this SKU.</p>:null}
          </article>;
        })}
      </section>
      {hasMore?<div className="mt-5 text-center"><button type="button" disabled={loading} onClick={()=>void load(true,rows.length)} className="rounded-full border border-[#cbd9c8] bg-white px-5 py-3 text-xs font-semibold text-[#315e45] disabled:opacity-50">{loading?"Loading…":"Load more matching products"}</button></div>:null}
      {!storeId && !hasActiveMembership ? <div className="mt-6 rounded-xl border border-[#dbe0d7] bg-white p-4 text-sm text-[#52665a]"><p className="font-semibold">You can browse products without store onboarding.</p><p className="mt-1 text-xs leading-5">To add a product to your own inventory, create or activate your store first. This keeps each retailer’s products and stock private to that store.</p><button type="button" onClick={() => setLocation("/retailer/onboarding")} className="mt-3 rounded-full bg-[#1d4837] px-4 py-2 text-xs font-semibold text-white">Set up my store</button></div> : null}
      {!storeId && hasActiveMembership ? <div className="mt-6 rounded-xl border border-[#dbe0d7] bg-white p-4 text-sm text-[#52665a]"><p className="font-semibold">You can browse the catalogue, but store actions are restricted.</p><p className="mt-1 text-xs leading-5">Your account does not have the required owner, admin, manager or stock-manager permission. Ask your store owner or administrator to grant access.</p></div> : null}
      <div className="mt-6 flex items-start gap-2 rounded-xl border border-[#dbe0d7] bg-[#fbfcf8] p-3 text-[11px] leading-5 text-[#718176]"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4d8b5b]"/>Publishing is store-specific. A product becomes visible to customers only when this store is active, the offer is published, and physical available stock is greater than zero.</div>
      <button type="button" onClick={()=>setLocation("/retailer/inventory")} className="mt-5 inline-flex items-center gap-2 text-xs font-semibold text-[#315e45]"><ArrowLeft className="h-3.5 w-3.5"/>Back to inventory</button>
    </main>
  </div>;
}
