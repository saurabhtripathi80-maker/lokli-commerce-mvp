import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const equal = (a: Uint8Array, b: Uint8Array) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
};
async function hmac(secret: string, message: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
}
async function sha256(value: Uint8Array) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", value)));
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > 1_048_576) return json({ error: "Webhook payload too large" }, 413);
  const raw = new Uint8Array(await req.arrayBuffer());
  if (raw.length === 0 || raw.length > 1_048_576) return json({ error: "Invalid webhook payload size" }, 413);

  const razorpaySignature = req.headers.get("x-razorpay-signature");
  const cashfreeSignature = req.headers.get("x-webhook-signature");
  const cashfreeTimestamp = req.headers.get("x-webhook-timestamp");
  let provider: "razorpay" | "cashfree";
  let verified = false;
  let providerEventId = "";
  if (razorpaySignature) {
    provider = "razorpay";
    const secret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");
    if (!secret) return json({ error: "Razorpay webhook is not configured" }, 503);
    if (!/^[0-9a-f]{64}$/i.test(razorpaySignature)) return json({ error: "Invalid signature format" }, 401);
    const expected = await hmac(secret, raw);
    const received = new Uint8Array(razorpaySignature.match(/.{2}/g)!.map(x => parseInt(x, 16)));
    verified = equal(expected, received);
    providerEventId = req.headers.get("x-razorpay-event-id") || await sha256(raw);
  } else if (cashfreeSignature && cashfreeTimestamp) {
    provider = "cashfree";
    const secret = Deno.env.get("CASHFREE_WEBHOOK_SECRET");
    if (!secret) return json({ error: "Cashfree webhook is not configured" }, 503);
    const message = new TextEncoder().encode(cashfreeTimestamp + new TextDecoder().decode(raw));
    const expected = await hmac(secret, message);
    let received: Uint8Array;
    try { received = Uint8Array.from(atob(cashfreeSignature), c => c.charCodeAt(0)); }
    catch { return json({ error: "Invalid signature encoding" }, 401); }
    verified = equal(expected, received);
    providerEventId = req.headers.get("x-idempotency-key") || await sha256(raw);
  } else {
    return json({ error: "Recognized payment gateway signature headers are required" }, 400);
  }
  if (!verified) return json({ error: "Webhook signature verification failed" }, 401);

  let payload: Record<string, unknown>;
  try { payload = JSON.parse(new TextDecoder().decode(raw)); }
  catch { return json({ error: "Invalid JSON payload" }, 400); }
  const eventType = String(payload.event || payload.type || "unknown").slice(0, 120);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Server-side Supabase credentials are not configured" }, 503);
  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await supabase.from("payment_gateway_webhook_events").insert({
    provider, provider_event_id: providerEventId, event_type: eventType,
    payload_sha256: await sha256(raw), signature_verified: true, processing_status: "received"
  });
  if (error?.code === "23505") return json({ received: true, duplicate: true });
  if (error) return json({ error: "Verified webhook could not be persisted" }, 500);
  return json({ received: true, provider, event_type: eventType }, 202);
});
