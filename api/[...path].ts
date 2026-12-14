import { createApp } from "../server/_core/app.js";

// Vercel owns the HTTP listener. Export only the Express request handler.
const app = createApp();

export default app;
