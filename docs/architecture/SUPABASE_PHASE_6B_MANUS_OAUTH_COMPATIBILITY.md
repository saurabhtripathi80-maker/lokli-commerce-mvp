# Lokli Phase 6B — Manus OAuth2 & Supabase Auth Compatibility Assessment

**Status:** Documentation/research only. No provider configured, no credentials requested, no login changed.

## Findings from current official provider documentation

### Manus

The current Manus Open App documentation describes a standard OAuth 2.0 Authorization Code flow with PKCE, access-token exchange, refresh-token flow and a stable user identifier returned by `GET /v2/user.me`.

- Authorization URL documented as `https://manus.im/openapi/oauth`.
- Token endpoint documented as `https://api.manus.ai/oauth/token`.
- User identity endpoint documented as `https://api.manus.ai/v2/user.me`.
- `user.me` returns a stable `user_id`; standard OAuth clients receive the stable ID, while name/email/avatar are limited to API-key or trusted-client callers.
- Open App creation and authorization are documented as Team-only. This must be checked against the actual Manus account and current app registration before planning it as the production login route.
- The public docs reviewed describe OAuth 2.0; they do not establish an OIDC discovery document, issuer or JWKS endpoint for Manus.

Official references:
- https://open.manus.im/docs/v2/open-app
- https://open.manus.im/docs/v2/user.me
- https://open.manus.im/docs/v2/authentication

### Supabase

Current Supabase documentation describes two relevant options:

1. Custom OAuth2 provider: manually configure authorization, token and userinfo endpoint URLs. This can support OAuth2 providers that do not publish OIDC discovery.
2. Custom OIDC provider: requires an OIDC issuer discovery document and asymmetric JWT signing/JWKS requirements for the third-party-auth integration.

Supabase also documents identity linking, including automatic same-email linking and manual linking (currently beta). For Lokli's legacy-account migration, automatic email matching must not be used as proof that a legacy Manus account belongs to the same person. The bridge must require a verified session for each identity and server-side checks.

Official references:
- https://supabase.com/docs/guides/auth/custom-oauth-providers
- https://supabase.com/docs/guides/auth/third-party/custom-oidc
- https://supabase.com/docs/guides/auth/auth-identity-linking

## Architecture decision

**Do not assume the existing Manus runtime OAuth flow can be plugged directly into Supabase Auth.**

The current repository's auth flow uses Manus-specific legacy RPC-style paths:
- `/webdev.v1.WebDevAuthPublicService/ExchangeToken`
- `/webdev.v1.WebDevAuthPublicService/GetUserInfo`
- `/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt`

These are not the same endpoints as the currently documented Manus Open App OAuth2 API. No issuer/JWKS contract was established for the current runtime integration.

A future proof-of-concept may evaluate Supabase's manual Custom OAuth2 provider using the documented Manus Open App endpoints, but only if:
- Lokli can register and maintain the required Manus Open App client;
- the provider's authorization/token/userinfo behavior passes a real end-to-end test;
- the stable Manus `user_id` is returned consistently and mapped as the provider subject;
- the account's team-only eligibility and any plan requirements are confirmed;
- no email-based automatic account merge is relied upon;
- the current production login remains available until migration and rollback are tested.

If those conditions are not met, use a staged dual-proof account-linking flow or another supported Supabase Auth provider, with no custom JWT signing shortcut.

## Next validation gates

1. Confirm whether the existing Manus app credentials are for the legacy Manus runtime OAuth or a separately registered Open App. Do not paste secrets into chat.
2. Confirm whether the account can create/authorize an Open App.
3. In a disposable development setup, validate the documented OAuth2 callback/token/userinfo flow without modifying Lokli's live auth provider configuration.
4. Only after a successful test, decide whether to configure Supabase Custom OAuth2 or use a separate account-linking flow.
5. Keep numeric legacy IDs and Manus `openId` intact until all business data has been migrated and reconciled.

## No changes performed

- No Supabase Auth provider was created or enabled.
- No Manus app registration or credentials were changed.
- No OAuth callback, cookie, token or login code was changed.
- No identity rows were linked.
- No production or development user sessions were invalidated.
