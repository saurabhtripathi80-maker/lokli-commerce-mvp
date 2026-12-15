import React, { useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { PackagePlus } from "lucide-react";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";
import { SupabaseRetailerCataloguePage } from "@/components/SupabaseRetailerCataloguePage";

export default function RetailerProductsWorkspace() {
  const { user, authorization, authorizationLoading } = useOptionalSupabaseAuth();
  const [, setLocation] = useLocation();
  const membership = authorization?.storeMemberships.find(m => m.status === "active" && m.store?.[0]?.status === "active");
  const canManage = Boolean(membership && (
    ["owner", "admin", "manager", "stock_manager"].includes(membership.role)
    || authorization?.organizationMemberships.some(m =>
      m.organization_id === membership.organization_id
      && m.status === "active"
      && ["owner", "admin"].includes(m.role)
      && m.organization?.some(o => o.organization_type === "retailer" && o.status === "active")
    )
  ));
  const [expanded, setExpanded] = useState(true);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [brand, setBrand] = useState("");
  const [pack, setPack] = useState("");
  const [unit, setUnit] = useState("piece");
  const [barcode, setBarcode] = useState("");
  const [mrp, setMrp] = useState("");
  const [gst, setGst] = useState("0");
  const [hsn, setHsn] = useState("");

  const addProduct = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !membership || !canManage) {
      toast.error("You do not have permission to add products to this store.");
      return;
    }
    const cleanTitle = title.trim();
    const mrpValue = mrp.trim() === "" ? 0 : Number(mrp);
    const gstValue = Number(gst);
    if (cleanTitle.length < 2 || cleanTitle.length > 255) {
      toast.error("Product name must be between 2 and 255 characters.");
      return;
    }
    if (!Number.isFinite(mrpValue) || mrpValue < 0 || mrpValue > 1000000) {
      toast.error("Enter a valid MRP (or leave it blank).");
      return;
    }
    if (!Number.isFinite(gstValue) || gstValue < 0 || gstValue > 100) {
      toast.error("Enter a valid GST percentage.");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await getSupabaseClient().rpc("create_retailer_store_product", {
        p_store_id: membership.store_id,
        p_title: cleanTitle,
        p_brand_name: brand.trim() || null,
        p_pack_size_label: pack.trim() || null,
        p_quantity_unit: unit,
        p_barcode: barcode.trim() || null,
        p_mrp_paise: Math.round(mrpValue * 100),
        p_gst_rate: gstValue,
        p_hsn_code: hsn.trim() || null,
      });
      if (error) {
        toast.error(error.message || "Could not add this product.");
        return;
      }
      const created = data as { sku_code?: string } | null;
      toast.success("Product added to your store. No Lokli approval or photo is required.");
      if (created?.sku_code) toast.message("Store SKU: " + created.sku_code);
      setLocation("/retailer/inventory");
    } catch {
      toast.error("Could not connect to Lokli. Please check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  if (authorizationLoading) return <div className="grid min-h-32 place-items-center text-sm text-[#52665a]">Verifying store access…</div>;

  return <div className="min-h-screen bg-[#f4f4ef]">
    {user && !membership ? <section className="mx-auto max-w-7xl px-4 pt-5 sm:px-7"><div className="rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5"><h2 className="font-semibold text-[#20382c]">Browse products without onboarding</h2><p className="mt-1 text-xs leading-5 text-[#718176]">You can search the Lokli catalogue now. To add your own product to inventory, you’ll need an active store so its SKU and stock remain private to your mart.</p><button type="button" onClick={() => setLocation("/retailer/onboarding")} className="mt-3 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white">Set up my store when ready</button></div></section> : null}
    {user && membership && canManage ? <section className="mx-auto max-w-7xl px-4 pt-5 sm:px-7">
      <div className="rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2"><PackagePlus className="h-5 w-5 text-[#315e45]"/><div><h2 className="font-semibold">Add your own store product</h2><p className="mt-1 text-xs text-[#718176]">Private to {membership.store?.[0]?.name ?? "this store"} · No Lokli approval · Photo optional (not required)</p></div></div>
          <button type="button" onClick={() => setExpanded(v => !v)} className="rounded-full border border-[#d8ddd3] px-4 py-2 text-xs font-semibold">{expanded ? "Hide form" : "Add product / SKU"}</button>
        </div>
        {expanded ? <form onSubmit={addProduct} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold">Product name *<input required minLength={2} maxLength={255} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Local wheat flour" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label>
          <label className="text-xs font-semibold">Brand (optional)<input maxLength={120} value={brand} onChange={e => setBrand(e.target.value)} placeholder="Brand / local maker" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label>
          <label className="text-xs font-semibold">Pack size (optional)<input maxLength={80} value={pack} onChange={e => setPack(e.target.value)} placeholder="e.g. 1 kg / 500 ml" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label>
          <label className="text-xs font-semibold">Stock unit<select value={unit} onChange={e => setUnit(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] bg-white px-3 py-2.5 text-sm font-normal"><option value="piece">Piece</option><option value="kg">Kg</option><option value="g">Gram</option><option value="litre">Litre</option><option value="ml">Ml</option><option value="pack">Pack</option><option value="dozen">Dozen</option></select></label>
          <label className="text-xs font-semibold">Barcode (optional)<input maxLength={80} value={barcode} onChange={e => setBarcode(e.target.value)} placeholder="Scan or enter barcode" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label>
          <label className="text-xs font-semibold">MRP ₹ (optional)<input type="number" min="0" max="1000000" step="0.01" value={mrp} onChange={e => setMrp(e.target.value)} placeholder="0 if not known" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label>
          <label className="text-xs font-semibold">GST %<input type="number" min="0" max="100" step="0.01" value={gst} onChange={e => setGst(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label>
          <label className="text-xs font-semibold">HSN (optional)<input inputMode="numeric" maxLength={8} value={hsn} onChange={e => setHsn(e.target.value)} placeholder="4–8 digits" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-2.5 text-sm font-normal"/></label>
          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f6f8f3] p-3"><p className="text-xs text-[#68736a]">A unique SKU will be generated automatically. The product is added only to this store and starts with zero stock and a draft offer. Add stock from Inventory when ready. No photo upload is needed.</p><button type="submit" disabled={saving || !title.trim()} className="rounded-full bg-[#1d4837] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50">{saving ? "Adding product…" : "Add product to my store"}</button></div>
        </form> : null}
      </div>
    </section> : null}
    <SupabaseRetailerCataloguePage/>
  </div>;
}
