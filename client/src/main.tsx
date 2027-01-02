import { trpc } from "@/lib/trpc";
import { COOKIE_NAME, UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import { PlatformRoleProvider } from "./contexts/PlatformRoleContext";
import { getTrpcAuthHeaders } from "./lib/trpc-auth-headers";
import { SupabaseAuthProvider } from "./contexts/SupabaseAuthContext";
import "./index.css";

const queryClient = new QueryClient();

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;

  const isUnauthorized = error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;

  // Route users through Lokli's Supabase login instead of the retired Manus OAuth portal.
  if (window.location.pathname === "/auth") return;
  const nextPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.location.assign(`/auth?next=${encodeURIComponent(nextPath)}`);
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
        return getTrpcAuthHeaders();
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
