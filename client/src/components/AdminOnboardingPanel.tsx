import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

const fieldClass = "mt-2 w-full rounded-xl border border-[#d8d3e2] bg-white px-3 py-2.5 text-sm text-[#2d2a42]";

export default function AdminOnboardingPanel() {
  const retailerData = trpc.platform.adminRetailerOnboarding.useQuery();
  const customerData = trpc.platform.adminCustomerAccountLinks.useQuery();
  const [retailerUserId, setRetailerUserId] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [storeId, setStoreId] = useState("");
  const [customerUserId, setCustomerUserId] = useState("");
  const [customerId, setCustomerId] = useState("");

  const stores = useMemo(
    () => (retailerData.data?.pendingCompanies ?? []).filter(item => String(item.companyId) === companyId),
    [retailerData.data?.pendingCompanies, companyId],
  );

  const retailerProvision = trpc.platform.provisionRetailerMembership.useMutation({
    onSuccess: async () => {
      toast.success("Retailer access provisioned and audited.");
      setRetailerUserId("");
      setCompanyId("");
      setStoreId("");
      await retailerData.refetch();
    },
    onError: error => toast.error(error.message),
  });
  const customerProvision = trpc.platform.provisionCustomerMembership.useMutation({
    onSuccess: async () => {
      toast.success("Customer account linked and audited.");
      setCustomerUserId("");
      setCustomerId("");
      await Promise.all([retailerData.refetch(), customerData.refetch()]);
    },
    onError: error => toast.error(error.message),
  });

  const users = retailerData.data?.unassignedUsers ?? [];
  const customerRecords = customerData.data ?? [];

  return <section className="mt-6 grid gap-5 lg:grid-cols-2">
    <article className="rounded-[26px] border border-[#dfdae9] bg-white p-6">
      <p className="mono-face text-[10px] uppercase tracking-[.14em] text-[#766d96]">Admin-only · retailer access</p>
      <h2 className="mt-2 text-lg font-semibold">Approve a retailer account</h2>
      <p className="mt-2 text-xs leading-5 text-[#777281]">Choose an existing Lokli login, a pending retailer company and one of its active stores. Approval creates the retailer profile and activates the company in one database transaction.</p>
      <label className="mt-4 block text-xs font-semibold">Lokli user account
        <select className={fieldClass} value={retailerUserId} onChange={event => setRetailerUserId(event.target.value)}>
          <option value="">Select unassigned account</option>
          {users.map(user => <option key={user.userId} value={user.userId}>{user.name || "Unnamed account"} · {user.email || ("User #" + user.userId)}</option>)}
        </select>
      </label>
      <label className="mt-3 block text-xs font-semibold">Pending retailer company
        <select className={fieldClass} value={companyId} onChange={event => { setCompanyId(event.target.value); setStoreId(""); }}>
          <option value="">Select retailer</option>
          {(retailerData.data?.pendingCompanies ?? []).filter((item,index,array)=>array.findIndex(other=>other.companyId===item.companyId)===index).map(item => <option key={item.companyId} value={item.companyId}>{item.companyName} · {item.city || "City not set"}</option>)}
        </select>
      </label>
      <label className="mt-3 block text-xs font-semibold">Active store
        <select className={fieldClass} value={storeId} onChange={event => setStoreId(event.target.value)} disabled={!companyId}>
          <option value="">Select store</option>
          {stores.map(store => <option key={store.storeId} value={store.storeId}>{store.storeName}</option>)}
        </select>
      </label>
      <button type="button" disabled={!retailerUserId || !companyId || !storeId || retailerProvision.isPending} onClick={() => retailerProvision.mutate({ userId: Number(retailerUserId), companyId: Number(companyId), storeId: Number(storeId) })} className="mt-5 w-full rounded-full bg-[#4f4873] px-4 py-3 text-xs font-semibold text-white disabled:opacity-40">{retailerProvision.isPending ? "Approving…" : "Approve retailer access"}</button>
      {retailerData.isLoading ? <p className="mt-3 text-xs text-[#777281]">Loading pending retailer records…</p> : null}
      {!retailerData.isLoading && !users.length ? <p className="mt-3 text-xs text-[#777281]">No unassigned Lokli accounts are available.</p> : null}
    </article>

    <article className="rounded-[26px] border border-[#dfdae9] bg-white p-6">
      <p className="mono-face text-[10px] uppercase tracking-[.14em] text-[#766d96]">Admin-only · customer identity</p>
      <h2 className="mt-2 text-lg font-semibold">Link a customer account</h2>
      <p className="mt-2 text-xs leading-5 text-[#777281]">Connect a verified store customer record to an existing Lokli login. This is required before that customer can view or redeem real loyalty points.</p>
      <label className="mt-4 block text-xs font-semibold">Lokli user account
        <select className={fieldClass} value={customerUserId} onChange={event => setCustomerUserId(event.target.value)}>
          <option value="">Select unassigned account</option>
          {users.map(user => <option key={user.userId} value={user.userId}>{user.name || "Unnamed account"} · {user.email || ("User #" + user.userId)}</option>)}
        </select>
      </label>
      <label className="mt-3 block text-xs font-semibold">Unlinked store customer
        <select className={fieldClass} value={customerId} onChange={event => setCustomerId(event.target.value)}>
          <option value="">Select customer record</option>
          {customerRecords.map(customer => <option key={customer.customerId} value={customer.customerId}>{customer.customerName} · {customer.customerPhone} · {customer.storeName}</option>)}
        </select>
      </label>
      <button type="button" disabled={!customerUserId || !customerId || customerProvision.isPending} onClick={() => customerProvision.mutate({ userId: Number(customerUserId), customerId: Number(customerId) })} className="mt-5 w-full rounded-full bg-[#315e45] px-4 py-3 text-xs font-semibold text-white disabled:opacity-40">{customerProvision.isPending ? "Linking…" : "Link customer account"}</button>
      {customerData.isLoading ? <p className="mt-3 text-xs text-[#777281]">Loading unlinked customer records…</p> : null}
      {!customerData.isLoading && !customerRecords.length ? <p className="mt-3 text-xs text-[#777281]">No unlinked customers at active stores.</p> : null}
    </article>
  </section>;
}
