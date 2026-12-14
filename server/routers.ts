import { systemRouter } from "./_core/systemRouter";
import { router } from "./_core/trpc";
import { retailerRouter } from "./routers/retailer";
import { platformRouter } from "./routers/platform";
import { companyAdminRouter } from "./routers/companyAdmin";
import { authRouter } from "./routers/auth";

export const appRouter = router({
  system: systemRouter,
  retailer: retailerRouter,
  platform: platformRouter,
  companyAdmin: companyAdminRouter,
  auth: authRouter,
});

export type AppRouter = typeof appRouter;
