import { router } from "./_core/trpc";
import { customerRouter } from "./routers/customer";
import { retailerRouter } from "./routers/retailer";
import { platformRouter } from "./routers/platform";
import { authRouter } from "./routers/auth";

export const appRouter = router({
  customer: customerRouter,
  retailer: retailerRouter,
  platform: platformRouter,
  auth: authRouter,
});

export type AppRouter = typeof appRouter;
