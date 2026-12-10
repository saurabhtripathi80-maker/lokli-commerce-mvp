# Phase 10A — Supabase Auth Identity Verification Endpoint

## Deployment

- Function: `lokli-auth-context`
- Supabase project: `lokli-dev` (`bfjbotflpnpaxqdobjwv`)
- Status: deployed ACTIVE, version 1
- Gateway JWT verification: enabled (`verify_jwt=true`)
- Function URL: `https://bfjbotflpnpaxqdobjwv.supabase.co/functions/v1/lokli-auth-context`

## Behaviour

- Accepts GET only (OPTIONS for CORS preflight).
- Requires an Authorization Bearer token.
- Supabase Edge gateway verifies the JWT before function execution.
- Function calls `auth.getUser()` with the caller's JWT to validate the current user.
- Looks up only the caller's own `profiles.id` through the caller-scoped Supabase client and existing RLS.
- Returns only the authenticated UUID, email, and whether the profile exists.
- Does not use a service-role key, accept a caller-supplied user ID, or expose profile role/authorization claims.

## Limitations

- This is an identity-verification endpoint, not the completed browser login or tRPC bridge.
- No signup/login UI has been connected.
- No test user/session exists yet, so successful authenticated request and negative-token HTTP tests remain pending.
- Keep Manus OAuth as the current app login until the browser SDK and application runtime bridge are completed and tested.

## Security

- JWT verification is enabled at the Edge gateway.
- User identity is derived from the verified session, never from request body or query parameters.
- Profile lookup remains under caller JWT and RLS.
- CORS is permissive because the endpoint returns no data without a valid user JWT; tighten origins when the final production domain policy is set.
