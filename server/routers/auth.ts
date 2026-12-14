import { COOKIE_NAME } from "@shared/const";
import { TRPCError } from "@trpc/server";
import { getSessionCookieOptions } from "../_core/cookies";
import { getSupabaseServiceClient } from "../_core/supabaseService";
import { publicProcedure, router, supabaseProtectedProcedure } from "../_core/trpc";

export const authRouter = router({
  me: publicProcedure.query(({ ctx }) => ctx.user),

  logout: publicProcedure.mutation(({ ctx }) => {
    const cookieOptions = getSessionCookieOptions(ctx.req);
    ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    return { success: true } as const;
  }),

  legacyLinkStatus: supabaseProtectedProcedure.query(async ({ ctx }) => {
    const { data, error } = await ctx.supabase.rpc("get_lokli_legacy_identity_link");
    if (error) {
      console.error("[Auth] Legacy identity link lookup failed:", error.message);
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "The account-link service is not available yet. Please retry after the platform update.",
      });
    }
    if (data === null || data === undefined) return { linked: false, legacyUserId: null };
    if (typeof data !== "object" || Array.isArray(data)) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The account-link service returned an invalid response." });
    }
    const legacyUserId = Number((data as Record<string, unknown>).legacy_user_id);
    if (!Number.isSafeInteger(legacyUserId) || legacyUserId <= 0) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The linked account record is invalid." });
    }
    return { linked: true, legacyUserId };
  }),

  legacyLinkSession: supabaseProtectedProcedure.query(({ ctx }) => ({
    hasLegacySession: Boolean(ctx.user && ctx.user.id > 0 && !ctx.user.isCron),
    legacyDisplayName: ctx.user?.name ?? null,
    legacyEmail: ctx.user?.email ?? null,
  })),

  linkLegacyIdentity: supabaseProtectedProcedure.mutation(async ({ ctx }) => {
    if (!ctx.user || !Number.isSafeInteger(ctx.user.id) || ctx.user.id <= 0 || ctx.user.isCron) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "Verify your existing Lokli account first, then return here to link it.",
      });
    }
    if (ctx.authUser.app_metadata?.lokli_identity_type === "company_staff") {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Company Admin identities must remain separate from participant accounts.",
      });
    }

    const serviceClient = getSupabaseServiceClient();
    if (!serviceClient) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "The secure account-link service is not configured on the server yet.",
      });
    }

    const { data, error } = await serviceClient.rpc("link_lokli_legacy_identity", {
      p_auth_user_id: ctx.authUser.id,
      p_legacy_user_id: ctx.user.id,
      p_actor_auth_user_id: ctx.authUser.id,
      p_reason: "User confirmed simultaneously authenticated Supabase and existing Lokli account sessions.",
    });
    if (error) {
      if (error.code === "23505") {
        throw new TRPCError({ code: "CONFLICT", message: "This Supabase or existing Lokli account is already linked to another identity." });
      }
      if (error.code === "42501") {
        throw new TRPCError({ code: "FORBIDDEN", message: "These account identities cannot be linked." });
      }
      console.error("[Auth] Verified legacy identity link failed:", error.message);
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The accounts could not be linked. No identity mapping was created." });
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The account-link service returned an invalid result." });
    }
    return { linked: true, legacyUserId: ctx.user.id };
  }),
});
