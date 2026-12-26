import { useState } from "react";
import { useLocation } from "wouter";
import { PackagePlus, Plus } from "lucide-react";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { SupabaseRetailerCataloguePage } from "@/components/SupabaseRetailerCataloguePage";
import { SupabaseRetailerInventory } from "@/components/SupabaseRetailerInventory";
import { AddRetailerStoreProductDialog } from "@/components/AddRetailerStoreProductDialog";
import { resolveRetailerWorkspaceAccess } from "@/lib/retailerWorkspaceAccess";

export default function RetailerProductsWorkspace() {
  const { user, authorization, authorizationLoading } = useOptionalSupabaseAuth();
  const [, setLocation] = useLocation();
  const { operationalStore: membership, organizationAdmin } = resolveRetailerWorkspaceAccess(authorization);
  const canManage = Boolean(membership && (
    organizationAdmin || ["owner", "admin", "manager", "stock_manager"].includes(membership.role)
  ));
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  if (authorizationLoading) {
    return <div className="grid min-h-32 place-items-center text-sm text-[#52665a]">Verifying store access…</div>;
  }

  return <div className="min-h-screen bg-[#f4f4ef]">
    {user && !membership ? <section className="mx-auto max-w-7xl px-4 pt-5 sm:px-7">
      <div className="rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5">
        <h2 className="font-semibold text-[#20382c]">Product / Inventory</h2>
        <p className="mt-1 text-xs leading-5 text-[#718176]">You can search the Lokli catalogue now. To add your own product to inventory, you’ll need a retailer store membership so its SKU and stock remain private to your mart.</p>
        <button type="button" onClick={() => setLocation("/retailer/onboarding")} className="mt-3 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white">Set up my store when ready</button>
      </div>
    </section> : null}
    {user && membership && canManage ? <>
      <section className="mx-auto max-w-7xl px-4 pt-5 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dbe0d7] bg-white p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-5 w-5 text-[#315e45]"/>
            <div>
              <h2 className="font-semibold">Product / Inventory · Store catalogue & stock</h2>
              <p className="mt-1 text-xs text-[#718176]">{membership.store?.[0]?.name ?? "Your mart"} · Add products directly without Lokli approval or a photo.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setAddProductOpen(true)} className="inline-flex items-center gap-2 rounded-full bg-[#1d4837] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#173b2d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b9477] focus-visible:ring-offset-2">
              <Plus className="h-4 w-4"/>Add product / SKU
            </button>
            <button type="button" onClick={() => document.getElementById("record-stock-movement")?.scrollIntoView({ behavior: "smooth", block: "start" })} className="inline-flex items-center gap-2 rounded-full border border-[#b8cbbd] bg-[#f1f6ef] px-4 py-2.5 text-xs font-semibold text-[#204c36] shadow-sm transition hover:bg-[#e5efe3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b9477] focus-visible:ring-offset-2">
              <Plus className="h-4 w-4"/>Add stock
            </button>
          </div>
        </div>
      </section>
      <AddRetailerStoreProductDialog
        storeId={membership.store_id}
        open={addProductOpen}
        onClose={() => setAddProductOpen(false)}
        onCreated={() => { setAddProductOpen(false); setRefreshKey(value => value + 1); }}
      />
    </> : null}
    <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-7">
      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-[#eaf3e7] px-3 py-1.5 font-semibold text-[#315e45]">Product catalogue & SKUs</span>
        <span className="rounded-full bg-[#e8eef8] px-3 py-1.5 font-semibold text-[#3c5e8a]">Stock, batches & movements</span>
      </div>
      <SupabaseRetailerCataloguePage key={"catalogue-" + refreshKey}/>
      {membership ? <div className="mt-7 border-t border-[#dbe0d7] pt-6"><SupabaseRetailerInventory key={"inventory-" + refreshKey} storeId={membership.store_id} storeName={membership.store?.[0]?.name ?? "Your mart"} canAdjust={canManage} canViewHistory={canManage}/></div> : null}
    </div>
  </div>;
}
