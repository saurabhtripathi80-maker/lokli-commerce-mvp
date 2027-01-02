import type { IncomingMessage, ServerResponse } from "node:http";

let appPromise: Promise<ReturnType<typeof import("express")>> | undefined;

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const { createApp } = await import("../dist/api.js");
    const app = createApp();
    app(req, res);
  } catch (error) {
    console.error("[API] Serverless application startup failed", error);
    res.statusCode = 500;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "API_STARTUP_FAILED" }));
  }
}
