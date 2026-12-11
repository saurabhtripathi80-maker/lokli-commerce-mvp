import "dotenv/config";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic } from "./vite";

export type CreateAppOptions = {
  /** Serve the Vite production build from dist/public. */
  serveFrontend?: boolean;
};

/**
 * Build the Express application without binding a network port.
 *
 * This factory is shared by the traditional Node server and Vercel's
 * serverless Express entrypoint so both environments use identical routes.
 */
export function createApp(options: CreateAppOptions = {}) {
  const app = express();

  // Keep the existing upload allowance for the self-hosted Node runtime.
  // Vercel's request/body limits still apply at the platform boundary.
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  registerStorageProxy(app);
  registerOAuthRoutes(app);

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );

  if (options.serveFrontend) {
    serveStatic(app);
  }

  return app;
}
