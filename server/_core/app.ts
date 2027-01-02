import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";

/**
 * Build the API application without opening a network listener.
 * This is shared by the local Node server and Vercel's serverless function.
 */
export function createApp() {
  const app = express();

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok", service: "lokli-api" });
  });

  // Keep upload support consistent with the existing local server.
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

  return app;
}
