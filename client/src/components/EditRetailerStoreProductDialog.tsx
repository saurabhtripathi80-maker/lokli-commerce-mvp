import React, { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { toast } from "sonner";

type EditRow = {
  sku: { id: string; pack_size_label: string | null; barcode: string | null; mrp_paise: number; gst_rate: number; hsn_code: string | null };
  product: { title: string; brand_name: string | null };
  offer: { selling_price_paise: number } | null;
};

export function EditRetailerStoreProductDialog({ storeId, row, open, onClose, onSaved }: {
  storeId: string; row: EditRow | null; open: boolean; onClose: () => void; onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [brand, setBrand] = useState("");
  const [pack, setPack] = useState("");
  const [barcode, setBarcode] = useState("");
  const [mrp, setMrp] = useState("");
  const [gst, setGst] = useState("");
  const [hsn, setHsn] = useState("");
  const [price, setPrice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !row) return;
    setTitle(row.product.title);
    setBrand(row.product.brand_name ?? "");
    setPack(row.sku.pack_size_label ?? "");
    setBarcode(row.sku.barcode ?? "");
    setMrp((Number(row.sku.mrp_paise || 0) / 100).toFixed(2));
    setGst(String(row.sku.gst_rate ?? 0));
    setHsn(row.sku.hsn_code ?? "");
    setPrice(row.offer ? (Number(row.offer.selling_price_paise) / 100).toFixed(2) : "");
  }, [open, row]);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!row) return;
    const mrpValue = Number(mrp), gstValue = Number(gst), priceValue = Number(price);
    if (title.trim().length < 2 || title.trim().length > 255) { toast.error("Product name must be between 2 and 255 characters."); return; }
    if (!mrp.trim() || !Number.isFinite(mrpValue) || mrpValue < 0 || mrpValue > 1000000) { toast.error("Enter a valid MRP."); return; }
    if (!gst.trim() || !Number.isFinite(gstValue) || gstValue < 0 || gstValue > 100) { toast.error("Enter a valid GST percentage."); return; }
    if (!price.trim() || !Number.isFinite(priceValue) || priceValue < 0 || priceValue > 1000000) { toast.error("Enter a valid store selling price. Use 0 only if not yet decided."); return; }
    setSaving(true);
    try {
      const { error } = await getSupabaseClient().rpc("update_retailer_store_product", {
        p_store_id: storeId, p_sku_id: row.sku.id, p_title: title.trim(),
        p_brand_name: brand.trim() || null, p_pack_size_label: pack.trim() || null,
        p_barcode: barcode.trim() || null, p_mrp_paise: Math.round(mrpValue * 100),
        p_gst_rate: gstValue, p_hsn_code: hsn.trim() || null,
        p_selling_price_paise: Math.round(priceValue * 100),
      });
      if (error) { toast.error(error.message || "Could not update this product."); return; }
      toast.success(priceValue === 0 ? "Product details saved. It remains unavailable to customers until a selling price is set." : "Product details and store price updated.");
      onClose(); onSaved();
    } catch {
      toast.error("Connection error. The changes were not confirmed as saved.");
    } finally { setSaving(false); }
  };

  if (!open || !row) return null;
  return <div className="fixed inset-0 z-[90] grid place-items-center bg-black/45 p-3 sm:p-6" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !saving) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="edit-store-product-title" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-7">
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-[#66806d]">Inventory · Correct product details</p><h2 id="edit-store-product-title" className="mt-1 text-2xl font-semibold text-[#20382c]">Edit product / SKU</h2><p className="mt-1 text-sm text-[#718176]">Correct a saved entry whenever you find a mistake. Changes apply only to this store-owned SKU.</p></div><button type="button" onClick={onClose} disabled={saving} aria-label="Close edit product form" className="rounded-full border px-3 py-2 text-sm">✕</button></div>
      <form onSubmit={save} className="mt-5 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold sm:col-span-2">Product name *<input required minLength={2} maxLength={255} value={title} onChange={e=>setTitle(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">Brand<input maxLength={120} value={brand} onChange={e=>setBrand(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">Pack size<input maxLength={80} value={pack} onChange={e=>setPack(e.target.value)} placeholder="e.g. 500 g" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">Barcode<input maxLength={80} value={barcode} onChange={e=>setBarcode(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">MRP ₹ *<input required type="number" min="0" max="1000000" step="0.01" value={mrp} onChange={e=>setMrp(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">GST % *<input required type="number" min="0" max="100" step="0.01" value={gst} onChange={e=>setGst(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">HSN<input maxLength={8} value={hsn} onChange={e=>setHsn(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/></label>
        <label className="text-xs font-semibold">Store discount %<input type="number" min="0" max="99.99" step="0.01" value={Number(mrp)>0 && Number(price)<Number(mrp) ? (((Number(mrp)-Number(price))/Number(mrp))*100).toFixed(2) : "0"} disabled={!mrp.trim() || Number(mrp)<=0} onChange={e=>{const discount=Number(e.target.value);if(e.target.value.trim()==="" ){setPrice("");return;}if(Number.isFinite(discount)&&discount>=0&&discount<=99.99&&Number(mrp)>0)setPrice((Number(mrp)*(1-discount/100)).toFixed(2));}} className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal disabled:bg-[#f1f3ef]"/><span className="mt-1 block text-[10px] font-normal text-[#718176]">Discount is calculated from MRP / original price.</span></label>
        <label className="text-xs font-semibold">Customer selling price ₹ *<input required type="number" min="0" max="1000000" step="0.01" value={price} onChange={e=>setPrice(e.target.value)} placeholder="Set the correct customer price" className="mt-1 w-full rounded-xl border border-[#d9ddd3] px-3 py-3 text-sm font-normal"/><span className="mt-1 block text-[11px] font-normal text-[#8a6a35]">This is the final price charged at checkout. ₹0 keeps the product unavailable to customers.</span></label>
        <div className="sm:col-span-2 flex flex-wrap justify-end gap-2"><button type="button" onClick={onClose} disabled={saving} className="rounded-full border border-[#d9ddd3] px-5 py-2.5 text-xs font-semibold">Cancel</button><button type="submit" disabled={saving} className="rounded-full bg-[#1d4837] px-6 py-2.5 text-xs font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save corrections"}</button></div>
      </form>
    </section>
  </div>;
}
