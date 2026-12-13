import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";

type AuthActionResult = {
  error: string | null;
  needsEmailConfirmation?: boolean;
};

export type LokliOrganizationMembership = {
  id: string;
  organization_id: string;
  role: "owner" | "admin" | "manager" | "staff" | "viewer";
  status: "invited" | "active" | "suspended";
  organization: Array<{
    id: string;
    name: string;
    organization_type: "retailer" | "supplier" | "brand";
    status: "pending" | "active" | "suspended";
  }>;
};

export type LokliStoreMembership = {
  id: string;
  store_id: string;
  organization_id: string;
  role: "owner" | "admin" | "manager" | "cashier" | "stock_manager" | "viewer";
  status: "invited" | "active" | "suspended";
  store: Array<{
    id: string;
    name: string;
    status: "draft" | "active" | "suspended";
    locality: string | null;
    city: string | null;
  }>;
};

type OrganizationRelation = LokliOrganizationMembership["organization"][number];
type StoreRelation = LokliStoreMembership["store"][number];

function normalizeRelation<T>(value: T | T[] | null | undefined): T[] {
  if (Array.isArray(value)) return value;
  return value == null ? [] : [value];
}

function normalizeOrganizationMemberships(rows: unknown): LokliOrganizationMembership[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    const membership = row as Omit<LokliOrganizationMembership, "organization"> & {
      organization?: OrganizationRelation | OrganizationRelation[] | null;
    };
    return { ...membership, organization: normalizeRelation(membership.organization) };
  });
}

function normalizeStoreMemberships(rows: unknown): LokliStoreMembership[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    const membership = row as Omit<LokliStoreMembership, "store"> & {
      store?: StoreRelation | StoreRelation[] | null;
    };
    return { ...membership, store: normalizeRelation(membership.store) };
  });
}

export type LokliAuthorizationContext = {
  userId: string;
  email: string | null;
  profileExists: boolean;
  organizationMemberships: LokliOrganizationMembership[];
  storeMemberships: LokliStoreMembership[];
};

type SupabaseAuthContextValue = {
  configured: boolean;
  loading: boolean;
  user: User | null;
  authorization: LokliAuthorizationContext | null;
  authorizationLoading: boolean;
  authorizationError: string | null;
  refreshAuthorization: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (fullName: string, email: string, password: string) => Promise<AuthActionResult>;
  signOut: () => Promise<AuthActionResult>;
};

const SupabaseAuthContext = createContext<SupabaseAuthContextValue | null>(null);

