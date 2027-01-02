import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "../server/_core/app";

/**
 * Static import lets Vercel trace and bundle the TypeScript server dependency
 * into the serverless function. A runtime dynamic import leaves the source
 * outside the deployed function bundle.
 */
const app = createApp();

export default function handler(
  req: IncomingMessage,
  res: ServerResponse,
): void {
  app(req, res);
}
