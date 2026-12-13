import express from "express";
import { createApp } from "./server/_core/app";

// Keep a conventional Express entrypoint at the repository root so Vercel's
// Express framework detector can identify the application. The shared app
// owns the actual routes, middleware, authentication and tRPC configuration.
const app = express();
app.use(createApp());

export default app;
