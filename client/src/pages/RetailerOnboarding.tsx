import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Store } from "lucide-react";
import { LokliMark } from "@/components/LokliMark";
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { getSupabaseClient } from "@/lib/supabase";
import RetailerStoreConfiguration from "@/components/RetailerStoreConfiguration";
import RetailerOnboardingDocuments from "@/components/RetailerOnboardingDocuments";

export default function RetailerOnboarding() {
  const [, setLocation] = useLocation();
  const returnPath = window.location.pathname === "/retailer/settings" ? "/retailer/settings" : "/retailer/onboarding";
  const { configured, loading, user, authorization, authorizationLoading, authorizationError, refreshAuthorization } = useSupabaseAuth();
  const [onboardingScopes, setOnboardingScopes] = useState<Array<{ organization_id: string; organization_role: string; organization_status: string; store_id: string; store_status: string }>>([]);
  const [onboardingScopesLoading, setOnboardingScopesLoading] = useState(true);
  const [onboardingScopesError, setOnboardingScopesError] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [gstin, setGstin] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [locality, setLocality] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [deliveryRadius, setDeliveryRadius] = useState("5");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [created, setCreated] = useState(false);
  const [teamMembers, setTeamMembers] = useState<Array<{ membership_id: string; user_id: string; email: string | null; full_name: string | null; role: string; status: string; created_at: string }>>([]);
  const [teamInvitations, setTeamInvitations] = useState<Array<{ invitation_id: string; email: string; role: string; status: string; expires_at: string; created_at: string }>>([]);
  const [teamRoleDrafts, setTeamRoleDrafts] = useState<Record<string, string>>({});
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("staff");
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamMessage, setTeamMessage] = useState("");
  const [manageableStoreId, setManageableStoreId] = useState("");
  const [storeProfileDraft, setStoreProfileDraft] = useState({ name: "", address_line1: "", address_line2: "", locality: "", city: "", state: "", postal_code: "", delivery_radius_km: "5", latitude: "", longitude: "" });
  const [storeLocationBusy, setStoreLocationBusy] = useState(false);
  const [storeProfileBusy, setStoreProfileBusy] = useState(false);
  const [storeProfileLoading, setStoreProfileLoading] = useState(false);
  const [storeProfileMessage, setStoreProfileMessage] = useState("");
  const [storeProfileSavedToast, setStoreProfileSavedToast] = useState(false);
  const [storeTeamMembers, setStoreTeamMembers] = useState<Array<{ membership_id: string; store_id: string; user_id: string; email: string | null; full_name: string | null; role: string; status: string; created_at: string }>>([]);
  const [storeTeamInvitations, setStoreTeamInvitations] = useState<Array<{ invitation_id: string; store_id: string; email: string; role: string; status: string; expires_at: string; created_at: string }>>([]);
  const [storeTeamRoleDrafts, setStoreTeamRoleDrafts] = useState<Record<string, string>>({});
  const [storeInviteEmail, setStoreInviteEmail] = useState("");
  const [storeInviteRole, setStoreInviteRole] = useState("cashier");
  const [storeTeamBusy, setStoreTeamBusy] = useState(false);
  const [storeTeamLoading, setStoreTeamLoading] = useState(false);
  const [storeTeamMessage, setStoreTeamMessage] = useState("");
  const storeTeamRequestRef = useRef(0);
  const [branchName, setBranchName] = useState("");
  const [branchAddress, setBranchAddress] = useState("");
  const [branchLocality, setBranchLocality] = useState("");
  const [branchCity, setBranchCity] = useState("");
  const [branchState, setBranchState] = useState("");
  const [branchPostalCode, setBranchPostalCode] = useState("");
  const [branchRadius, setBranchRadius] = useState("5");
  const [branchBusy, setBranchBusy] = useState(false);
  const [branchMessage, setBranchMessage] = useState("");

  const manageableStores = useMemo(
    () => (authorization?.storeMemberships ?? []).filter(
      membership => membership.status === "active"
        && ["owner", "admin", "manager"].includes(membership.role)
        && membership.store?.[0],
    ),
    [authorization],
  );
  const selectedStoreMembership = manageableStores.find(membership => membership.store_id === manageableStoreId)
    ?? manageableStores[0];

  useEffect(() => {
    if (!loading && !user) setLocation(`/auth?next=${returnPath}`);
  }, [loading, user, setLocation]);

  useEffect(() => {
    let current = true;
    async function loadOnboardingScopes() {
      if (loading || !user) {
        if (current) setOnboardingScopesLoading(Boolean(loading));
        return;
      }
      setOnboardingScopesLoading(true);
      setOnboardingScopesError("");
      try {
        const { data, error } = await getSupabaseClient().rpc("get_lokli_retailer_onboarding_scopes_v1");
        if (error) throw error;
        const validScopes = Array.isArray(data) ? data.filter((row: unknown): row is {
          organization_id: string; organization_role: string; organization_status: string;
          store_id: string; store_status: string;
        } => typeof row === "object" && row !== null
          && typeof (row as Record<string, unknown>).organization_id === "string"
          && typeof (row as Record<string, unknown>).store_id === "string"
          && ["owner", "admin"].includes(String((row as Record<string, unknown>).organization_role))
          && ["pending", "active"].includes(String((row as Record<string, unknown>).organization_status))
          && ["draft", "active"].includes(String((row as Record<string, unknown>).store_status))) : [];
        if (current) setOnboardingScopes(validScopes);
      } catch (error) {
        if (current) {
          setOnboardingScopes([]);
          setOnboardingScopesError(error instanceof Error ? error.message : "Retailer setup permissions could not be verified.");
        }
      } finally {
        if (current) setOnboardingScopesLoading(false);
      }
    }
    void loadOnboardingScopes();
    return () => { current = false; };
  }, [loading, user?.id]);

  const existingRetailer = useMemo(() => {
    if (!authorization || onboardingScopes.length === 0) return undefined;
    const allowedOrganizationIds = new Set(onboardingScopes.map(scope => scope.organization_id));
    return authorization.organizationMemberships.find(
      membership => membership.status === "active"
        && ["owner", "admin"].includes(membership.role)
        && allowedOrganizationIds.has(membership.organization_id)
        && membership.organization?.some(org => org.organization_type === "retailer"),
    );
  }, [authorization, onboardingScopes]);

  async function refreshTeamManagement(organizationId: string) {
    setTeamLoading(true);
    try {
      const [membersResult, invitationsResult] = await Promise.all([
        getSupabaseClient().rpc("list_lokli_organization_members", { p_organization_id: organizationId }),
        getSupabaseClient().rpc("list_lokli_organization_invitations", { p_organization_id: organizationId }),
      ]);
      if (membersResult.error) throw membersResult.error;
      if (invitationsResult.error) throw invitationsResult.error;
      const members = (membersResult.data ?? []) as typeof teamMembers;
      setTeamMembers(members);
      setTeamRoleDrafts(Object.fromEntries(members.map(member => [member.membership_id, member.role])));
      setTeamInvitations((invitationsResult.data ?? []) as typeof teamInvitations);
    } catch (error) {
      setTeamMessage(error instanceof Error ? error.message : "Team details could not be loaded.");
    } finally {
      setTeamLoading(false);
    }
  }

  useEffect(() => {
    if (!existingRetailer || !["owner", "admin"].includes(existingRetailer.role)) return;
    void refreshTeamManagement(existingRetailer.organization_id);
  }, [existingRetailer?.organization_id, existingRetailer?.role]);

  async function handleInviteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!existingRetailer) return;
    setTeamBusy(true);
    setTeamMessage("");
    try {
      const { data: invitationId, error } = await getSupabaseClient().rpc("create_lokli_organization_email_invitation", {
        p_organization_id: existingRetailer.organization_id,
        p_email: inviteEmail.trim().toLowerCase(),
        p_role: inviteRole,
      });
      if (error) throw error;
      const { error: emailError } = await getSupabaseClient().auth.signInWithOtp({
        email: inviteEmail.trim().toLowerCase(),
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/auth?next=${returnPath}`,
        },
      });
      setInviteEmail("");
      await refreshTeamManagement(existingRetailer.organization_id);
      setTeamMessage(emailError
        ? `Invitation saved (${String(invitationId).slice(0, 8)}…). The sign-in email could not be sent: ${emailError.message}. Ask the teammate to sign up with the invited email address.`
        : "Invitation saved and a secure sign-in link has been sent. The teammate must open it using the invited email address.");
    } catch (error) {
      setTeamMessage(error instanceof Error ? error.message : "The invitation could not be created.");
    } finally {
      setTeamBusy(false);
    }
  }

  async function handleMemberUpdate(membershipId: string, newRole: string) {
    if (!existingRetailer) return;
    setTeamBusy(true);
    setTeamMessage("");
    try {
      const { error } = await getSupabaseClient().rpc("manage_lokli_organization_member", {
        p_organization_id: existingRetailer.organization_id,
        p_membership_id: membershipId,
        p_new_role: newRole,
        p_new_status: null,
      });
      if (error) throw error;
      await refreshTeamManagement(existingRetailer.organization_id);
      setTeamMessage("Team member role updated.");
      await refreshAuthorization();
    } catch (error) {
      setTeamMessage(error instanceof Error ? error.message : "The role could not be updated.");
    } finally {
      setTeamBusy(false);
    }
  }

  async function handleMemberStatus(membershipId: string, status: "active" | "suspended") {
    if (!existingRetailer) return;
    setTeamBusy(true);
    setTeamMessage("");
    try {
      const { error } = await getSupabaseClient().rpc("manage_lokli_organization_member", {
        p_organization_id: existingRetailer.organization_id,
        p_membership_id: membershipId,
        p_new_role: null,
        p_new_status: status,
      });
      if (error) throw error;
      await refreshTeamManagement(existingRetailer.organization_id);
      setTeamMessage(status === "suspended" ? "Member suspended across the organisation's stores." : "Organisation membership reactivated. Store access remains suspended until separately restored.");
      await refreshAuthorization();
    } catch (error) {
      setTeamMessage(error instanceof Error ? error.message : "Member status could not be changed.");
    } finally {
      setTeamBusy(false);
    }
  }

  async function handleOwnershipTransfer(membershipId: string) {
    if (!existingRetailer) return;
    const target = teamMembers.find(member => member.membership_id === membershipId);
    if (!target || !window.confirm(`Transfer organisation ownership to ${target.full_name || target.email || "this member"}? Your role will become admin.`)) return;
    setTeamBusy(true);
    setTeamMessage("");
    try {
      const { error } = await getSupabaseClient().rpc("transfer_lokli_organization_ownership", {
        p_organization_id: existingRetailer.organization_id,
        p_new_owner_membership_id: membershipId,
      });
      if (error) throw error;
      await refreshAuthorization();
      await refreshTeamManagement(existingRetailer.organization_id);
      setTeamMessage("Ownership transferred. Your organisation role is now admin.");
    } catch (error) {
      setTeamMessage(error instanceof Error ? error.message : "Ownership could not be transferred.");
    } finally {
      setTeamBusy(false);
    }
  }

  async function handleRevokeInvitation(invitationId: string) {
    if (!existingRetailer) return;
    setTeamBusy(true);
    setTeamMessage("");
    try {
      const { error } = await getSupabaseClient().rpc("revoke_lokli_organization_invitation", { p_invitation_id: invitationId });
      if (error) throw error;
      await refreshTeamManagement(existingRetailer.organization_id);
      setTeamMessage("Pending invitation revoked.");
    } catch (error) {
      setTeamMessage(error instanceof Error ? error.message : "Invitation could not be revoked.");
    } finally {
      setTeamBusy(false);
    }
  }

  async function refreshStoreTeam(storeId: string) {
    const requestId = ++storeTeamRequestRef.current;
    setStoreTeamLoading(true);
    try {
      const [membersResult, invitationsResult] = await Promise.all([
        getSupabaseClient().rpc("list_lokli_store_team_members", { p_store_id: storeId }),
        getSupabaseClient().rpc("list_lokli_store_invitations", { p_store_id: storeId }),
      ]);
      if (membersResult.error) throw membersResult.error;
      if (invitationsResult.error) throw invitationsResult.error;
      if (requestId !== storeTeamRequestRef.current) return;
      const members = (membersResult.data ?? []) as typeof storeTeamMembers;
      setStoreTeamMembers(members);
      setStoreTeamRoleDrafts(Object.fromEntries(members.map(member => [member.membership_id, member.role])));
      setStoreTeamInvitations((invitationsResult.data ?? []) as typeof storeTeamInvitations);
      setStoreTeamMessage("");
    } catch (error) {
      if (requestId === storeTeamRequestRef.current) {
        setStoreTeamMessage(error instanceof Error ? error.message : "Store team could not be loaded.");
      }
    } finally {
      if (requestId === storeTeamRequestRef.current) setStoreTeamLoading(false);
    }
  }

  useEffect(() => {
    if (!manageableStores.length) {
      setManageableStoreId("");
      setStoreTeamMembers([]);
      setStoreTeamInvitations([]);
      return;
    }
    if (!manageableStores.some(membership => membership.store_id === manageableStoreId)) {
      setManageableStoreId(manageableStores[0].store_id);
    }
  }, [manageableStores, manageableStoreId]);

  useEffect(() => {
    if (!selectedStoreMembership) {
      storeTeamRequestRef.current += 1;
      setStoreTeamMembers([]);
      setStoreTeamInvitations([]);
      setStoreTeamRoleDrafts({});
      setStoreTeamLoading(false);
      setStoreTeamMessage("");
      return;
    }
    void refreshStoreTeam(selectedStoreMembership.store_id);
  }, [selectedStoreMembership?.store_id]);

  useEffect(() => {
    let current = true;
    async function loadStoreProfile() {
      if (!selectedStoreMembership) {
        setStoreProfileLoading(false);
        return;
      }
      setStoreProfileLoading(true);
      setStoreProfileMessage("");
      try {
        const { data, error } = await getSupabaseClient()
          .from("stores")
          .select("name,address_line1,address_line2,locality,city,state,postal_code,delivery_radius_km,latitude,longitude")
          .eq("id", selectedStoreMembership.store_id)
          .maybeSingle();
        if (!current) return;
        if (error) throw error;
        if (!data) throw new Error("This mart profile could not be found or you do not have access.");
        setStoreProfileDraft({
          name: data.name ?? "",
          address_line1: data.address_line1 ?? "",
          address_line2: data.address_line2 ?? "",
          locality: data.locality ?? "",
          city: data.city ?? "",
          state: data.state ?? "",
          postal_code: String(data.postal_code ?? "").replace(/\D/g, "").slice(0, 6),
          delivery_radius_km: data.delivery_radius_km == null ? "5" : String(data.delivery_radius_km),
          latitude: data.latitude == null ? "" : String(data.latitude),
          longitude: data.longitude == null ? "" : String(data.longitude),
        });
      } catch (error) {
        if (current) setStoreProfileMessage(error instanceof Error ? error.message : "Mart profile could not be loaded.");
      } finally {
        if (current) setStoreProfileLoading(false);
      }
    }
    void loadStoreProfile();
    return () => { current = false; };
  }, [selectedStoreMembership?.store_id]);

  function captureStoreLocation() {
    if (!navigator.geolocation) {
      setStoreProfileMessage("This browser does not support current location.");
      return;
    }
    setStoreLocationBusy(true);
    setStoreProfileMessage("");
    navigator.geolocation.getCurrentPosition(
      position => {
        setStoreProfileDraft(value => ({
          ...value,
          latitude: String(position.coords.latitude),
          longitude: String(position.coords.longitude),
        }));
        setStoreLocationBusy(false);
        setStoreProfileMessage("Mart location captured. Save mart settings to publish the location to customer discovery.");
      },
      error => {
        setStoreLocationBusy(false);
        setStoreProfileMessage(error.code === error.PERMISSION_DENIED
          ? "Location permission was not allowed. Enable it in your browser to set the mart location."
          : "Mart location could not be detected. Please try again.");
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  }

  async function handleStoreProfileSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedStoreMembership) return;
    if (storeProfileDraft.name.trim().length < 2) {
      setStoreProfileMessage("Mart name must contain at least 2 characters.");
      return;
    }
    if (!/^\d{6}$/.test(storeProfileDraft.postal_code.trim())) {
      setStoreProfileMessage("Enter a valid 6-digit Indian PIN code.");
      return;
    }
    if (!storeProfileDraft.locality.trim() || !storeProfileDraft.city.trim() || !storeProfileDraft.state.trim()) {
      setStoreProfileMessage("Enter locality, city and state so customers can find your mart in the correct area.");
      return;
    }
    if (Boolean(storeProfileDraft.latitude) !== Boolean(storeProfileDraft.longitude)) {
      setStoreProfileMessage("Mart map location is incomplete. Capture the location again or clear both coordinates.");
      return;
    }
    const radius = storeProfileDraft.delivery_radius_km.trim() === "" ? null : Number(storeProfileDraft.delivery_radius_km);
    if (radius !== null && (!Number.isFinite(radius) || radius < 0 || radius > 100)) {
      setStoreProfileMessage("Delivery radius must be between 0 and 100 km.");
      return;
    }
    setStoreProfileBusy(true);
    setStoreProfileSavedToast(false);
    setStoreProfileMessage("");
    try {
      const { data, error } = await getSupabaseClient().from("stores").update({
        name: storeProfileDraft.name.trim(),
        address_line1: storeProfileDraft.address_line1.trim() || null,
        address_line2: storeProfileDraft.address_line2.trim() || null,
        locality: storeProfileDraft.locality.trim() || null,
        city: storeProfileDraft.city.trim() || null,
        state: storeProfileDraft.state.trim() || null,
        postal_code: storeProfileDraft.postal_code.trim(),
        delivery_radius_km: radius,
        latitude: storeProfileDraft.latitude ? Number(storeProfileDraft.latitude) : null,
        longitude: storeProfileDraft.longitude ? Number(storeProfileDraft.longitude) : null,
        updated_at: new Date().toISOString(),
      }).eq("id", selectedStoreMembership.store_id).select("id").maybeSingle();
      if (error) throw error;
      if (!data?.id) throw new Error("This mart could not be updated. Check your store permissions and try again.");
      await refreshAuthorization();
      setStoreProfileMessage("Mart settings saved successfully.");
      setStoreProfileSavedToast(true);
      window.setTimeout(() => setStoreProfileSavedToast(false), 4500);
    } catch (error) {
      setStoreProfileMessage(error instanceof Error ? error.message : "Mart settings could not be saved.");
    } finally {
      setStoreProfileBusy(false);
    }
  }

  async function handleStoreInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedStoreMembership) return;
    setStoreTeamBusy(true);
    setStoreTeamMessage("");
    try {
      const email = storeInviteEmail.trim().toLowerCase();
      const { data: invitationId, error } = await getSupabaseClient().rpc("create_lokli_store_email_invitation", {
        p_store_id: selectedStoreMembership.store_id,
        p_email: email,
        p_role: storeInviteRole,
      });
      if (error) throw error;
      const { error: emailError } = await getSupabaseClient().auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/auth?next=/retailer/onboarding`,
        },
      });
      setStoreInviteEmail("");
      await refreshStoreTeam(selectedStoreMembership.store_id);
      setStoreTeamMessage(emailError
        ? `Store invitation saved (${String(invitationId).slice(0, 8)}…). Sign-in email could not be sent: ${emailError.message}. Ask the teammate to sign up using this email address.`
        : "Store invitation saved and a secure sign-in link has been sent. The teammate must verify the same email address.");
    } catch (error) {
      setStoreTeamMessage(error instanceof Error ? error.message : "Store invitation could not be created.");
    } finally {
      setStoreTeamBusy(false);
    }
  }

  async function handleStoreMemberUpdate(membershipId: string, newRole: string) {
    if (!selectedStoreMembership) return;
    setStoreTeamBusy(true);
    setStoreTeamMessage("");
    try {
      const { error } = await getSupabaseClient().rpc("manage_lokli_store_member", {
        p_store_id: selectedStoreMembership.store_id,
        p_membership_id: membershipId,
        p_new_role: newRole,
        p_new_status: null,
      });
      if (error) throw error;
      await refreshStoreTeam(selectedStoreMembership.store_id);
      await refreshAuthorization();
      setStoreTeamMessage("Store role updated. This change applies only to the selected store.");
    } catch (error) {
      setStoreTeamMessage(error instanceof Error ? error.message : "Store role could not be updated.");
    } finally {
      setStoreTeamBusy(false);
    }
  }

  async function handleStoreMemberStatus(membershipId: string, status: "active" | "suspended") {
    if (!selectedStoreMembership) return;
    setStoreTeamBusy(true);
    setStoreTeamMessage("");
    try {
      const { error } = await getSupabaseClient().rpc("manage_lokli_store_member", {
        p_store_id: selectedStoreMembership.store_id,
        p_membership_id: membershipId,
        p_new_role: null,
        p_new_status: status,
      });
      if (error) throw error;
      await refreshStoreTeam(selectedStoreMembership.store_id);
      await refreshAuthorization();
      setStoreTeamMessage(status === "suspended"
        ? "Access suspended for this store only. Other store memberships are unchanged."
        : "Access reactivated for this store only.");
    } catch (error) {
      setStoreTeamMessage(error instanceof Error ? error.message : "Store access could not be changed.");
    } finally {
      setStoreTeamBusy(false);
    }
  }

  async function handleRevokeStoreInvitation(invitationId: string) {
    if (!selectedStoreMembership) return;
    setStoreTeamBusy(true);
    setStoreTeamMessage("");
    try {
      const { error } = await getSupabaseClient().rpc("revoke_lokli_store_invitation", { p_invitation_id: invitationId });
      if (error) throw error;
      await refreshStoreTeam(selectedStoreMembership.store_id);
      setStoreTeamMessage("Invitation revoked for this store.");
    } catch (error) {
      setStoreTeamMessage(error instanceof Error ? error.message : "Store invitation could not be revoked.");
    } finally {
      setStoreTeamBusy(false);
    }
  }

  async function handleCreateBranch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!existingRetailer || !["owner","admin"].includes(existingRetailer.role)) return;
    setBranchBusy(true);
    setBranchMessage("");
    try {
      const { data, error } = await getSupabaseClient().rpc("create_lokli_store_for_organization", {
        p_organization_id: existingRetailer.organization_id,
        p_store_name: branchName.trim(),
        p_address_line1: branchAddress.trim() || null,
        p_locality: branchLocality.trim() || null,
        p_city: branchCity.trim() || null,
        p_state: branchState.trim() || null,
        p_postal_code: branchPostalCode.trim() || null,
        p_delivery_radius_km: Number(branchRadius || 5),
      });
      if (error) throw error;
      const createdStore = Array.isArray(data) ? data[0] : null;
      if (!createdStore?.store_id) throw new Error("Lokli could not confirm the new branch. Refresh before trying again.");
      setBranchName(""); setBranchAddress(""); setBranchLocality(""); setBranchCity(""); setBranchState(""); setBranchPostalCode(""); setBranchRadius("5");
      await refreshAuthorization();
      setManageableStoreId(createdStore.store_id);
      setBranchMessage("New branch created in draft status. You can now configure its profile, team, hours and delivery settings.");
    } catch (error) {
      setBranchMessage(error instanceof Error ? error.message : "The new branch could not be created.");
    } finally { setBranchBusy(false); }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) { setLocation("/auth?next=/retailer/onboarding"); return; }
    setBusy(true);
    setErrorMessage("");
    try {
      const { data, error } = await getSupabaseClient().rpc("create_lokli_retailer_store", {
        p_organization_name: organizationName.trim(),
        p_store_name: storeName.trim(),
        p_legal_name: legalName.trim() || null,
        p_gstin: gstin.trim().toUpperCase() || null,
        p_address_line1: addressLine1.trim() || null,
        p_address_line2: null,
        p_locality: locality.trim() || null,
        p_city: city.trim() || null,
        p_state: state.trim() || null,
        p_postal_code: postalCode.trim() || null,
        p_delivery_radius_km: Number(deliveryRadius),
      });
      if (error) throw error;
      if (!Array.isArray(data) || data.length !== 1 || !data[0]?.organization_id || !data[0]?.store_id) {
        throw new Error("Lokli could not confirm the new store. Refresh your account before trying again.");
      }
      // The database transaction is confirmed at this point. Do not report creation
      // as failed if the subsequent client-side permission refresh is unavailable.
      setCreated(true);
      try {
        await refreshAuthorization();
      } catch {
        setErrorMessage("Your organisation and first store were created successfully, but account permissions could not refresh. Reload this page before making further changes; do not submit the setup form again.");
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Store setup could not be completed. Please try again.");
    } finally { setBusy(false); }
  }

  const checking = loading || (Boolean(user) && authorizationLoading);
  if (!loading && !user) {
    return <main className="grid min-h-screen place-items-center bg-[#f8f7ef] px-5 text-[#223c2f]"><div className="rounded-2xl bg-white p-6 text-center shadow-sm"><Loader2 className="mx-auto h-6 w-6 animate-spin" /><p className="mt-3 text-sm">Redirecting to secure sign-in...</p></div></main>;
  }
  if (user && (loading || authorizationLoading || onboardingScopesLoading)) {
    return <main className="grid min-h-screen place-items-center bg-[#f8f7ef] px-5 text-[#223c2f]"><div className="rounded-2xl bg-white p-6 text-center shadow-sm"><Loader2 className="mx-auto h-6 w-6 animate-spin" /><p className="mt-3 text-sm">Verifying your retailer setup...</p></div></main>;
  }
  if (onboardingScopesError) {
    return <main className="grid min-h-screen place-items-center bg-[#f8f7ef] px-5 text-[#223c2f]"><section className="w-full max-w-lg rounded-2xl bg-white p-7 shadow-sm"><h1 className="text-xl font-semibold">We could not verify your retailer setup</h1><p role="alert" className="mt-3 text-sm text-red-700">{onboardingScopesError}</p><button type="button" onClick={() => window.location.reload()} className="mt-5 rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white">Retry verification</button></section></main>;
  }

  return (
    <div className="min-h-screen bg-[#f8f7ef] text-[#223c2f]">
      {storeProfileSavedToast ? <div role="status" aria-live="polite" className="fixed left-1/2 top-4 z-[120] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-3 rounded-2xl border border-[#c9dfc9] bg-white px-4 py-3 shadow-[0_16px_50px_rgba(25,55,35,0.18)]">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#e9f6e9] text-[#27834b]"><CheckCircle2 className="h-5 w-5" /></span>
        <span className="min-w-0"><strong className="block text-sm font-extrabold text-[#234331]">Your store settings are saved!</strong><span className="mt-0.5 block text-xs text-[#6b7d70]">Your mart details have been updated successfully.</span></span>
      </div> : null}
      <div className="container py-6 sm:py-9">
        <header className="flex items-center justify-between gap-3">
          <LokliMark />
          <div className="flex items-center gap-4"><Link href="/retailer" className="rounded-full border border-[#cfd8cc] bg-white px-4 py-2 text-sm font-semibold text-[#315e45]">{existingRetailer ? "Back to workspace" : "Skip for now"}</Link><Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-[#627267]"><ArrowLeft className="h-4 w-4" /> Home</Link></div>
        </header>
        <main className="mx-auto max-w-3xl py-10">
          <p className="mono-face text-[10px] uppercase tracking-[.2em] text-[#66806a]">{existingRetailer ? "Retailer settings · account & locations" : "Retailer onboarding / step 1"}</p>
          <h1 className="display-face mt-4 text-4xl leading-tight tracking-[-.05em] sm:text-5xl">{existingRetailer ? "Manage your mart and team." : "Set up your local mart."}</h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-[#657067]">{existingRetailer ? "Update mart details, manage locations, and control organisation and store-level team access from one place." : "Create your retailer organisation and its first store. You will become the owner of both. Retailer organisations and first stores are created active in the current test workflow."}</p>
          <section className="mt-8 rounded-[28px] border border-[#ded8c8] bg-white/90 p-6 shadow-[0_24px_70px_rgba(32,62,49,.07)] sm:p-8">
            {checking ? (
              <div className="flex min-h-48 items-center justify-center gap-3 text-sm text-[#68756b]"><Loader2 className="h-4 w-4 animate-spin" /> Checking your secure account…</div>
            ) : !configured ? (
              <p className="text-sm text-red-700">Supabase sign-in is not configured in this preview.</p>
            ) : authorizationError ? (
              <div><h2 className="text-xl font-semibold">We could not verify your permissions</h2><p role="alert" className="mt-3 text-sm leading-6 text-red-700">{authorizationError}</p><button onClick={() => void refreshAuthorization().catch(() => undefined)} className="mt-5 rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white">Try again</button></div>
            ) : created ? (
              <div className="py-5">
                <CheckCircle2 className="h-10 w-10 text-[#3e7951]" />
                <h2 className="mt-4 text-2xl font-semibold">Retailer setup submitted</h2>
                <p className="mt-3 text-sm leading-6 text-[#66736a]">Your organisation and first store have been saved in Supabase. You are recorded as the owner, and both records are created with active status in the current test workflow.</p>
                <p className="mt-5 rounded-2xl bg-[#f4f5ed] p-4 text-sm text-[#66736a]">Your retailer workspace is ready. You can configure products, inventory, team access and store operations. Customer discovery follows the store's active status and marketplace eligibility.</p>
                {errorMessage ? <p role="status" className="mt-4 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-800">{errorMessage}</p> : null}
                <Link href="/retailer" className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white">Open retailer workspace <ArrowRight className="h-4 w-4" /></Link>
              </div>
            ) : existingRetailer ? (
              <div className="py-4">
                <Store className="h-9 w-9 text-[#3e7951]" />
                <h2 className="mt-4 text-2xl font-semibold">A retailer organisation already exists</h2>
                <p className="mt-3 text-sm leading-6 text-[#66736a]">Manage your retailer organisation and team access from this workspace. Your mart profile, address and delivery coverage are maintained in Mart profile & delivery settings.</p>
                <p className="mt-4 text-sm font-semibold">{existingRetailer.organization?.[0]?.name ?? "Your retailer organisation"}</p>
                <p className="mt-1 text-xs text-[#7a857b]">Organisation status: {existingRetailer.organization?.[0]?.status ?? "unknown"} · Your role: {existingRetailer.role}</p>
                {["owner", "admin"].includes(existingRetailer.role) ? (
                  <section className="mt-8 rounded-2xl border border-[#e2e5dc] bg-[#fbfcf8] p-4 sm:p-5">
                    <h3 className="text-base font-semibold">Add another mart / branch</h3>
                    <p className="mt-1 text-xs leading-5 text-[#788378]">Create another store under this retailer organisation. Each branch keeps its own team, inventory, operating hours and delivery configuration.</p>
                    <form onSubmit={handleCreateBranch} className="mt-4 grid gap-3 sm:grid-cols-2">
                      <label className="text-xs font-semibold text-[#526258] sm:col-span-2">Branch name *<input required minLength={2} maxLength={160} value={branchName} onChange={e=>setBranchName(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9dfd3] bg-white px-3 py-2.5 text-sm" placeholder="e.g. Hazratganj Mart"/></label>
                      <label className="text-xs font-semibold text-[#526258] sm:col-span-2">Address<input maxLength={240} value={branchAddress} onChange={e=>setBranchAddress(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9dfd3] bg-white px-3 py-2.5 text-sm"/></label>
                      <label className="text-xs font-semibold text-[#526258]">Locality<input maxLength={120} value={branchLocality} onChange={e=>setBranchLocality(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9dfd3] bg-white px-3 py-2.5 text-sm"/></label>
                      <label className="text-xs font-semibold text-[#526258]">City<input maxLength={120} value={branchCity} onChange={e=>setBranchCity(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9dfd3] bg-white px-3 py-2.5 text-sm"/></label>
                      <label className="text-xs font-semibold text-[#526258]">State<input maxLength={120} value={branchState} onChange={e=>setBranchState(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9dfd3] bg-white px-3 py-2.5 text-sm"/></label>
                      <label className="text-xs font-semibold text-[#526258]">PIN code<input inputMode="numeric" maxLength={6} value={branchPostalCode} onChange={e=>setBranchPostalCode(e.target.value.replace(/\D/g,"").slice(0,6))} className="mt-1 w-full rounded-xl border border-[#d9dfd3] bg-white px-3 py-2.5 text-sm"/></label>
                      <label className="text-xs font-semibold text-[#526258]">Delivery radius (km)<input type="number" min="0" max="100" step="0.5" value={branchRadius} onChange={e=>setBranchRadius(e.target.value)} className="mt-1 w-full rounded-xl border border-[#d9dfd3] bg-white px-3 py-2.5 text-sm"/></label>
                      <div className="flex items-end"><button type="submit" disabled={branchBusy || branchName.trim().length<2} className="rounded-full bg-[#203e31] px-5 py-3 text-xs font-semibold text-white disabled:opacity-50">{branchBusy?"Creating branch…":"Create branch"}</button></div>
                    </form>
                    {branchMessage?<p role="status" className="mt-3 rounded-xl bg-[#f0f4eb] p-3 text-xs text-[#526258]">{branchMessage}</p>:null}
                  </section>
                ) : null}
                {["owner", "admin"].includes(existingRetailer.role) ? (
                  <div className="mt-10 border-t border-[#e4e7dc] pt-7">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div><h3 className="text-xl font-semibold">Organisation team</h3><p className="mt-1 text-xs text-[#788378]">Invite co-owners and staff, manage access, or transfer ownership.</p></div>
                      {teamLoading ? <span className="text-xs text-[#788378]">Refreshing team…</span> : null}
                    </div>
                    <form onSubmit={handleInviteMember} className="mt-5 grid gap-3 sm:grid-cols-[1fr_150px_auto]">
                      <input type="email" required maxLength={254} value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} className="w-full rounded-xl border border-[#d9dfd3] px-4 py-3 text-sm outline-none focus:border-[#67866e]" placeholder="Teammate email address" />
                      <select value={inviteRole} onChange={e => setInviteRole(e.target.value)} className="rounded-xl border border-[#d9dfd3] px-3 py-3 text-sm">
                        {existingRetailer.role === "owner" ? <><option value="owner">Co-owner</option><option value="admin">Admin</option></> : null}
                        <option value="manager">Manager</option><option value="staff">Staff</option><option value="viewer">Viewer</option>
                      </select>
                      <button type="submit" disabled={teamBusy || !inviteEmail.trim()} className="rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">{teamBusy ? "Please wait…" : "Invite teammate"}</button>
                    </form>
                    <p className="mt-2 text-xs leading-5 text-[#7a857b]">An email sign-in link is sent through Supabase Auth. The invitation is accepted only after the recipient verifies and opens the link using the same email address.</p>
                    {teamMessage ? <p role="status" className="mt-4 rounded-xl bg-[#f4f5ed] p-3 text-sm leading-5 text-[#526258]">{teamMessage}</p> : null}
                    <div className="mt-6 space-y-3">
                      <h4 className="text-sm font-semibold">Members</h4>
                      {teamMembers.map(member => (
                        <div key={member.membership_id} className="rounded-2xl border border-[#e2e5dc] p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0"><p className="break-all text-sm font-semibold">{member.full_name || member.email || member.user_id}</p><p className="mt-1 break-all text-xs text-[#788378]">{member.email} · {member.status}</p></div>
                            <span className="rounded-full bg-[#edf1e9] px-3 py-1 text-xs font-semibold capitalize">{member.role}</span>
                          </div>
                          {member.status === "active" && member.user_id !== user?.id ? (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <select aria-label={`Role for ${member.email || member.user_id}`} value={teamRoleDrafts[member.membership_id] || member.role} onChange={e => setTeamRoleDrafts(current => ({ ...current, [member.membership_id]: e.target.value }))} className="rounded-lg border border-[#d9dfd3] px-3 py-2 text-xs">
                                {existingRetailer.role === "owner" ? <><option value="owner">Owner</option><option value="admin">Admin</option></> : null}
                                <option value="manager">Manager</option><option value="staff">Staff</option><option value="viewer">Viewer</option>
                              </select>
                              <button type="button" disabled={teamBusy || teamRoleDrafts[member.membership_id] === member.role} onClick={() => void handleMemberUpdate(member.membership_id, teamRoleDrafts[member.membership_id] || member.role)} className="rounded-lg border border-[#d9dfd3] px-3 py-2 text-xs font-semibold disabled:opacity-40">Save role</button>
                              {existingRetailer.role === "owner" && member.role !== "owner" ? <button type="button" disabled={teamBusy} onClick={() => void handleOwnershipTransfer(member.membership_id)} className="rounded-lg border border-[#d9dfd3] px-3 py-2 text-xs font-semibold">Transfer ownership</button> : null}
                              <button type="button" disabled={teamBusy} onClick={() => void handleMemberStatus(member.membership_id, "suspended")} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">Suspend</button>
                            </div>
                          ) : null}
                          {member.status === "suspended" ? <button type="button" disabled={teamBusy} onClick={() => void handleMemberStatus(member.membership_id, "active")} className="mt-3 rounded-lg border border-[#d9dfd3] px-3 py-2 text-xs font-semibold">Reactivate organisation access</button> : null}
                        </div>
                      ))}
                      {teamMembers.length === 0 && !teamLoading ? <p className="text-sm text-[#788378]">No team members found.</p> : null}
                    </div>
                    <div className="mt-7 space-y-3">
                      <h4 className="text-sm font-semibold">Invitations</h4>
                      {teamInvitations.filter(invite => invite.status === "pending").map(invite => (
                        <div key={invite.invitation_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f7f7f1] px-4 py-3">
                          <div className="min-w-0"><p className="break-all text-sm font-medium">{invite.email}</p><p className="text-xs text-[#788378] capitalize">{invite.role} · expires {new Date(invite.expires_at).toLocaleDateString()}</p></div>
                          <button type="button" disabled={teamBusy} onClick={() => void handleRevokeInvitation(invite.invitation_id)} className="text-xs font-semibold text-red-700">Revoke</button>
                        </div>
                      ))}
                      {teamInvitations.filter(invite => invite.status === "pending").length === 0 ? <p className="text-sm text-[#788378]">No pending invitations.</p> : null}
                    </div>
                  </div>
                ) : null}
                {manageableStores.length > 0 ? (
                  <div className="mt-10 border-t border-[#e4e7dc] pt-7">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <h3 className="text-xl font-semibold">Store team access</h3>
                        <p className="mt-1 text-xs leading-5 text-[#788378]">Manage staff separately for each location. Access to one store does not grant access to another.</p>
                      </div>
                      {storeTeamLoading ? <span className="text-xs text-[#788378]">Refreshing store team…</span> : null}
                    </div>
                    <label className="mt-5 block text-sm font-medium text-[#526258]">Select store
                      <select value={selectedStoreMembership?.store_id ?? ""} onChange={e => setManageableStoreId(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 text-sm">
                        {manageableStores.map(membership => (
                          <option key={membership.store_id} value={membership.store_id}>
                            {membership.store?.[0]?.name ?? "Store"}{membership.store?.[0]?.locality ? ` · ${membership.store[0].locality}` : ""}{membership.store?.[0]?.city ? `, ${membership.store[0].city}` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    {selectedStoreMembership ? (
                      <>
                        <p className="mt-3 text-xs text-[#788378]">Your access: <span className="font-semibold capitalize">{selectedStoreMembership.role.replace("_", " ")}</span> · Store status: {selectedStoreMembership.store?.[0]?.status ?? "unknown"}</p>
                        <form onSubmit={handleStoreProfileSave} className="mt-5 rounded-2xl border border-[#e2e5dc] bg-[#fbfcf8] p-4 sm:p-5">
                          <div className="mb-4"><h4 className="text-base font-semibold">Mart profile & delivery settings</h4><p className="mt-1 text-xs leading-5 text-[#788378]">Update this location's public name, address and service radius. Store status and activation are controlled separately by Lokli.</p></div>
                          {storeProfileLoading ? <p className="py-4 text-sm text-[#788378]">Loading mart details…</p> : (
                            <div className="grid gap-3 sm:grid-cols-2">
                              <label className="block text-sm font-medium text-[#526258] sm:col-span-2">Mart / store name *<input required minLength={2} maxLength={160} value={storeProfileDraft.name} onChange={e => setStoreProfileDraft(v => ({ ...v, name: e.target.value }))} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-4 py-3 text-sm" /></label>
                              <label className="block text-sm font-medium text-[#526258] sm:col-span-2">Address line 1<input maxLength={240} value={storeProfileDraft.address_line1} onChange={e => setStoreProfileDraft(v => ({ ...v, address_line1: e.target.value }))} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-4 py-3 text-sm" /></label>
                              <label className="block text-sm font-medium text-[#526258] sm:col-span-2">Address line 2<input maxLength={240} value={storeProfileDraft.address_line2} onChange={e => setStoreProfileDraft(v => ({ ...v, address_line2: e.target.value }))} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-4 py-3 text-sm" /></label>
                              <label className="block text-sm font-medium text-[#526258]">Locality *<input required maxLength={120} value={storeProfileDraft.locality} onChange={e => setStoreProfileDraft(v => ({ ...v, locality: e.target.value }))} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-4 py-3 text-sm" /></label>
                              <label className="block text-sm font-medium text-[#526258]">City *<input required maxLength={120} value={storeProfileDraft.city} onChange={e => setStoreProfileDraft(v => ({ ...v, city: e.target.value }))} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-4 py-3 text-sm" /></label>
                              <label className="block text-sm font-medium text-[#526258]">State *<input required maxLength={120} value={storeProfileDraft.state} onChange={e => setStoreProfileDraft(v => ({ ...v, state: e.target.value }))} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-4 py-3 text-sm" /></label>
                              <label className="block text-sm font-medium text-[#526258]">PIN code *<input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={storeProfileDraft.postal_code} onChange={e => setStoreProfileDraft(v => ({ ...v, postal_code: e.target.value.replace(/\D/g, "").slice(0, 6) }))} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-4 py-3 text-sm" /></label>
                              <label className="block text-sm font-medium text-[#526258] sm:col-span-2">Delivery radius (km)<input type="number" min="0" max="100" step="0.5" value={storeProfileDraft.delivery_radius_km} onChange={e => setStoreProfileDraft(v => ({ ...v, delivery_radius_km: e.target.value }))} className="mt-2 w-full rounded-xl border border-[#d9dfd3] bg-white px-4 py-3 text-sm sm:max-w-xs" /></label>
                              <div className="sm:col-span-2 rounded-xl border border-dashed border-[#cbd8c7] bg-white p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div><p className="text-sm font-semibold text-[#405647]">Mart map location</p><p className="mt-1 text-xs text-[#788378]">{storeProfileDraft.latitude && storeProfileDraft.longitude ? "Location captured and ready to save." : "Add your mart's exact location so customers can see distance."}</p></div>
                                  <button type="button" onClick={captureStoreLocation} disabled={storeLocationBusy || storeProfileBusy} className="rounded-full border border-[#d9dfd3] bg-[#f4f7f1] px-4 py-2 text-xs font-semibold text-[#315e45] disabled:opacity-50">{storeLocationBusy ? "Locating…" : "Use current mart location"}</button>
                                </div>
                                {storeProfileDraft.latitude && storeProfileDraft.longitude ? <p className="mt-2 text-[10px] text-[#7a857b]">Coordinates: {Number(storeProfileDraft.latitude).toFixed(5)}, {Number(storeProfileDraft.longitude).toFixed(5)}</p> : null}
                              </div>
                            </div>
                          )}
                          {storeProfileMessage ? <p role="status" className="mt-3 rounded-xl bg-[#f0f4eb] p-3 text-sm text-[#526258]">{storeProfileMessage}</p> : null}
                          <button type="submit" disabled={storeProfileBusy || storeProfileLoading} className="mt-4 rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{storeProfileBusy ? "Saving…" : "Save mart settings"}</button>
                        </form>
                        <RetailerStoreConfiguration storeId={selectedStoreMembership.store_id} />
                        <RetailerOnboardingDocuments storeId={selectedStoreMembership.store_id} organizationId={selectedStoreMembership.organization_id} role={selectedStoreMembership.role} />
                        <form onSubmit={handleStoreInvite} className="mt-5 grid gap-3 sm:grid-cols-[1fr_170px_auto]">
                          <input type="email" required maxLength={254} value={storeInviteEmail} onChange={e => setStoreInviteEmail(e.target.value)} className="w-full rounded-xl border border-[#d9dfd3] px-4 py-3 text-sm outline-none focus:border-[#67866e]" placeholder="Staff email address" />
                          <select value={storeInviteRole} onChange={e => setStoreInviteRole(e.target.value)} className="rounded-xl border border-[#d9dfd3] px-3 py-3 text-sm">
                            {selectedStoreMembership.role === "owner" ? <><option value="owner">Store owner</option><option value="admin">Store admin</option></> : null}
                            {selectedStoreMembership.role !== "manager" ? <option value="manager">Manager</option> : null}
                            <option value="cashier">Cashier</option><option value="stock_manager">Stock manager</option><option value="viewer">Viewer</option>
                          </select>
                          <button type="submit" disabled={storeTeamBusy || !storeInviteEmail.trim()} className="rounded-full bg-[#203e31] px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">{storeTeamBusy ? "Please wait…" : "Invite to this store"}</button>
                        </form>
                        <p className="mt-2 text-xs leading-5 text-[#7a857b]">The invitation grants access only to this selected store. It expires after 7 days and is accepted after the invited email is verified.</p>
                        {storeTeamMessage ? <p role="status" className="mt-4 rounded-xl bg-[#f4f5ed] p-3 text-sm leading-5 text-[#526258]">{storeTeamMessage}</p> : null}
                        <div className="mt-6 space-y-3">
                          <h4 className="text-sm font-semibold">Store members</h4>
                          {storeTeamMembers.map(member => (
                            <div key={member.membership_id} className="rounded-2xl border border-[#e2e5dc] p-4">
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0"><p className="break-all text-sm font-semibold">{member.full_name || member.email || member.user_id}</p><p className="mt-1 break-all text-xs text-[#788378]">{member.email} · {member.status}</p></div>
                                <span className="rounded-full bg-[#edf1e9] px-3 py-1 text-xs font-semibold capitalize">{member.role.replace("_", " ")}</span>
                              </div>
                              {member.status === "active" && member.user_id !== user?.id ? (
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                  <select aria-label={`Store role for ${member.email || member.user_id}`} value={storeTeamRoleDrafts[member.membership_id] || member.role} onChange={e => setStoreTeamRoleDrafts(current => ({ ...current, [member.membership_id]: e.target.value }))} disabled={selectedStoreMembership.role === "manager" || (selectedStoreMembership.role === "admin" && ["owner", "admin"].includes(member.role))} className="rounded-lg border border-[#d9dfd3] px-3 py-2 text-xs">
                                    {selectedStoreMembership.role === "owner" ? <><option value="owner">Owner</option><option value="admin">Admin</option></> : null}
                                    {selectedStoreMembership.role !== "manager" ? <option value="manager">Manager</option> : null}
                                    <option value="cashier">Cashier</option><option value="stock_manager">Stock manager</option><option value="viewer">Viewer</option>
                                  </select>
                                  {selectedStoreMembership.role !== "manager" && !(selectedStoreMembership.role === "admin" && ["owner", "admin"].includes(member.role)) ? (
                                    <button type="button" disabled={storeTeamBusy || (storeTeamRoleDrafts[member.membership_id] || member.role) === member.role} onClick={() => void handleStoreMemberUpdate(member.membership_id, storeTeamRoleDrafts[member.membership_id] || member.role)} className="rounded-lg border border-[#d9dfd3] px-3 py-2 text-xs font-semibold disabled:opacity-40">Save role</button>
                                  ) : null}
                                  {!(selectedStoreMembership.role === "manager" && ["owner", "admin", "manager"].includes(member.role)) && !(selectedStoreMembership.role === "admin" && ["owner", "admin"].includes(member.role)) ? (
                                    <button type="button" disabled={storeTeamBusy} onClick={() => void handleStoreMemberStatus(member.membership_id, "suspended")} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">Suspend in this store</button>
                                  ) : null}
                                </div>
                              ) : null}
                              {member.status === "suspended" && selectedStoreMembership.role !== "manager" ? (
                                <button type="button" disabled={storeTeamBusy} onClick={() => void handleStoreMemberStatus(member.membership_id, "active")} className="mt-3 rounded-lg border border-[#d9dfd3] px-3 py-2 text-xs font-semibold">Reactivate in this store</button>
                              ) : null}
                            </div>
                          ))}
                          {storeTeamMembers.length === 0 && !storeTeamLoading ? <p className="text-sm text-[#788378]">No members found for this store.</p> : null}
                        </div>
                        <div className="mt-7 space-y-3">
                          <h4 className="text-sm font-semibold">Pending store invitations</h4>
                          {storeTeamInvitations.filter(invite => invite.status === "pending").map(invite => (
                            <div key={invite.invitation_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f7f7f1] px-4 py-3">
                              <div className="min-w-0"><p className="break-all text-sm font-medium">{invite.email}</p><p className="text-xs text-[#788378] capitalize">{invite.role.replace("_", " ")} · expires {new Date(invite.expires_at).toLocaleDateString()}</p></div>
                              <button type="button" disabled={storeTeamBusy} onClick={() => void handleRevokeStoreInvitation(invite.invitation_id)} className="text-xs font-semibold text-red-700">Revoke</button>
                            </div>
                          ))}
                          {storeTeamInvitations.filter(invite => invite.status === "pending").length === 0 ? <p className="text-sm text-[#788378]">No pending invitations for this store.</p> : null}
                        </div>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : (
              <>
                <div className="mb-6 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#e2ece0] text-[#315e45]"><Store className="h-5 w-5" /></span><div><h2 className="text-xl font-semibold">Business and first store</h2><p className="text-xs text-[#788378]">Fields marked * are required</p></div></div>
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-[#526258]">Business / organisation name *<input required minLength={2} maxLength={160} value={organizationName} onChange={e => setOrganizationName(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="e.g. Kumar Retail Group" /></label>
                    <label className="block text-sm font-medium text-[#526258]">First store / mart name *<input required minLength={2} maxLength={160} value={storeName} onChange={e => setStoreName(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="e.g. Kumar Daily Mart" /></label>
                    <label className="block text-sm font-medium text-[#526258]">Legal business name<input maxLength={160} value={legalName} onChange={e => setLegalName(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="Optional" /></label>
                    <label className="block text-sm font-medium text-[#526258]">GSTIN<input maxLength={15} value={gstin} onChange={e => setGstin(e.target.value.toUpperCase())} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 uppercase outline-none focus:border-[#67866e]" placeholder="15-character GSTIN (optional)" /></label>
                    <label className="block text-sm font-medium text-[#526258] sm:col-span-2">Store address<input value={addressLine1} onChange={e => setAddressLine1(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="Building, road, landmark" /></label>
                    <label className="block text-sm font-medium text-[#526258]">Locality<input value={locality} onChange={e => setLocality(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="e.g. Rustampur" /></label>
                    <label className="block text-sm font-medium text-[#526258]">City<input value={city} onChange={e => setCity(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="e.g. Gorakhpur" /></label>
                    <label className="block text-sm font-medium text-[#526258]">State<input value={state} onChange={e => setState(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="e.g. Uttar Pradesh" /></label>
                    <label className="block text-sm font-medium text-[#526258]">PIN code<input inputMode="numeric" maxLength={6} value={postalCode} onChange={e => setPostalCode(e.target.value.replace(/\\D/g, "").slice(0, 6))} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" placeholder="6-digit PIN" /></label>
                    <label className="block text-sm font-medium text-[#526258]">Delivery radius (km)<input type="number" min="0" max="100" step="0.5" value={deliveryRadius} onChange={e => setDeliveryRadius(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d9dfd3] px-4 py-3 outline-none focus:border-[#67866e]" /></label>
                  </div>
                  {errorMessage && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{errorMessage}</p>}
                  <button type="submit" disabled={busy || !deliveryRadius || Number(deliveryRadius) < 0} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#203e31] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#2c513f] disabled:cursor-not-allowed disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Create organisation and first store {!busy && <ArrowRight className="h-4 w-4" />}</button>
                </form>
              </>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
