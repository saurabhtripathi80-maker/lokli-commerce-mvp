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
    .input(z.object({ bootstrapToken: z.string().min(32).max(512) }))
    .mutation(async ({ input }) => {
      const expectedToken = process.env.LOKLI_COMPANY_ADMIN_BOOTSTRAP_TOKEN?.trim() ?? "";
      const email = process.env.LOKLI_COMPANY_ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase() ?? "";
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

      const inviteOptions = process.env.APP_BASE_URL?.trim()
        ? { redirectTo: new URL("/auth?next=/company-admin", process.env.APP_BASE_URL.trim()).toString() }
        : undefined;
      const { data: inviteData, error: inviteError } = await serviceClient.auth.admin.inviteUserByEmail(email, inviteOptions);
      if (inviteError || !inviteData.user) {
        console.error("[Company Admin] Bootstrap invitation failed:", inviteError?.message ?? "No Auth user returned");
        throw new TRPCError({
          code: "CONFLICT",
          message: "The Company Admin invitation could not be sent. The configured email may already have an Auth account; review it before retrying.",
        });
      }

      if (inviteData.user.app_metadata?.lokli_identity_type !== "company_staff") {
        console.error("[Company Admin] Bootstrap identity marker missing; no grant was created.");
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "The invited identity did not receive the required company-staff marker. No Admin grant was created.",
        });
      }

      const { error: grantError } = await serviceClient.rpc("grant_lokli_company_admin", {
        p_target_user_id: inviteData.user.id,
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

      return { inviteSent: true };
    }),

  access: companyAdminProcedure.query(({ ctx }) => ctx.companyAdminGrant),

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
