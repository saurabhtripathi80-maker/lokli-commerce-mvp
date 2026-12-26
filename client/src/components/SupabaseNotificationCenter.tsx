import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, CheckCheck, Clock3 } from "lucide-react";
import { Link } from "wouter";
import { useOptionalSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";

type Notification = {
  id: string;
  recipient_user_id: string;
  title: string;
  body: string;
  target_path: string;
  created_at: string;
  read_at: string | null;
  source: "orders" | "supplier";
  notification_type?: string;
  store_id?: string | null;
  store_order_id?: string | null;
};

export function resolveNotificationTargetPath(row: Pick<Notification, "source" | "target_path" | "store_order_id">, role: "retailer" | "customer" | "admin") {
  if (row.source === "supplier") return row.target_path;
  if (role === "customer") {
    return row.store_order_id
      ? `/customer/orders?orderId=${encodeURIComponent(row.store_order_id)}`
      : "/customer/orders";
  }
  if (role === "retailer") return "/retailer/orders";
  return row.target_path;
}

export function SupabaseNotificationCenter({ role, dark = false }: { role: "retailer" | "customer" | "admin"; dark?: boolean }) {
  const { user } = useOptionalSupabaseAuth();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user || role === "admin") { setRows([]); return; }
    setLoading(true);
    setError("");
    try {
      const db = getSupabaseClient();
      const [orders, operational] = await Promise.all([
        db.from("user_notifications")
          .select("id,recipient_user_id,notification_type,store_id,store_order_id,title,body,target_path,created_at,read_at")
          .eq("recipient_user_id", user.id)
          .order("created_at", { ascending: false }).limit(25),
        role === "retailer"
          ? db.from("supplier_operational_notifications")
              .select("id,recipient_user_id,title,body,target_path,created_at,read_at")
              .eq("recipient_user_id", user.id).eq("organization_type", "retailer")
              .order("created_at", { ascending: false }).limit(25)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (orders.error) throw orders.error;
      if (operational.error) throw operational.error;
      const orderRows = (orders.data ?? []).map(row => ({ ...row, source: "orders" as const }));
      const operationalRows = (operational.data ?? []).map(row => ({ ...row, source: "supplier" as const }));
      setRows([...orderRows, ...operationalRows]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 25) as Notification[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Notifications could not be loaded.");
    } finally { setLoading(false); }
  }, [role, user]);

  useEffect(() => {
    void load();
    if (!user || role === "admin") return;
    const supabase = getSupabaseClient();
    const channel = supabase.channel("user-notifications-" + user.id)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "user_notifications",
        filter: "recipient_user_id=eq." + user.id,
      }, () => { void load(); });
    if (role === "retailer") channel.on("postgres_changes", {
      event: "INSERT", schema: "public", table: "supplier_operational_notifications",
      filter: "recipient_user_id=eq." + user.id,
    }, () => { void load(); });
    channel.subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load, role, user]);

  const unread = useMemo(() => rows.filter(row => !row.read_at).length, [rows]);

  const markRead = async (notificationId: string) => {
    if (!user) return;
    const row = rows.find(item => item.id === notificationId);
    if (!row) return;
    setBusy(true);
    try {
      const readAt = new Date().toISOString();
      const db = getSupabaseClient();
      const result = row.source === "supplier"
        ? await db.from("supplier_operational_notifications").update({ read_at: readAt }).eq("id", notificationId).eq("recipient_user_id", user.id).is("read_at", null)
        : await db.from("user_notifications").update({ read_at: readAt }).eq("id", notificationId).eq("recipient_user_id", user.id).is("read_at", null);
      if (result.error) throw result.error;
      setRows(current => current.map(item => item.id === notificationId ? { ...item, read_at: readAt } : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not mark notification as read.");
    } finally { setBusy(false); }
  };

  const markAllRead = async () => {
    if (!user || unread === 0) return;
    setBusy(true);
    try {
      const readAt = new Date().toISOString();
      const db = getSupabaseClient();
      const orderResult = await db.from("user_notifications").update({ read_at: readAt })
        .eq("recipient_user_id", user.id).is("read_at", null);
      if (orderResult.error) throw orderResult.error;
      if (role === "retailer") {
        const operationalResult = await db.from("supplier_operational_notifications").update({ read_at: readAt })
          .eq("recipient_user_id", user.id).eq("organization_type", "retailer").is("read_at", null);
        if (operationalResult.error) throw operationalResult.error;
      }
      setRows(current => current.map(row => row.read_at ? row : { ...row, read_at: readAt }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not mark notifications as read.");
    } finally { setBusy(false); }
  };

  if (role === "admin") return null;
  const foreground = dark ? "text-[#f8fbf4]" : "text-[#223c2f]";
  const muted = dark ? "text-[#c7dac9]" : "text-[#68756b]";
  const panel = dark ? "border-white/10 bg-[#203d31]" : "border-[#ded7c8] bg-[#fffdf7]";

  return <div className="relative">
    <button type="button" aria-label={"Notifications" + (unread ? ", " + unread + " unread" : "")} aria-expanded={open}
      onClick={() => { setOpen(value => !value); if (!open) void load(); }}
      className={"relative grid h-9 w-9 place-items-center rounded-full border transition " + (open ? (dark ? "border-[#c7d8bf] bg-white/20" : "border-[#315e45] bg-[#dcebd8]") : (dark ? "border-white/20 bg-white/5" : "border-[#d8d2c3] bg-[#fbfaf3]"))}>
      <Bell className="h-4 w-4" />
      {unread > 0 ? <span className="absolute -right-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-[#d96645] px-1 text-[9px] font-bold leading-none text-white">{unread > 99 ? "99+" : unread}</span> : null}
    </button>
    {open ? <section role="dialog" aria-label="Recent notifications" className={"absolute right-0 top-full z-[60] mt-2 w-[min(92vw,370px)] overflow-hidden rounded-2xl border p-2 shadow-[0_18px_45px_rgba(25,51,38,.2)] " + panel + " " + foreground}>
      <header className="flex items-center justify-between gap-3 px-3 pb-3 pt-2">
        <div><p className="text-[10px] font-semibold uppercase tracking-[.16em] opacity-70">Lokli alerts</p><h2 className="mt-1 text-sm font-semibold">Recent alerts and messages</h2></div>
        <button type="button" disabled={busy || unread === 0} onClick={() => void markAllRead()} className={"inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-semibold disabled:opacity-40 " + muted}><CheckCheck className="h-3.5 w-3.5" />Mark all read</button>
      </header>
      {error ? <p role="alert" className="mx-2 mb-2 rounded-lg bg-[#fff1e8] p-2 text-[11px] text-[#9a4934]">{error}</p> : null}
      {loading && rows.length === 0 ? <p className={"px-3 py-5 text-center text-xs " + muted}>Loading notifications…</p>
        : rows.length === 0 ? <p className={"border-t px-3 py-6 text-center text-xs " + muted + " " + (dark ? "border-white/10" : "border-[#e8e2d6]")}>{user ? "You’re all caught up. New order and supplier network alerts will appear here." : "Sign in to receive your order alerts here."}</p>
        : <div className="max-h-[min(65vh,440px)] overflow-y-auto">{rows.map(row => <article key={row.id} className={"border-t px-3 py-3 " + (dark ? "border-white/10" : "border-[#e8e2d6]") + " " + (row.read_at ? "opacity-75" : "")}>
          <div className="flex items-start gap-2">
            <span className={"mt-1.5 h-2 w-2 shrink-0 rounded-full " + (row.read_at ? "bg-[#8a958b]" : "bg-[#d96645]")} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold">{row.title}</p>
              <p className={"mt-1 text-[11px] leading-4 " + muted}>{row.body}</p>
              <div className={"mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] " + muted}>
                <span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(row.created_at))}</span>
                <Link href={resolveNotificationTargetPath(row, role)} onClick={() => { if (!row.read_at) void markRead(row.id); setOpen(false); }} className="font-semibold underline underline-offset-2">{row.source === "supplier" ? "Open supplier workflow" : role === "retailer" ? "Open orders" : "Track order"}</Link>
              </div>
            </div>
          </div>
        </article>)}</div>}
      <footer className={"border-t px-3 pt-2 text-right " + (dark ? "border-white/10" : "border-[#e8e2d6]")}>
        <button type="button" onClick={() => setOpen(false)} className={"rounded-lg px-3 py-2 text-xs font-semibold " + muted}>Close</button>
      </footer>
    </section> : null}
  </div>;
}
