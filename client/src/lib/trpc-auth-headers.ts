import { COOKIE_NAME } from "@shared/const";
import { getSupabaseClient } from "@/lib/supabase";

type AuthHeaderDependencies = {
  readLegacyCookie?: () => string | null;
  readSupabaseAccessToken?: () => Promise<string | null>;
};

function readLegacyCookieFromSessionStorage(): string | null {
  try {
    return sessionStorage.getItem("manus-cookie");
  } catch {
    return null;
  }
}

async function readSupabaseAccessToken(): Promise<string | null> {
  try {
    const { data, error } = await getSupabaseClient().auth.getSession();
    return !error ? data.session?.access_token ?? null : null;
  } catch {
    // Supabase may be unconfigured in local/preview environments.
    return null;
  }
}

/**
 * Keeps legacy Manus and Supabase credentials in separate headers.
 * Supabase tokens are never copied into Authorization (legacy auth).
 */
export async function getTrpcAuthHeaders(
  dependencies: AuthHeaderDependencies = {},
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  const readLegacyCookie = dependencies.readLegacyCookie ?? readLegacyCookieFromSessionStorage;
  const readSupabaseToken = dependencies.readSupabaseAccessToken ?? readSupabaseAccessToken;

  try {
    const raw = readLegacyCookie();
    if (raw) {
      const prefix = `${COOKIE_NAME}=`;
      const pair = raw.split(";").find((part) => part.trim().startsWith(prefix));
      const token = pair?.trim().slice(prefix.length);
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Legacy session storage is optional.
  }

  try {
    const token = await readSupabaseToken();
    if (token) headers["x-lokli-supabase-token"] = token;
  } catch {
    // Supabase session retrieval must not break legacy requests.
  }

  return headers;
}
