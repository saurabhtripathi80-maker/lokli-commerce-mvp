import React, { useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { toast } from "sonner";

type Category = { id: string; name: string; parent_id: string | null };

export function AddRetailerStoreProductDialog({ storeId, open, onClose, onCreated }: {
  storeId: string; open: boolean; onClose: () => void; onCreated: () => void;
}) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [brand, setBrand] = useState("");
  const [pack, setPack] = useState("");
  const [unit, setUnit] = useState("piece");
  const [barcode, setBarcode] = useState("");
  const [mrp, setMrp] = useState("");
  const [discountPercent, setDiscountPercent] = useState("0");
  const [gst, setGst] = useState("0");
  const [hsn, setHsn] = useState("");
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [categoryLoadError, setCategoryLoadError] = useState(false);
  const [categoryLoadAttempt, setCategoryLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || categories.length) return;
    let cancelled = false;
    setLoadingCategories(true);
    setCategoryLoadError(false);
    void (async () => {
      try {
        const { data, error } = await getSupabaseClient().from("product_categories")
          .select("id,name,parent_id").eq("is_active", true).order("name");
        if (cancelled) return;
        if (error) {
          setCategoryLoadError(true);
          toast.error("Could not load product categories. Check your connection and retry.");
        } else {
          setCategories((data ?? []) as Category[]);
          setCategoryLoadError(false);
        }
      } catch {
        if (cancelled) return;
        setCategoryLoadError(true);
        toast.error("Connection error while loading categories. Please retry.");
      } finally {
        if (!cancelled) setLoadingCategories(false);
      }
    })();
    return () => { cancelled = true; };
  }, [open, categories.length, categoryLoadAttempt]);

  const parentCategories = useMemo(() => categories.filter(c => !c.parent_id), [categories]);
  const subcategories = useMemo(() => categories.filter(c => c.parent_id === categoryId), [categories, categoryId]);
  const selectedCategoryId = subcategoryId || categoryId;

  const reset = () => {
    setCategoryId(""); setSubcategoryId(""); setTitle(""); setBrand(""); setPack("");
    setUnit("piece"); setBarcode(""); setMrp(""); setDiscountPercent("0"); setGst("0"); setHsn("");
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    const mrpValue = mrp.trim() ? Number(mrp) : 0;
    const gstValue = Number(gst);
    const discountValue = Number(discountPercent);
    if (!Number.isFinite(discountValue) || discountValue < 0 || discountValue > 99.99 || (discountValue > 0 && mrpValue <= 0)) { toast.error("Enter a discount from 0 to 99.99%. A valid MRP is required."); return; }
    const discountedPricePaise = Math.round(mrpValue * 100 * (1 - discountValue / 100));
    if (!selectedCategoryId) { toast.error("Choose a product category."); return; }
    if (cleanTitle.length < 2 || cleanTitle.length > 255) { toast.error("Product name must be between 2 and 255 characters."); return; }
    if (!Number.isFinite(mrpValue) || mrpValue < 0 || mrpValue > 1000000) { toast.error("Enter a valid MRP or leave it blank."); return; }
    if (!Number.isFinite(gstValue) || gstValue < 0 || gstValue > 100) { toast.error("Enter a valid GST percentage."); return; }
    setSaving(true);
    try {
      const { data, error } = await getSupabaseClient().rpc("create_retailer_store_product", {
        p_store_id: storeId, p_title: cleanTitle, p_brand_name: brand.trim() || null,
        p_pack_size_label: pack.trim() || null, p_quantity_unit: unit,
        p_barcode: barcode.trim() || null, p_mrp_paise: Math.round(mrpValue * 100),
        p_gst_rate: gstValue, p_hsn_code: hsn.trim() || null, p_category_id: selectedCategoryId,
      });
      if (error) { toast.error(error.message || "Could not add this product."); return; }
      const created = data as { sku_code?: string; sku_id?: string } | null;
      if (created?.sku_id && discountValue > 0) {
        const { error: priceError } = await getSupabaseClient().rpc("update_retailer_store_product", {
          p_store_id: storeId, p_sku_id: created.sku_id, p_title: cleanTitle,
          p_brand_name: brand.trim() || null, p_pack_size_label: pack.trim() || null,
          p_barcode: barcode.trim() || null, p_mrp_paise: Math.round(mrpValue * 100),
          p_gst_rate: gstValue, p_hsn_code: hsn.trim() || null,
          p_selling_price_paise: discountedPricePaise,
        });
        if (priceError) { toast.error("Product was added, but its discount could not be saved. Use Edit to apply the discount."); onClose(); onCreated(); return; }
      }
      toast.success(discountValue > 0 ? "Product added with " + discountValue + "% store discount. It remains a draft until published." : "Product permanently added to this store. No Lokli approval or photo required.");
      if (created?.sku_code) toast.message("Generated SKU: " + created.sku_code);
      reset(); onClose(); onCreated();
    } catch {
      toast.error("Connection error. Your product was not confirmed as saved; please retry.");
    } finally { setSaving(false); }
  };

  if (!open) return null;
  return <div className="fixed inset-0 z-[80] grid place-items-center bg-black/45 p-3 sm:p-6" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !saving) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="add-store-product-title" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-wider text-[#66806d]">Inventory · New item</p><h2 id="add-store-product-title" className="mt-1 text-2xl font-semibold text-[#20382c]">Add product to your mart</h2><p className="mt-1 text-sm text-[#718176]">Saved permanently in this store's product list. No Lokli approval or photo required.</p></div>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Close add product form" className="rounded-full border px-3 py-2 text-sm">✕</button>
      </div>
      {categoryLoadError ? <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><span>Product categories could not be loaded. Your product has not been saved.</span><button type="button" onClick={() => setCategoryLoadAttempt(value => value + 1)} disabled={loadingCategories} className="rounded-full border border-amber-300 px-3 py-1.5 font-semibold disabled:opacity-50">{loadingCategories ? "Retrying…" : "Retry loading categories"}</button></div> : null}
      <form onSubmit={save} className="mt-5 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold">Product category *<select required value={categoryId} onChange={e => { setCategoryId(e.target.value); setSubcategoryId(""); }} disabled={loadingCategories} className="mt-1 w-full rounded-xl border border-[#d9ddd3] bg-white px-3 py-3 text-sm font-normal"><option value="">{loadingCategories ? "Loading categories…" : "Select category"}</option>{parentCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="text-xs font-semibold">Subcategory (optional)<select value={subcategoryId} onChange={e => setSubcategoryId(e.target.value)} disabled={!categoryId || !subcategories.length} className="mt-1 w-full rounded-xl border border-[#d9ddd3] bg-white px-3 py-3 text-sm font-normal"><option value="">No subcategory</option>{subcategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="text-xs font-semibold sm:col-span-2">Product name *<input required minLength={2} maxLength={255} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Local wheat flour" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">Brand (optional)<input maxLength={120} value={brand} onChange={e => setBrand(e.target.value)} placeholder="Brand / local maker" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">Pack size (optional)<input maxLength={80} value={pack} onChange={e => setPack(e.target.value)} placeholder="e.g. 1 kg / 500 ml" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">Stock unit *<select value={unit} onChange={e => setUnit(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] bg-white px-3 py-3 text-sm font-normal"><option value="piece">Piece</option><option value="kg">Kg</option><option value="g">Gram</option><option value="litre">Litre</option><option value="ml">Ml</option><option value="pack">Pack</option><option value="dozen">Dozen</option></select></label>
        <label className="text-xs font-semibold">Barcode (optional)<input maxLength={80} value={barcode} onChange={e => setBarcode(e.target.value)} placeholder="Scan or enter barcode" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">MRP / original price ₹ (optional)<input type="number" min="0" max="1000000" step="0.01" value={mrp} onChange={e => setMrp(e.target.value)} placeholder="Leave blank if unknown" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">Store discount %<input type="number" min="0" max="99.99" step="0.01" value={discountPercent} onChange={e => setDiscountPercent(e.target.value)} disabled={!mrp.trim() || Number(mrp) <= 0} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal disabled:bg-[#f1f3ef]"/><span className="mt-1 block text-[10px] font-normal text-[#718176]">{Number(discountPercent)>0 && Number.isFinite(Number(mrp)) ? "Customer price: ₹" + (Number(mrp)*(1-Number(discountPercent)/100)).toFixed(2) : "Optional. Leave 0 if no discount."}</span></label>
        <label className="text-xs font-semibold">GST %<input type="number" min="0" max="100" step="0.01" value={gst} onChange={e => setGst(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">HSN (optional)<input inputMode="numeric" maxLength={8} value={hsn} onChange={e => setHsn(e.target.value)} placeholder="4–8 digits" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f5f7f2] p-4"><p className="max-w-lg text-xs leading-5 text-[#68736a]">Lokli will generate a unique SKU. The product and its zero-stock inventory record are saved to your store only. Add stock through Record stock movement after saving.</p><button type="submit" disabled={saving || !title.trim() || !selectedCategoryId} className="rounded-full bg-[#1d4837] px-6 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? "Saving product…" : "Save product permanently"}</button></div>
      </form>
    </section>
  </div>;
}
