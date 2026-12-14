import { timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { companyAdminPermissionProcedure, companyAdminProcedure, publicProcedure, router } from "../_core/trpc";
import { getCompanyAdminServiceClient } from "../_core/companyAdminService";
import type { TrpcContext } from "../_core/context";

function requireCompanyAdminSession(ctx: TrpcContext) {
  if (!ctx.authUser || !ctx.supabase || !ctx.companyAdminGrant) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "A verified Company Admin session is required." });
  }
  return {
    authUser: ctx.authUser,
    supabase: ctx.supabase,
    grant: ctx.companyAdminGrant,
  };
}

const kpiTargetInput = z.object({
  metricKey: z.string().trim().regex(/^[a-z][a-z0-9_.-]{1,79}$/),
  displayName: z.string().trim().min(2).max(120),
  description: z.string().max(1000).default(""),
  targetValue: z.number().finite().min(0).max(99_999_999_999_999),
  unit: z.string().trim().min(1).max(32),
  period: z.enum(["daily", "weekly", "monthly", "quarterly", "yearly"]),
  isActive: z.boolean().default(true),
});

export const companyAdminRouter = router({
  bootstrapFirstSuperAdmin: publicProcedure
    .input(z.object({
      bootstrapToken: z.string().min(32).max(512),
      password: z.string().min(12).max(128),
    }))
    .mutation(async ({ input }) => {
      const expectedToken = process.env.LOKLI_COMPANY_ADMIN_BOOTSTRAP_TOKEN?.trim() ?? "";
      const email = "admin@lokli.com";
      if (expectedToken.length < 32 || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "The one-time Company Admin bootstrap is not configured on the server.",
        });
      }

      const supplied = Buffer.from(input.bootstrapToken);
      const expected = Buffer.from(expectedToken);
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Company Admin bootstrap authorization failed." });
      }

      const serviceClient = getCompanyAdminServiceClient();
      if (!serviceClient) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Server-side Supabase service credentials are not configured.",
        });
      }

      const { error: prepareError } = await serviceClient.rpc("prepare_lokli_company_admin_bootstrap", {
        p_email: email,
      });
      if (prepareError) {
        if (prepareError.code === "42501") {
          throw new TRPCError({ code: "CONFLICT", message: "The one-time Company Admin bootstrap is already used or unavailable." });
        }
        if (prepareError.code === "22023") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "The configured Company Admin email is invalid." });
        }
        console.error("[Company Admin] Bootstrap preparation failed:", prepareError.message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to prepare Company Admin invitation." });
      }

      // The company owner chooses the initial password once, during this protected
      // bootstrap. The password is sent only to Supabase Auth over the server-side
      // Admin API; it is never logged, persisted by Lokli, or returned to the client.
      const { data: createData, error: createError } = await serviceClient.auth.admin.createUser({
        email,
        password: input.password,
        email_confirm: true,
        app_metadata: { lokli_identity_type: "company_staff" },
      });
      if (createError || !createData.user) {
        console.error("[Company Admin] Bootstrap account creation failed:", createError?.message ?? "No Auth user returned");
        throw new TRPCError({
          code: "CONFLICT",
          message: "The initial Company Admin account could not be created. The email may already have an Auth account; review it before retrying.",
        });
      }

      if (createData.user.app_metadata?.lokli_identity_type !== "company_staff") {
        console.error("[Company Admin] Bootstrap identity marker missing; no grant was created.");
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "The invited identity did not receive the required company-staff marker. No Admin grant was created.",
        });
      }

      const { error: grantError } = await serviceClient.rpc("grant_lokli_company_admin", {
        p_target_user_id: createData.user.id,
        p_staff_role: "super_admin",
        p_permissions: [],
        p_reason: "Initial Lokli Company Central Admin bootstrap",
        p_actor_user_id: null,
      });
      if (grantError) {
        console.error("[Company Admin] Initial Super Admin grant failed:", grantError.message);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "The invitation was sent, but the initial Super Admin grant could not be completed. Contact the platform owner before retrying.",
        });
      }

      return { accountCreated: true };
    }),

  access: companyAdminProcedure.query(({ ctx }) => ctx.companyAdminGrant),

  kpiActuals: companyAdminProcedure
    .query(async ({ ctx }) => {
      const { supabase, grant } = requireCompanyAdminSession(ctx);
      if (grant.staffRole !== "super_admin"
        && !grant.permissions.includes("kpi.read")
        && !grant.permissions.includes("kpi.manage")) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Company KPI read permission is required." });
      }
      const { data, error } = await supabase.rpc("get_lokli_company_kpi_actuals");
      if (error) {
        if (error.code === "42501") throw new TRPCError({ code: "FORBIDDEN", message: "Company KPI read permission is required." });
        console.error("[Company Admin] KPI actuals lookup failed:", error.message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to load live KPI actuals." });
      }
      return Array.isArray(data) ? data : [];
    }),

  kpiTargets: companyAdminPermissionProcedure("kpi.read").query(async ({ ctx }) => {
    const { supabase } = requireCompanyAdminSession(ctx);
    const { data, error } = await supabase.rpc("list_lokli_company_kpi_targets");
    if (error) {
      console.error("[Company Admin] KPI target lookup failed:", error.message);
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to load company KPI targets." });
    }
    return Array.isArray(data) ? data : [];
  }),

  saveKpiTarget: companyAdminPermissionProcedure("kpi.manage")
    .input(kpiTargetInput)
    .mutation(async ({ ctx, input }) => {
      const { supabase } = requireCompanyAdminSession(ctx);
      const { data, error } = await supabase.rpc("upsert_lokli_company_kpi_target", {
        p_metric_key: input.metricKey,
        p_display_name: input.displayName,
        p_description: input.description,
        p_target_value: input.targetValue,
        p_unit: input.unit,
        p_period: input.period,
        p_is_active: input.isActive,
      });
      if (error) {
        if (error.code === "42501") {
          throw new TRPCError({ code: "FORBIDDEN", message: "Company KPI management permission is required." });
        }
        if (error.code === "22023" || error.code === "23514") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "The KPI target details are invalid." });
        }
        console.error("[Company Admin] KPI target save failed:", error.message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to save the KPI target." });
      }
      return { id: data as string };
    }),

  grantStaff: companyAdminProcedure
    .input(z.object({
      userId: z.string().uuid(),
      staffRole: z.enum(["operations_admin", "support_disputes_admin", "finance_admin", "catalogue_admin", "analytics_kpi_admin", "auditor"]),
      permissions: z.array(z.string().trim().min(1).max(120)).max(50),
      reason: z.string().trim().min(5).max(1000),
    }))
    .mutation(async ({ ctx, input }) => {
      const { authUser, grant } = requireCompanyAdminSession(ctx);
      if (grant.staffRole !== "super_admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the company Super Admin can grant staff access." });
      }
      const serviceClient = getCompanyAdminServiceClient();
      if (!serviceClient) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Server-side Supabase service credentials are not configured." });
      }
      const { data, error } = await serviceClient.rpc("grant_lokli_company_admin", {
        p_target_user_id: input.userId,
        p_staff_role: input.staffRole,
        p_permissions: input.permissions,
        p_reason: input.reason,
        p_actor_user_id: authUser.id,
      });
      if (error) {
        if (error.code === "42501") throw new TRPCError({ code: "FORBIDDEN", message: "The target must be a verified company staff identity and the actor must be an active Super Admin." });
        if (error.code === "22023" || error.code === "23514") throw new TRPCError({ code: "BAD_REQUEST", message: "The staff grant details are invalid." });
        console.error("[Company Admin] Staff grant failed:", error.message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to grant company staff access." });
      }
      return { userId: data as string };
    }),

  revokeStaff: companyAdminProcedure
    .input(z.object({
      userId: z.string().uuid(),
      reason: z.string().trim().min(5).max(1000),
    }))
    .mutation(async ({ ctx, input }) => {
      const { authUser, grant } = requireCompanyAdminSession(ctx);
      if (grant.staffRole !== "super_admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the company Super Admin can revoke staff access." });
      }
      const serviceClient = getCompanyAdminServiceClient();
      if (!serviceClient) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Server-side Supabase service credentials are not configured." });
      }
      const { data, error } = await serviceClient.rpc("revoke_lokli_company_admin", {
        p_target_user_id: input.userId,
        p_reason: input.reason,
        p_actor_user_id: authUser.id,
      });
      if (error) {
        if (error.code === "42501") throw new TRPCError({ code: "FORBIDDEN", message: "The actor must be an active Super Admin; the last active Super Admin cannot be revoked." });
        if (error.code === "22023") throw new TRPCError({ code: "BAD_REQUEST", message: "The revocation details are invalid." });
        console.error("[Company Admin] Staff revocation failed:", error.message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to revoke company staff access." });
      }
      return { revoked: data === true };
    }),

  staff: companyAdminPermissionProcedure("staff.manage").query(async ({ ctx }) => {
    const { supabase } = requireCompanyAdminSession(ctx);
    const { data, error } = await supabase.rpc("list_lokli_company_admin_staff");
    if (error) {
      if (error.code === "42501") throw new TRPCError({ code: "FORBIDDEN", message: "Staff management permission is required." });
      console.error("[Company Admin] Staff listing failed:", error.message);
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to load company staff." });
    }
    return Array.isArray(data) ? data : [];
  }),

  disputes: companyAdminProcedure
    .input(z.object({
      status: z.enum(["open","under_review","awaiting_response","resolved","closed"]).optional(),
      limit: z.number().int().min(1).max(200).default(100),
    }).optional())
    .query(async ({ ctx, input }) => {
      const { supabase, grant } = requireCompanyAdminSession(ctx);
      if (grant.staffRole !== "super_admin"
        && !grant.permissions.includes("support.disputes.read")
        && !grant.permissions.includes("support.disputes.manage")) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Company dispute read permission is required." });
      }
      const { data, error } = await supabase.rpc("list_lokli_platform_disputes", {
        p_status: input?.status ?? null,
        p_limit: input?.limit ?? 100,
      });
      if (error) {
        if (error.code === "42501") throw new TRPCError({ code: "FORBIDDEN", message: "Company dispute read permission is required." });
        if (error.code === "22023") throw new TRPCError({ code: "BAD_REQUEST", message: "The dispute status filter is invalid." });
        console.error("[Company Admin] Dispute queue lookup failed:", error.message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to load the Company dispute queue." });
      }
      return Array.isArray(data) ? data : [];
    }),

  disputeMessages: companyAdminProcedure
    .input(z.object({ disputeId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const { supabase, grant } = requireCompanyAdminSession(ctx);
      if (grant.staffRole !== "super_admin"
        && !grant.permissions.includes("support.disputes.read")
        && !grant.permissions.includes("support.disputes.manage")) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Company dispute read permission is required." });
      }
      const { data, error } = await supabase.rpc("get_lokli_platform_dispute_messages", {
        p_dispute_id: input.disputeId,
      });
      if (error) {
        if (error.code === "42501") throw new TRPCError({ code: "FORBIDDEN", message: "Company dispute read permission is required." });
        console.error("[Company Admin] Dispute messages lookup failed:", error.message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to load dispute messages." });
      }
      return Array.isArray(data) ? data : [];
    }),

  updateDispute: companyAdminPermissionProcedure("support.disputes.manage")
    .input(z.object({
      disputeId: z.string().uuid(),
      status: z.enum(["open","under_review","awaiting_response","resolved","closed"]),
      priority: z.enum(["low","normal","high","urgent"]),
      assignedAdminUserId: z.string().uuid().nullable(),
      resolutionNote: z.string().max(2000).optional().default(""),
      internalNote: z.string().max(5000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const { supabase } = requireCompanyAdminSession(ctx);
      const { data, error } = await supabase.rpc("admin_update_lokli_platform_dispute", {
        p_dispute_id: input.disputeId,
        p_status: input.status,
        p_priority: input.priority,
        p_assigned_admin_user_id: input.assignedAdminUserId,
        p_resolution_note: input.resolutionNote || null,
        p_internal_note: input.internalNote || null,
      });
      if (error) {
        if (error.code === "42501") throw new TRPCError({ code: "FORBIDDEN", message: "This case action is not permitted. Supplier invoice financial disputes must follow their existing resolution workflow." });
        if (error.code === "22023") throw new TRPCError({ code: "BAD_REQUEST", message: "Check the case status, assignment and resolution note." });
        if (error.code === "P0002") throw new TRPCError({ code: "NOT_FOUND", message: "The dispute case was not found." });
        console.error("[Company Admin] Dispute update failed:", error.message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to update the dispute case." });
      }
      return data;
    }),

  addDisputeMessage: companyAdminPermissionProcedure("support.disputes.manage")
    .input(z.object({
      disputeId: z.string().uuid(),
      message: z.string().trim().min(2).max(5000),
      visibility: z.enum(["participants","internal"]).default("participants"),
    }))
    .mutation(async ({ ctx, input }) => {
      const { supabase } = requireCompanyAdminSession(ctx);
      const { data, error } = await supabase.rpc("admin_add_lokli_platform_dispute_message", {
        p_dispute_id: input.disputeId,
        p_message: input.message,
        p_visibility: input.visibility,
      });
      if (error) {
        if (error.code === "42501") throw new TRPCError({ code: "FORBIDDEN", message: "Company dispute management permission is required." });
        if (error.code === "22023") throw new TRPCError({ code: "BAD_REQUEST", message: "Check the message text and visibility." });
        if (error.code === "P0002") throw new TRPCError({ code: "NOT_FOUND", message: "The dispute case was not found." });
        console.error("[Company Admin] Dispute message failed:", error.message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to add the dispute message." });
      }
      return { messageId: data as string };
    }),

  auditEvents: companyAdminPermissionProcedure("audit.read")
    .input(z.object({ limit: z.number().int().min(1).max(200).default(100) }).optional())
    .query(async ({ ctx, input }) => {
      const { supabase } = requireCompanyAdminSession(ctx);
      const { data, error } = await supabase.rpc("list_lokli_company_admin_audit_events", {
        p_limit: input?.limit ?? 100,
      });
      if (error) {
        if (error.code === "42501") throw new TRPCError({ code: "FORBIDDEN", message: "Audit read permission is required." });
        console.error("[Company Admin] Audit listing failed:", error.message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to load company audit events." });
      }
      return Array.isArray(data) ? data : [];
    }),
});
