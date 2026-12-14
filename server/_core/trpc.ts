import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const rateLimit = t.middleware(async opts => {
  const { ctx, next, path } = opts;
  const identity = ctx.authUser?.id
    ? `supabase:${ctx.authUser.id}`
    : ctx.user?.id
      ? `legacy:${ctx.user.id}`
      : `ip:${ctx.req?.ip ?? "unknown"}`;
  const key = `${identity}:${path}`;
  const now = Date.now();
  const current = rateBuckets.get(key);
  if (!current || current.resetAt <= now) rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
  else if (current.count >= 120) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many requests. Please retry shortly." });
  else current.count += 1;
  return next({ ctx });
});

export const router = t.router;
export const publicProcedure = t.procedure.use(rateLimit);

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(rateLimit).use(requireUser);

// Supabase-backed routes must opt in explicitly. This keeps the legacy
// MySQL identity contract remains stable while linked Supabase sessions resolve through the private mapping
// and a request-scoped client carrying the caller's JWT (so PostgreSQL RLS applies).
const requireSupabaseUser = t.middleware(async opts => {
  const { ctx, next } = opts;
  if (!ctx.authUser || !ctx.supabase) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "A valid Supabase session is required." });
  }
  return next({
    ctx: {
      ...ctx,
      authUser: ctx.authUser,
      supabase: ctx.supabase,
    },
  });
});

export const supabaseProtectedProcedure = t.procedure.use(rateLimit).use(requireSupabaseUser);


const companyAdminRoles = new Set([
  "super_admin",
  "operations_admin",
  "support_disputes_admin",
  "finance_admin",
  "catalogue_admin",
  "analytics_kpi_admin",
  "auditor",
]);

// Company Admin authority is resolved from a private registry through a
// self-only SECURITY DEFINER RPC. No participant profile or tenant membership
// is consulted. The lookup runs on every request so revocation is immediate.
const requireCompanyAdmin = t.middleware(async opts => {
  const { ctx, next } = opts;
  if (!ctx.authUser || !ctx.supabase) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "A valid Supabase session is required." });
  }

  const { data, error } = await ctx.supabase.rpc("get_lokli_company_admin_grant");
  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Company Admin access is not granted." });
  }

  const grant = data as Record<string, unknown>;
  if (
    grant.user_id !== ctx.authUser.id ||
    typeof grant.staff_role !== "string" ||
    !companyAdminRoles.has(grant.staff_role) ||
    !Array.isArray(grant.permissions) ||
    !grant.permissions.every(permission => typeof permission === "string")
  ) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Company Admin access is not granted." });
  }

  return next({
    ctx: {
      ...ctx,
      companyAdminGrant: {
        userId: ctx.authUser.id,
        staffRole: grant.staff_role,
        permissions: grant.permissions as string[],
      },
    },
  });
});

export const companyAdminProcedure = t.procedure
  .use(rateLimit)
  .use(requireSupabaseUser)
  .use(requireCompanyAdmin);

export const adminProcedure = t.procedure.use(rateLimit).use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);

export const companyAdminPermissionProcedure = (permission: string) =>
  companyAdminProcedure.use(t.middleware(async opts => {
    const { ctx, next } = opts;
    const grant = ctx.companyAdminGrant;
    if (!grant) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Company Admin access is not granted." });
    }
    if (
      grant.staffRole !== "super_admin" &&
      !grant.permissions.includes(permission)
    ) {
      throw new TRPCError({ code: "FORBIDDEN", message: "This Company Admin permission is not granted." });
    }
    return next({ ctx });
  }));
