import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

function createUsername() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "missing_bearer_token" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceRoleKey) return json({ error: "supplier_account_service_not_configured" }, 500);

  const caller = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: callerData, error: callerError } = await caller.auth.getUser();
  if (callerError || !callerData.user) return json({ error: "invalid_or_expired_session" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json_body" }, 400);
  }

  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  // Supplier self-service actions are bound to the authenticated supplier identity.
  if (body.action === "status" || body.action === "change_password") {
    const { data: account, error: accountError } = await admin
      .from("supplier_login_accounts")
      .select("username,status,must_change_password,organization_id")
      .eq("auth_user_id", callerData.user.id)
      .maybeSingle();
    if (accountError) return json({ error: "supplier_account_lookup_failed" }, 500);
    if (!account || account.status !== "active") return json({ error: "active_supplier_account_required" }, 403);

    if (body.action === "status") {
      return json({
        username: account.username,
        status: account.status,
        mustChangePassword: account.must_change_password === true,
        organizationId: account.organization_id,
      });
    }

    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (newPassword.length < 8 || newPassword.length > 72) {
      return json({ error: "password_must_be_8_to_72_characters" }, 400);
    }
    const { error: passwordError } = await admin.auth.admin.updateUserById(callerData.user.id, {
      password: newPassword,
    });
    if (passwordError) return json({ error: "supplier_password_update_failed", detail: passwordError.message }, 400);

    const { error: stateError } = await admin
      .from("supplier_login_accounts")
      .update({ must_change_password: false })
      .eq("auth_user_id", callerData.user.id)
      .eq("status", "active");
    if (stateError) return json({ error: "supplier_password_state_update_failed", detail: stateError.message }, 500);
    return json({ success: true, mustChangePassword: false });
  }

  const { data: grant, error: grantError } = await caller.rpc("get_lokli_company_admin_grant");
  if (grantError || !grant || grant.staff_role !== "super_admin") {
    return json({ error: "company_admin_permission_required" }, 403);
  }

  // Production-safe issuance: all create/list actions above this point require an authenticated active Super Admin.
  // Supplier self-service status/password changes remain bound to the caller's own active supplier identity.

  const organizationId = typeof body.organizationId === "string" ? body.organizationId.trim() : "";
  if (organizationId && !/^[0-9a-f-]{36}$/i.test(organizationId)) return json({ error: "invalid_manufacturer_organization_id" }, 400);

  if (body.action === "reset_password") {
    if (!organizationId) return json({ error: "supplier_organization_required" }, 400);
    const username = typeof body.username === "string" ? body.username.trim().toUpperCase() : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (!/^[A-Z0-9._-]{4,32}$/.test(username)) return json({ error: "invalid_supplier_login_id" }, 400);
    if (newPassword.length < 8 || newPassword.length > 72) return json({ error: "password_must_be_8_to_72_characters" }, 400);

    const { data: account, error: accountError } = await admin
      .from("supplier_login_accounts")
      .select("username,auth_user_id,organization_id,status,must_change_password")
      .eq("organization_id", organizationId)
      .eq("username", username)
      .maybeSingle();
    if (accountError) return json({ error: "supplier_login_lookup_failed" }, 500);
    if (!account || account.status !== "active") return json({ error: "active_supplier_login_not_found" }, 404);

    const newUsername = typeof body.newUsername === "string" ? body.newUsername.trim().toUpperCase() : "";
    if (!/^[A-Z0-9._-]{4,32}$/.test(newUsername)) return json({ error: "invalid_new_supplier_login_id" }, 400);
    if (newUsername !== account.username) {
      const { data: duplicate, error: duplicateError } = await admin.from("supplier_login_accounts")
        .select("id").eq("username", newUsername).maybeSingle();
      if (duplicateError) return json({ error: "supplier_login_id_check_failed" }, 500);
      if (duplicate) return json({ error: "supplier_login_id_already_in_use" }, 409);
    }

    // Read the target supplier's own Auth metadata before changing anything. Never copy
    // the acting Admin's app_metadata onto another user's Auth record.
    const { data: targetAuth, error: targetAuthError } = await admin.auth.admin.getUserById(account.auth_user_id);
    if (targetAuthError || !targetAuth.user) {
      return json({ error: "supplier_auth_user_lookup_failed", detail: targetAuthError?.message ?? "Supplier Auth user was not found." }, 500);
    }

    // Update the login directory first; roll it back if Supabase Auth rejects the credential update.
    const { error: usernameError } = await admin.from("supplier_login_accounts")
      .update({ username: newUsername, must_change_password: true })
      .eq("auth_user_id", account.auth_user_id)
      .eq("organization_id", organizationId);
    if (usernameError) return json({ error: "supplier_login_id_update_failed", detail: usernameError.message }, 400);

    const { data: auditRecord, error: auditError } = await admin.from("supplier_login_password_reset_audit").insert({
      organization_id: organizationId,
      auth_user_id: account.auth_user_id,
      old_username: account.username,
      username: newUsername,
      reset_by: callerData.user.id,
    }).select("id").single();
    if (auditError || !auditRecord) {
      await admin.from("supplier_login_accounts").update({ username: account.username, must_change_password: account.must_change_password })
        .eq("auth_user_id", account.auth_user_id).eq("organization_id", organizationId);
      return json({ error: "supplier_credential_reset_audit_failed", detail: "The audit record could not be saved, so the supplier login was not changed." }, 500);
    }

    const { error: credentialError } = await admin.auth.admin.updateUserById(account.auth_user_id, {
      email: newUsername.toLowerCase() + "@suppliers.lokli.test",
      email_confirm: true,
      password: newPassword,
      app_metadata: { ...targetAuth.user.app_metadata, lokli_identity_type: "supplier", supplier_username: newUsername },
    });
    if (credentialError) {
      await admin.from("supplier_login_accounts").update({ username: account.username, must_change_password: account.must_change_password })
        .eq("auth_user_id", account.auth_user_id).eq("organization_id", organizationId);
      await admin.from("supplier_login_password_reset_audit").delete().eq("id", auditRecord.id);
      return json({ error: "supplier_credential_reset_failed", detail: credentialError.message }, 400);
    }

    return json({
      success: true,
      username: newUsername,
      mustChangePassword: true,
      sessionsRevoked: false,
      warning: "Existing access tokens remain valid until expiry; the supplier must change the password when next prompted to sign in.",
    });
  }

  if (body.action === "list") {
    let accountsQuery = admin
      .from("supplier_login_accounts")
      .select("username,status,must_change_password,created_at,organization_id,organization:organizations(name)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (organizationId) accountsQuery = accountsQuery.eq("organization_id", organizationId);
    const { data, error } = await accountsQuery;
    if (error) return json({ error: "supplier_account_list_failed", detail: error.message }, 500);
    return json({ accounts: data ?? [] });
  }

  if (body.action !== "create") return json({ error: "unsupported_action" }, 400);
  const businessName = typeof body.businessName === "string" ? body.businessName.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (businessName.length < 2 || businessName.length > 160) return json({ error: "business_name_must_be_2_to_160_characters" }, 400);
  if (password.length < 8 || password.length > 72) return json({ error: "password_must_be_8_to_72_characters" }, 400);

  const legalName = typeof body.legalName === "string" ? body.legalName.trim().slice(0, 200) : "";
  const gstin = typeof body.gstin === "string" ? body.gstin.trim().toUpperCase() : "";
  if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
    return json({ error: "invalid_gstin_format" }, 400);
  }
  const onboardingDetails = body.onboardingDetails && typeof body.onboardingDetails === "object" && !Array.isArray(body.onboardingDetails)
    ? body.onboardingDetails as Record<string, unknown>
    : {};
  const detail = (key: string, maxLength: number) =>
    typeof onboardingDetails[key] === "string" ? (onboardingDetails[key] as string).trim().slice(0, maxLength) : "";
  const businessType = body.businessType === "manufacturer" || body.businessType === "manufacturer_distributor"
    ? body.businessType
    : "distributor_supplier";
  const connectionModel = ["direct_retailers", "through_distributors", "both", "admin_assigned"].includes(String(body.connectionModel))
    ? String(body.connectionModel)
    : "admin_assigned";
  const dispatchResponsibility = body.dispatchResponsibility === "assigned_distributor"
    ? "assigned_distributor"
    : "self_dispatch";
  const contactEmail = detail("contactEmail", 240).toLowerCase();
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    return json({ error: "invalid_contact_email" }, 400);
  }

  const requireManualLoginId = body.requireManualLoginId === true && (body.organizationType === "supplier" || (body.organizationType === "manufacturer" && Boolean(organizationId)));
  const requestedUsername = typeof body.loginId === "string" ? body.loginId.trim().toUpperCase() : "";
  if (requireManualLoginId && !/^[A-Z0-9._-]{4,32}$/.test(requestedUsername)) {
    return json({ error: "supplier_login_id_invalid", detail: "Admin must enter a unique 4–32 character Login ID using A–Z, 0–9, dot, underscore or hyphen." }, 400);
  }
  if (!organizationId && detail("address", 500).length < 5) {
    return json({ error: "supplier_business_address_required", detail: "Business address is required to create a supplier organisation." }, 400);
  }

  let createdUserId: string | null = null;
  let createdOrganizationId: string | null = null;
  let lastError = "username_generation_failed";

  try {
    const attempts = requireManualLoginId ? 1 : 8;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const username = requireManualLoginId ? requestedUsername : createUsername();
      if (requireManualLoginId) {
        const { data: existingLogin, error: existingLoginError } = await admin
          .from("supplier_login_accounts")
          .select("username")
          .eq("username", username)
          .maybeSingle();
        if (existingLoginError) throw existingLoginError;
        if (existingLogin) return json({ error: "supplier_login_id_already_in_use", detail: "This Login ID is already assigned. Enter a different Login ID." }, 409);
      }
      const email = `${username.toLowerCase()}@suppliers.lokli.test`;
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: { lokli_identity_type: "supplier", supplier_username: username },
        user_metadata: { full_name: businessName },
      });
      if (createError) {
        lastError = createError.message;
        if (requireManualLoginId && /already|exists|duplicate/i.test(createError.message)) {
          return json({ error: "supplier_login_id_already_in_use", detail: "This Login ID is already in use. Enter a different Login ID." }, 409);
        }
        if (/already|exists|duplicate/i.test(createError.message)) continue;
        throw createError;
      }
      if (!created.user) throw new Error("supplier_auth_user_not_created");
      createdUserId = created.user.id;

      let linkedOrganizationId = organizationId;
      if (organizationId) {
        const organizationType = body.organizationType === "manufacturer" ? "manufacturer" : "supplier";
        const rpcName = organizationType === "manufacturer"
          ? "admin_attach_lokli_manufacturer_login"
          : "admin_attach_lokli_supplier_login";
        const rpcArgs = organizationType === "manufacturer"
          ? {
              p_manufacturer_organization_id: organizationId,
              p_supplier_auth_user_id: created.user.id,
              p_username: username,
            }
          : {
              p_supplier_organization_id: organizationId,
              p_supplier_auth_user_id: created.user.id,
              p_username: username,
            };
        const { error: linkError } = await caller.rpc(rpcName, rpcArgs);
        if (linkError) throw linkError;
      } else {
        const { data: organization, error: organizationError } = await admin
          .from("organizations")
          .insert({
            name: businessName,
            organization_type: "supplier",
            legal_name: legalName || null,
            gstin: gstin || null,
            status: "active",
            created_by: callerData.user.id,
          })
          .select("id")
          .single();
        if (organizationError || !organization) throw organizationError ?? new Error("supplier_organization_not_created");
        createdOrganizationId = organization.id;
        linkedOrganizationId = organization.id;

        const { error: membershipError } = await admin.from("organization_memberships").insert({
          organization_id: organization.id,
          user_id: created.user.id,
          role: "owner",
          status: "active",
          invited_by: callerData.user.id,
        });
        if (membershipError) throw membershipError;

        const { error: accountError } = await admin.from("supplier_login_accounts").insert({
          username,
          auth_user_id: created.user.id,
          organization_id: organization.id,
          created_by: callerData.user.id,
          status: "active",
        });
        if (accountError) throw accountError;
      }

      if (!linkedOrganizationId) throw new Error("supplier_organization_not_linked");
      // A manufacturer-plus-distributor is a single business identity that must
      // also be discoverable in Admin Supplier Management. Create its supplier
      // discovery profile once, without overwriting details on later logins.
      if (organizationId && body.organizationType === "manufacturer") {
        const { data: existingDetails, error: existingDetailsError } = await admin
          .from("supplier_onboarding_details")
          .select("organization_id")
          .eq("organization_id", linkedOrganizationId)
          .maybeSingle();
        if (existingDetailsError) throw existingDetailsError;
        if (!existingDetails) {
          const { error: detailsError } = await admin.from("supplier_onboarding_details").insert({
            organization_id: linkedOrganizationId,
            contact_name: detail("contactName", 160) || null,
            contact_email: detail("contactEmail", 240).toLowerCase() || null,
            contact_phone: detail("contactPhone", 40) || null,
            address: detail("address", 500) || null,
            area: detail("area", 160) || null,
            city: detail("city", 120) || null,
            state: detail("state", 120) || null,
            postal_code: detail("postalCode", 12) || null,
            business_type: businessType,
            connection_model: connectionModel,
            dispatch_responsibility: dispatchResponsibility,
            notes: detail("notes", 2000) || null,
            updated_by: callerData.user.id,
          });
          if (detailsError) throw detailsError;
        }
      }
      // Linking an additional login to an existing business must not overwrite
      // its established onboarding profile, business classification, territory
      // connection model, dispatch responsibility, or contact details.
      // New supplier onboarding still persists the submitted details.
      if (!organizationId) {
        const { error: detailsError } = await admin.from("supplier_onboarding_details").upsert({
          organization_id: linkedOrganizationId,
          contact_name: detail("contactName", 160) || null,
          contact_email: detail("contactEmail", 240).toLowerCase() || null,
          contact_phone: detail("contactPhone", 40) || null,
          address: detail("address", 500) || null,
          area: detail("area", 160) || null,
          city: detail("city", 120) || null,
          state: detail("state", 120) || null,
          postal_code: detail("postalCode", 12) || null,
          business_type: businessType,
          connection_model: connectionModel,
          dispatch_responsibility: dispatchResponsibility,
          notes: detail("notes", 2000) || null,
          updated_by: callerData.user.id,
        }, { onConflict: "organization_id" });
        if (detailsError) throw detailsError;
      }

      return json({ username, businessName, organizationId: linkedOrganizationId, businessType, connectionModel, dispatchResponsibility, status: "active" }, 201);
    }
    throw new Error(lastError);
  } catch (error) {
    if (createdUserId) {
      await admin.from("supplier_login_accounts").delete().eq("auth_user_id", createdUserId);
      await admin.from("organization_memberships").delete().eq("user_id", createdUserId);
    }
    if (createdOrganizationId) {
      await admin.from("organizations").delete().eq("id", createdOrganizationId);
    }
    if (createdUserId) {
      await admin.auth.admin.deleteUser(createdUserId);
    }
    const message = error instanceof Error ? error.message : "supplier_account_creation_failed";
    return json({ error: "supplier_account_creation_failed", detail: message }, 500);
  }
});
