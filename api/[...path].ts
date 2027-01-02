import type { IncomingMessage, ServerResponse } from "node:http";

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const { createApp } = await import("../server/_core/app");
    createApp()(req, res);
  } catch (error) {
    const diagnostic = error instanceof Error
      ? { name: error.name, message: error.message, stack: error.stack }
      : { message: String(error) };
    console.error("[API] Serverless application startup failed", diagnostic);
    res.statusCode = 500;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "API_STARTUP_FAILED", diagnostic }));
  }
}
