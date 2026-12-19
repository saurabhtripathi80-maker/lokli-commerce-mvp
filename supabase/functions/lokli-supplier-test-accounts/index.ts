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

  const { data: grant, error: grantError } = await caller.rpc("get_lokli_company_admin_grant");
  if (grantError || !grant || grant.staff_role !== "super_admin") {
    return json({ error: "company_admin_permission_required" }, 403);
  }

  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: testMode, error: modeError } = await admin.rpc("lokli_supplier_test_mode_enabled");
  if (modeError || testMode !== true) return json({ error: "supplier_test_mode_disabled" }, 403);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json_body" }, 400);
  }

  const organizationId = typeof body.organizationId === "string" ? body.organizationId.trim() : "";
  if (organizationId && !/^[0-9a-f-]{36}$/i.test(organizationId)) return json({ error: "invalid_manufacturer_organization_id" }, 400);

  if (body.action === "list") {
    let accountsQuery = admin
      .from("supplier_login_accounts")
      .select("username,status,created_at,organization_id,organization:organizations(name)")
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

  let createdUserId: string | null = null;
  let createdOrganizationId: string | null = null;
  let lastError = "username_generation_failed";

  try {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const username = createUsername();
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
        if (/already|exists|duplicate/i.test(createError.message)) continue;
        throw createError;
      }
      if (!created.user) throw new Error("supplier_auth_user_not_created");
      createdUserId = created.user.id;

      let linkedOrganizationId = organizationId;
      if (organizationId) {
        const { error: linkError } = await caller.rpc("admin_attach_lokli_manufacturer_login", {
          p_manufacturer_organization_id: organizationId,
          p_supplier_auth_user_id: created.user.id,
          p_username: username,
        });
        if (linkError) throw linkError;
      } else {
        const { data: organization, error: organizationError } = await admin
          .from("organizations")
          .insert({
            name: businessName,
            organization_type: "supplier",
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

      return json({ username, businessName, organizationId: linkedOrganizationId, status: "active" }, 201);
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