export function SupabaseAuthProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authorization, setAuthorization] = useState<LokliAuthorizationContext | null>(null);
  const [authorizationLoading, setAuthorizationLoading] = useState(false);
  const [authorizationError, setAuthorizationError] = useState<string | null>(null);
  const authorizationSequence = useRef(0);

  const refreshAuthorization = useCallback(async () => {
    const sequence = ++authorizationSequence.current;
    setAuthorizationLoading(true);
    setAuthorizationError(null);
    try {
      const supabase = getSupabaseClient();
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sequence !== authorizationSequence.current) return;
      if (sessionError) throw sessionError;
      const session = sessionData.session;
      if (!session) {
        setAuthorization(null);
        setAuthorizationError(null);
        return;
      }

      const { data: identity, error: identityError } = await supabase.functions.invoke(
        "lokli-auth-context",
        { method: "GET" },
      );
      if (sequence !== authorizationSequence.current) return;
      if (identityError) throw identityError;
      if (
        identity?.authenticated !== true ||
        identity?.user?.id !== session.user.id
      ) {
        throw new Error("Lokli could not verify this Supabase account.");
      }

      const { error: invitationError } = await supabase.rpc("accept_lokli_organization_email_invitations");
      if (invitationError) throw invitationError;
      const { error: storeInvitationError } = await supabase.rpc("accept_lokli_store_email_invitations");
      if (sequence !== authorizationSequence.current) return;
      if (storeInvitationError) throw storeInvitationError;

      const [organizationResult, storeResult] = await Promise.all([
        supabase
          .from("organization_memberships")
          .select("id, organization_id, role, status, organization:organizations(id, name, organization_type, status)")
          .eq("user_id", session.user.id),
        supabase
          .from("store_memberships")
          .select("id, store_id, organization_id, role, status, store:stores(id, name, status, locality, city)")
          .eq("user_id", session.user.id),
      ]);

      if (sequence !== authorizationSequence.current) return;
      if (organizationResult.error) throw organizationResult.error;
      if (storeResult.error) throw storeResult.error;

      setAuthorization({
        userId: identity.user.id,
        email: identity.user.email ?? null,
        profileExists: identity.user.profileExists === true,
        organizationMemberships: normalizeOrganizationMemberships(organizationResult.data),
        storeMemberships: normalizeStoreMemberships(storeResult.data),
      });
    } catch (error) {
      if (sequence !== authorizationSequence.current) return;
      const message = error instanceof Error ? error.message : "Could not load account permissions.";
      setAuthorization(null);
      setAuthorizationError(message);
      throw error;
    } finally {
      if (sequence === authorizationSequence.current) setAuthorizationLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      setAuthorizationLoading(false);
      return;
    }

    const supabase = getSupabaseClient();
    let active = true;
    let verificationSequence = 0;

    const verifySession = async (session: Session | null) => {
      const sequence = ++verificationSequence;
      const authorizationRequest = ++authorizationSequence.current;
      if (!session) {
        if (!active || sequence !== verificationSequence || authorizationRequest !== authorizationSequence.current) return;
        setAuthorization(null);
        setAuthorizationError(null);
        setAuthorizationLoading(false);
        return;
      }

      setAuthorizationLoading(true);
      setAuthorizationError(null);
      try {
        const { data: identity, error: identityError } = await supabase.functions.invoke(
          "lokli-auth-context",
          { method: "GET" },
        );
        if (!active || sequence !== verificationSequence || authorizationRequest !== authorizationSequence.current) return;
        if (identityError) throw identityError;
        if (identity?.authenticated !== true || identity?.user?.id !== session.user.id) {
          throw new Error("Lokli could not verify this Supabase account.");
        }

        const { error: invitationError } = await supabase.rpc("accept_lokli_organization_email_invitations");
        if (invitationError) throw invitationError;
        const { error: storeInvitationError } = await supabase.rpc("accept_lokli_store_email_invitations");
        if (storeInvitationError) throw storeInvitationError;

        const [organizationResult, storeResult] = await Promise.all([
          supabase
            .from("organization_memberships")
            .select("id, organization_id, role, status, organization:organizations(id, name, organization_type, status)")
            .eq("user_id", session.user.id),
          supabase
            .from("store_memberships")
            .select("id, store_id, organization_id, role, status, store:stores(id, name, status, locality, city)")
            .eq("user_id", session.user.id),
        ]);
        if (!active || sequence !== verificationSequence || authorizationRequest !== authorizationSequence.current) return;
        if (organizationResult.error) throw organizationResult.error;
        if (storeResult.error) throw storeResult.error;

        setAuthorization({
          userId: identity.user.id,
          email: identity.user.email ?? null,
          profileExists: identity.user.profileExists === true,
          organizationMemberships: normalizeOrganizationMemberships(organizationResult.data),
          storeMemberships: normalizeStoreMemberships(storeResult.data),
        });
        setAuthorizationError(null);
      } catch (error) {
        if (!active || sequence !== verificationSequence || authorizationRequest !== authorizationSequence.current) return;
        const message = error instanceof Error ? error.message : "Could not load account permissions.";
        setAuthorization(null);
        setAuthorizationError(message);
      } finally {
        if (active && sequence === verificationSequence && authorizationRequest === authorizationSequence.current) {
          setAuthorizationLoading(false);
        }
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      setLoading(false);
      // Defer Supabase network calls until after the auth callback returns.
      queueMicrotask(() => void verifySession(session));
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) console.error("[Lokli Supabase Auth] Session restore failed:", error.message);
      setUser(data.session?.user ?? null);
      setLoading(false);
      void verifySession(data.session);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [configured]);

  const value = useMemo<SupabaseAuthContextValue>(() => ({
    configured,
    loading,
    user,
    authorization,
    authorizationLoading,
    authorizationError,
    refreshAuthorization,
    async signIn(email, password) {
      const { error } = await getSupabaseClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      return { error: error?.message ?? null };
    },
    async signUp(fullName, email, password) {
      const { data, error } = await getSupabaseClient().auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() },
        },
      });
      return {
        error: error?.message ?? null,
        needsEmailConfirmation: !error && !data.session,
      };
    },
    async signOut() {
      const { error } = await getSupabaseClient().auth.signOut();
      return { error: error?.message ?? null };
    },
  }), [
    configured,
    loading,
    user,
    authorization,
    authorizationLoading,
    authorizationError,
    refreshAuthorization,
  ]);

  return (
    <SupabaseAuthContext.Provider value={value}>
      {children}
    </SupabaseAuthContext.Provider>
  );
}

export function useOptionalSupabaseAuth() {
  const context = useContext(SupabaseAuthContext);
  return context ?? {
    configured: false,
    user: null,
    loading: true,
    authorization: null,
    authorizationLoading: true,
    authorizationError: null,
    signIn: async () => ({ error: "Supabase auth provider is unavailable." }),
    signUp: async () => ({ error: "Supabase auth provider is unavailable." }),
    signOut: async () => ({ error: "Supabase auth provider is unavailable." }),
    refreshAuthorization: async () => { throw new Error("Supabase auth provider is unavailable."); },
  };
}

export function useSupabaseAuth() {
  const context = useContext(SupabaseAuthContext);
  if (!context) {
    throw new Error("useSupabaseAuth must be used inside SupabaseAuthProvider");
  }
  return context;
}
