# Lokli online payment gateway readiness audit

Date: 2026-12-11
Environment inspected: `lokli-dev` (read-only)
Status: **foundation present; end-to-end online collection not implemented / not enabled**

## Executive finding

Lokli customer checkout currently submits `p_payment_method: "cod"` to `place_lokli_checkout_v2`. The checkout UI explicitly states that online payment is not enabled. The architecture note for Phase 8B also says checkout leaves payment status pending and does not collect money or claim payment success.

A provider-neutral data foundation exists:
- `public.online_payment_intents`
- `public.payment_gateway_webhook_events`
- Edge Function `supabase/functions/lokli-payment-webhook/index.ts`

However, repository search and read-only live database inspection did not identify an intent creation/capture/reconciliation RPC or webhook event processor. The current webhook function verifies a provider signature and inserts an inbox event with `processing_status='received'`, then returns HTTP 202. It does not associate the event with an intent, validate amount/currency/order/customer against a provider payment, transition an intent, post payment to the order ledger, or mark the event processed.

The development database returned no rows in either payment intent or webhook event table at audit time. No live payment, provider credential, webhook replay, or data mutation was attempted.

## Confirmed controls already present

### Online payment intent table
- Provider allowlist: Razorpay and Cashfree.
- INR currency constraint and positive integer-paise amount.
- Status vocabulary: created, pending, authorized, captured, failed, cancelled, expired, refunded.
- Unique customer/idempotency key.
- Unique provider/order ID and provider/payment ID.
- Authenticated customers can SELECT only their own intents; they have no direct write grants.
- Service role has server-side write privileges.

### Webhook inbox
- Unique provider + provider event ID.
- Payload SHA-256 format constraint.
- Signature verification flag.
- Processing state vocabulary: received, processed, ignored, failed.
- Authenticated and anonymous client roles have no table privileges; service role is the intended server-side writer.

### Current webhook edge handler
- Accepts POST only and limits payload to 1 MiB.
- Verifies Razorpay HMAC-SHA256 over raw request bytes.
- Verifies Cashfree HMAC-SHA256 over timestamp + raw body.
- Rejects missing/invalid signatures and persists a payload digest.
- Deduplicates on unique provider/event ID.

## Gaps / unresolved risks

1. **No payment state processor:** signed events are only recorded as received. No verified event-to-intent matching or payment-ledger posting is implemented.
2. **No checkout integration:** customer checkout is COD-only; no server-side intent creation, provider order creation, client confirmation, or status polling.
3. **Event-ID collision behavior:** on unique violation, handler returns `duplicate: true` without comparing the stored payload digest/event type against the incoming event. A reused event ID with a different signed payload is not distinguished from an exact retry.
4. **Cashfree freshness:** timestamp participates in the HMAC input, but handler does not enforce a maximum accepted timestamp age. Replay protection beyond event-ID uniqueness needs a defined policy.
5. **Webhook deployment config:** repository does not contain `supabase/config.toml`; deployed Edge Function JWT-verification setting was not available in this audit. Verify provider webhook can reach the endpoint without user JWT while retaining provider signature verification.
6. **Out-of-order events:** no monotonic state transition policy or provider-side payment status verification exists in the handler.
7. **Amount and currency binding:** no handler currently checks provider amount/currency against intent amount/currency and checkout-group total.
8. **Refund reconciliation:** no online provider refund initiation, refund webhook matching, partial-refund ledger posting or provider reconciliation worker found.
9. **Operational recovery:** no retry worker, dead-letter/reprocessing workflow, alerting, or reconciliation report for received/failed webhook events found.

## Required design before enabling online payments

### A. Server-side intent lifecycle
1. Customer requests an intent using authenticated identity and a stable idempotency key.
2. Server derives checkout group/customer/amount from trusted database records; never trusts browser totals.
3. Server creates provider order using server-held secret, records provider order ID, amount and currency, and returns only provider-safe checkout parameters.
4. Client confirms payment with provider SDK, but client callback alone never marks an order paid.
5. Server verifies provider signature/confirmation and reconciles the provider payment ID to the same intent.

### B. Webhook inbox processing
1. Verify raw-body signature before persisting.
2. Validate timestamp freshness where provider protocol supports it.
3. Persist event id, event type, payload digest and verified status atomically.
4. On duplicate provider/event ID, compare digest and event type; exact match is idempotent success, mismatch is a security/operational alert and not silently treated as the same event.
5. Process inbox asynchronously or transactionally through a server-only worker/RPC.
6. Lock the payment intent and enforce a documented state machine; late/duplicate events cannot downgrade captured/refunded states.
7. Verify provider payment ID, order ID, amount, currency, merchant account and checkout group before ledger posting.
8. Post payment exactly once to an order-level payment ledger; reconcile multi-store child orders and multi-invoice POS allocation without mislabelling a tax invoice.
9. Persist provider event as processed/ignored/failed with reason and processed timestamp; retry safely.

### C. Refund and reconciliation
- Refund request must be bound to original captured payment, available refundable amount, original provider and idempotency key.
- Partial and full refunds must reconcile provider-side refund IDs/events to immutable local refund ledger rows.
- Payment refunds must remain separate from physical product returns/restock.
- Add daily provider-vs-Lokli reconciliation and exception queue.

### D. Security / operations
- Keep provider secrets server-side only; never expose them to Vite/browser variables.
- Verify Edge Function deployment/JWT settings explicitly.
- Use least-privilege service role only inside server-side function.
- Add rate/size limits, redacted structured logs, alerts, retry/backoff and replay tooling.
- Test forged signature, exact duplicate, same event ID/different payload, stale timestamp, out-of-order events, amount/currency mismatch, wrong intent, partial/full refund and worker retry.

## Acceptance gates

Online payments must remain disabled until all are true:
- Server-side intent create and provider order creation work in isolated staging.
- Client confirmation is not trusted as final payment success.
- Verified webhook processing transitions intents and posts payment exactly once.
- Event duplicate/collision, stale, out-of-order and amount mismatch tests pass.
- Multi-store checkout group totals reconcile to child orders and POS invoices.
- Partial/full refunds reconcile to provider and local ledger.
- Staging E2E tests pass for Razorpay and/or Cashfree sandbox.
- Provider secrets, webhook config, monitoring and operational recovery are verified.
- Owner approves production credentials and activation separately.

## Audit boundaries
Read-only code/database inspection only. No payment provider credentials were read, no gateway API calls were made, no test or real payment was initiated, no webhook was replayed, no live migration or data mutation was performed.
