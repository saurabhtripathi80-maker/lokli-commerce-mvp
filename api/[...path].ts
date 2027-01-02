import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * Load the Express application inside the request boundary so startup failures
 * are logged and returned as a controlled API error instead of terminating
 * the Vercel function before the handler can respond.
 */
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const { createApp } = await import("../server/_core/app");
    createApp()(req, res);
  } catch (error) {
    console.error("[API] Serverless application startup failed", error);
    res.statusCode = 500;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "API_STARTUP_FAILED" }));
  }
}
