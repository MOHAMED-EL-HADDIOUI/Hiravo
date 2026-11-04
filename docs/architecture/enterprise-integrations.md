# Hiravo ATS — Enterprise Integrations Architecture

## 1. Enterprise Identity Federation (OIDC & SAML 2.0)
- **OIDC with PKCE (S256)**: Implements Authorization Code Flow with dynamic state and code challenge verification, eliminating authorization code interception attacks.
- **SAML 2.0 Service Provider**: Generates SP Metadata XML, validates identity provider signed assertions, checks expiry, and enforces tenant domain restrictions.
- **Account Linking Safety**: Enforces domain matching against `sso_providers.allowed_domains`; prevents account hijacking via arbitrary email matching.

---

## 2. SCIM 2.0 Provisioning (RFC 7644)
- Dedicated `/scim/v2/Users` and `/scim/v2/Groups` REST API.
- Authenticated via tenant-scoped bearer tokens hashed with SHA256 in `scim_tokens`.
- **Safe Deprovisioning**: Deactivation sets `memberships.is_active = false` immediately preventing login, while preserving immutable candidate history, audit trails, and interview evaluations.

---

## 3. Developer Platform & OAuth 2.0
- OAuth 2.0 Client Credentials token exchange for machine-to-machine integrations.
- Hashed API keys (`hrv_live_...`) with fine-grained scopes (`jobs:read`, `candidates:read`, `webhooks:manage`).

---

## 4. Webhook Engine & SSRF Guard
- Asynchronous event notifications dispatched via BullMQ with HMAC-SHA256 timestamped signatures (`Hiravo-Signature: t=...,v1=...`).
- Constant-time signature comparison to defeat timing attacks.
- Strict SSRF protection: blocks loopback, link-local, RFC 1918 private IP ranges, and AWS/GCP metadata endpoints (`169.254.169.254`).
