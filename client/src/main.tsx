import { trpc } from "@/lib/trpc";
import { COOKIE_NAME, UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import { startLogin } from "./const";
import { PlatformRoleProvider } from "./contexts/PlatformRoleContext";
import { getSupabaseClient } from "./lib/supabase";
import { SupabaseAuthProvider } from "./contexts/SupabaseAuthContext";
import "./index.css";

const queryClient = new QueryClient();

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;

  const isUnauthorized = error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;

  startLogin();
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Mutation Error]", error);
  }
});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      async headers() {
        const headers: Record<string, string> = {};
        // Preserve the legacy Manus fallback under its existing Authorization header.
        // Supabase identity is sent separately so the two token types can never
        // be confused or used to impersonate one another.
        try {
          const raw = sessionStorage.getItem("manus-cookie");
          if (raw) {
            const prefix = `${COOKIE_NAME}=`;
            const pair = raw.split(";").find(s => s.trim().startsWith(prefix));
            const token = pair?.trim().slice(prefix.length);
            if (token) headers.Authorization = `Bearer ${token}`;
          }
        } catch {
          // sessionStorage unavailable
        }

        try {
          const { data, error } = await getSupabaseClient().auth.getSession();
          if (!error && data.session?.access_token) {
            headers["x-lokli-supabase-token"] = data.session.access_token;
          }
        } catch {
          // Supabase may be unconfigured on a local/preview environment.
        }
        return headers;
      },
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    if (!import.meta.env.PROD) return;
    void navigator.serviceWorker.getRegistrations().then(async registrations => {
      const legacyRootWorkerUrl = new URL("/sw.js", window.location.origin).href;
      await Promise.all(registrations
        .filter(registration => registration.scope === new URL("/", window.location.origin).href &&
          (registration.active?.scriptURL === legacyRootWorkerUrl ||
            registration.waiting?.scriptURL === legacyRootWorkerUrl ||
            registration.installing?.scriptURL === legacyRootWorkerUrl))
        .map(registration => registration.unregister()));
      await navigator.serviceWorker.register("/customer/sw.js", { scope: "/customer" });
    }).catch(error => {
      console.error("[LOKLI customer PWA] Service worker setup failed", error);
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <SupabaseAuthProvider>
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <PlatformRoleProvider>
          <App />
        </PlatformRoleProvider>
      </QueryClientProvider>
    </trpc.Provider>
  </SupabaseAuthProvider>
);
