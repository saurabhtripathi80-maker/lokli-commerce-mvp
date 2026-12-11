import { createApp } from "./server/_core/app";

// Vercel's Express runtime requires a default-exported app; do not call listen().
const app = createApp({ serveFrontend: true });

export default app;
