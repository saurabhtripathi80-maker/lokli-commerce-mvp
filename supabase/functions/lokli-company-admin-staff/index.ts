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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "missing_bearer_token" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceRoleKey) return json({ error: "staff_access_service_not_configured" }, 500);

  const caller = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: callerData, error: callerError } = await caller.auth.getUser();
  if (callerError || !callerData.user) return json({ error: "invalid_or_expired_session" }, 401);

  const { data: grant, error: grantError } = await caller.rpc("get_lokli_company_admin_grant");
  if (grantError || !grant || grant.staff_role !== "super_admin") {
    return json({ error: "company_super_admin_required" }, 403);
  }

  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: testMode, error: modeError } = await admin.rpc("lokli_company_admin_test_mode_enabled");
  if (modeError || testMode !== true) return json({ error: "dev_test_mode_disabled" }, 403);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json_body" }, 400);
  }

  if (body.action === "list") {
    const { data: staff, error: staffError } = await caller.rpc("list_lokli_company_admin_staff");
    if (staffError) return json({ error: "staff_directory_failed", detail: staffError.message }, 500);

    const grantedIds = new Set((staff ?? []).map((member: { user_id: string }) => member.user_id));
    const candidates: Array<{ user_id: string; email: string | null; created_at: string; last_sign_in_at: string | null }> = [];
    for (let page = 1; page <= 20; page += 1) {
      const { data: usersPage, error: usersError } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (usersError) return json({ error: "staff_candidate_directory_failed", detail: usersError.message }, 500);
      const users = usersPage?.users ?? [];
      for (const target of users) {
        if (target.app_metadata?.lokli_identity_type !== "company_staff" || grantedIds.has(target.id)) continue;
        candidates.push({
          user_id: target.id,
          email: target.email ?? null,
          created_at: target.created_at,
          last_sign_in_at: target.last_sign_in_at ?? null,
        });
      }
      if (users.length < 1000) break;
    }
    return json({ staff: staff ?? [], candidates });
  }

  const targetUserId = typeof body.targetUserId === "string" ? body.targetUserId.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUserId)) {
    return json({ error: "valid_target_user_id_required" }, 400);
  }
  if (reason.length < 5 || reason.length > 1000) return json({ error: "reason_must_be_5_to_1000_characters" }, 400);

  if (body.action === "grant") {
    const role = typeof body.staffRole === "string" ? body.staffRole : "";
    const allowedRoles = ["operations_admin", "support_disputes_admin", "finance_admin", "catalogue_admin", "analytics_kpi_admin", "auditor"];
    if (!allowedRoles.includes(role)) return json({ error: "unsupported_staff_role" }, 400);
    const { data: targetResult, error: targetError } = await admin.auth.admin.getUserById(targetUserId);
    const target = targetResult?.user;
    if (targetError || !target || target.app_metadata?.lokli_identity_type !== "company_staff") {
      return json({ error: "target_must_be_a_company_staff_auth_identity" }, 403);
    }
    const permissionSets: Record<string, string[]> = {
      operations_admin: ["platform.read", "operations.manage", "support.disputes.read", "platform.supplier.manage"],
      support_disputes_admin: ["platform.read", "support.disputes.read", "support.disputes.manage"],
      finance_admin: ["platform.read", "finance.read", "finance.manage"],
      catalogue_admin: ["platform.read", "catalogue.read", "catalogue.manage"],
      analytics_kpi_admin: ["platform.read", "kpi.read", "kpi.manage"],
      auditor: ["platform.read", "audit.read", "kpi.read"],
    };
    const { data, error } = await admin.rpc("grant_lokli_company_admin", {
      p_target_user_id: targetUserId,
      p_staff_role: role,
      p_permissions: permissionSets[role],
      p_reason: reason,
      p_actor_user_id: callerData.user.id,
    });
    if (error) return json({ error: "staff_grant_failed", detail: error.message }, 400);
    return json({ grantedUserId: data, staffRole: role }, 200);
  }

  if (body.action === "revoke") {
    if (targetUserId === callerData.user.id) return json({ error: "self_revocation_not_allowed" }, 400);
    const { data, error } = await admin.rpc("revoke_lokli_company_admin", {
      p_target_user_id: targetUserId,
      p_reason: reason,
      p_actor_user_id: callerData.user.id,
    });
    if (error) return json({ error: "staff_revocation_failed", detail: error.message }, 400);
    return json({ revoked: data === true, targetUserId }, 200);
  }

  return json({ error: "unsupported_action" }, 400);
});
