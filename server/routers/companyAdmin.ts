import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { companyAdminPermissionProcedure, companyAdminProcedure, router } from "../_core/trpc";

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
  access: companyAdminProcedure.query(({ ctx }) => ctx.companyAdminGrant),

  kpiTargets: companyAdminPermissionProcedure("kpi.read").query(async ({ ctx }) => {
    const { data, error } = await ctx.supabase.rpc("list_lokli_company_kpi_targets");
    if (error) {
      console.error("[Company Admin] KPI target lookup failed:", error.message);
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to load company KPI targets." });
    }
    return Array.isArray(data) ? data : [];
  }),

  saveKpiTarget: companyAdminPermissionProcedure("kpi.manage")
    .input(kpiTargetInput)
    .mutation(async ({ ctx, input }) => {
      const { data, error } = await ctx.supabase.rpc("upsert_lokli_company_kpi_target", {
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

  staff: companyAdminPermissionProcedure("staff.manage").query(async ({ ctx }) => {
    const { data, error } = await ctx.supabase.rpc("list_lokli_company_admin_staff");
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
      const { data, error } = await ctx.supabase.rpc("list_lokli_company_admin_audit_events", {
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
