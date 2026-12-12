import { createApp } from "./server/_core/app";

// Vercel's Express framework expects a conventional root-level app entrypoint.
// The same Express application is also exposed through api/[...path].ts for
// the Vite-based preview project.
const app = createApp();

export default app;
