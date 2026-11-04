# HIRAVO ATS — PHASE 7 ENGINEERING REPORT
## Enterprise Integrations, Identity Federation & Developer Platform

**Release Date:** November 4, 2026  
**Status:** Complete & Fully Verified  
**Milestone:** Phase 7 Implementation  

---

### 1. Executive Summary
Phase 7 establishes enterprise IT interoperability for Hiravo ATS. The platform now supports enterprise identity federation via OpenID Connect (OIDC) with S256 PKCE and SAML 2.0, automated employee provisioning via SCIM 2.0 (RFC 7644), an external integration framework for HRIS/Calendar/E-Signature/Email, and a versioned public developer platform with scoped API keys and tamper-proof webhooks.

All tenant-owned integration entities enforce PostgreSQL 17 `FORCE ROW LEVEL SECURITY`.

---

### 2. Delivered Capabilities & Workstreams

#### A. Enterprise SSO & Identity Federation
- **OIDC PKCE Protocol**: Dynamic authorization URL generation with SHA256 code challenge, state validation, and token exchange.
- **SAML 2.0 Service Provider**: SP metadata XML endpoint (`/api/v1/sso/saml/:tenantId/metadata`), ACS assertion consumption, expiry verification, and allowed domain restrictions.
- **Safe Account Provisioning**: Connects enterprise identities without naive email matching, automatically issuing tenant-scoped JWT tokens.

#### B. SCIM 2.0 User Provisioning Interface
- Standards-compliant endpoints: `/scim/v2/Users`, `/scim/v2/Users/:id`, and `/scim/v2/ServiceProviderConfig`.
- Bearer token authentication validated via `scim_tokens`.
- Automated employee onboarding and deactivation: deactivation revokes membership access immediately while permanently retaining candidate interview notes, evaluations, and hiring history.

#### C. Developer Platform & OAuth 2.0
- OAuth 2.0 Client Credentials token exchange (`POST /api/v1/developer/oauth/token`).
- Scoped API Keys (`hrv_live_...`) hashed with SHA256 in `api_keys`.
- Developer endpoints enforcing scope authorization (`jobs:read`, `candidates:read`, `webhooks:manage`).

#### D. Webhook Subscriptions & SSRF Protection
- Event dispatch engine supporting 17 core recruitment event types.
- HMAC-SHA256 timestamped signatures with constant-time verification.
- Comprehensive SSRF validation: strictly blocks loopback, private IPv4 subnets (RFC 1918), and cloud metadata endpoints (`169.254.169.254`).

#### E. External Integrations Framework
- Connectors for Google Calendar, Outlook Calendar, BambooHR, DocuSign, and SMTP.
- AES-256-GCM authenticated credential encryption at rest.
- Synchronization cycles with execution logs in `integration_sync_logs`.

---

### 3. Database Schema & RLS Policies
- `sso_providers`: FORCE RLS enabled.
- `scim_tokens`: FORCE RLS enabled.
- `api_clients`: FORCE RLS enabled.
- `api_keys`: FORCE RLS enabled.
- `webhook_endpoints`: FORCE RLS enabled.
- `webhook_deliveries`: FORCE RLS enabled.
- `integration_connections`: FORCE RLS enabled.
- `integration_sync_logs`: FORCE RLS enabled.
