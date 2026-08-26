import fs from "node:fs";
const path = "client/src/components/PlatformTopbar.tsx";
const source = fs.readFileSync(path, "utf8");
const start = source.indexOf("      {notificationsOpen ? <div id=\"lokli-notification-center\"");
const end = source.indexOf("\n      {menuOpen ?", start);
if (start < 0 || end < 0) throw new Error("Notification center block not found");
const replacement = String.raw`      {notificationsOpen ? (
        <div id="lokli-notification-center" role="dialog" aria-label="Recent notifications" className={\`absolute right-3 top-full mt-2 w-[min(92vw,360px)] overflow-hidden rounded-2xl border p-2 shadow-[0_18px_45px_rgba(25,51,38,.18)] __DOLLAR__{dark ? "border-white/10 bg-[#203d31] text-[#f8fbf4]" : "border-[#ded7c8] bg-[#fffdf7] text-[#223c2f]"}\`}>
          <div className="flex items-start justify-between gap-3 px-3 pb-2 pt-2">
            <div>
              <p className={\`mono-face text-[10px] uppercase tracking-[.16em] __DOLLAR__{dark ? "text-[#a9c5af]" : "text-[#748479]"}\`}>Notifications</p>
              <p className="mt-1 text-sm font-semibold">Recent alerts and messages</p>
            </div>
            <span className="rounded-full bg-[#d96645] px-2 py-1 text-[9px] font-bold text-white">{unreadCount} unread</span>
          </div>
          {notificationItems.map(notification => (
            <div key={\`__DOLLAR__{notification.id}-__DOLLAR__{notification.title}\`} className={\`border-t px-3 py-3 __DOLLAR__{dark ? "border-white/10" : "border-[#e8e2d6]"}\`}>
              <div className="flex items-start gap-2">
                <span className={\`mt-1 h-2 w-2 shrink-0 rounded-full __DOLLAR__{notification.tone === "amber" ? "bg-[#d39b39]" : notification.tone === "green" ? "bg-[#5c9366]" : "bg-[#8a83ad]"}\`} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold">{notification.title}</p>
                  <p className={\`mt-1 text-[11px] leading-4 __DOLLAR__{dark ? "text-[#c7dac9]" : "text-[#68756b]"}\`}>{notification.body}</p>
                  <Link href={notification.targetHref} onClick={() => { if (notification.id) markReadMutation.mutate({ notificationId: notification.id }); setNotificationsOpen(false); }} className={\`mt-2 inline-flex text-[10px] font-semibold underline-offset-2 hover:underline __DOLLAR__{dark ? "text-[#d7e6d7]" : "text-[#315e45]"}\`}>{notification.targetLabel}</Link>
                </div>
              </div>
            </div>
          ))}
          {!notificationsQuery.data?.length ? <p className={\`border-t px-3 py-2 text-[10px] __DOLLAR__{dark ? "border-white/10 text-[#a9c5af]" : "border-[#e8e2d6] text-[#748479]"}\`}>Live notifications will replace this workspace preview as alerts are generated.</p> : null}
          <div className={\`flex items-center gap-2 border-t px-3 pt-2 __DOLLAR__{dark ? "border-white/10" : "border-[#e8e2d6]"}\`}>
            <button type="button" disabled={markAllMutation.isPending || unreadCount === 0} onClick={() => markAllMutation.mutate()} className={\`flex-1 rounded-xl px-3 py-2 text-left text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 __DOLLAR__{dark ? "text-[#c7dac9] hover:bg-white/10" : "text-[#42604b] hover:bg-[#eff3eb]"}\`}>Mark all as read</button>
            <button type="button" onClick={() => setNotificationsOpen(false)} className={\`rounded-xl px-3 py-2 text-xs font-semibold __DOLLAR__{dark ? "text-[#c7dac9] hover:bg-white/10" : "text-[#42604b] hover:bg-[#eff3eb]"}\`}>Close</button>
          </div>
        </div>
      ) : null}`.replaceAll("__DOLLAR__", "$");
fs.writeFileSync(path, source.slice(0, start) + replacement + source.slice(end));
