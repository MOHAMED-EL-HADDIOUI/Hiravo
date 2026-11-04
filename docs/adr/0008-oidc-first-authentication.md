# ADR-0008: OIDC-First Authentication and Enterprise IAM

## Status
Accepted

## Context
Enterprise customers require Single Sign-On (SAML 2.0 / OIDC) compatible with identity providers like Okta, Azure AD / Entra ID, Google Workspace, and Keycloak. Mid-market customers also need email/password with Multi-Factor Authentication (TOTP) and passwordless magic links. Candidates require frictionless application without forced account creation, with an optional magic link portal to view their status.

## Decision
We decouple **Authentication (Identity Verification)** from **Authorization & Session State**:
1. **Identity Layer**: Support OIDC Authorization Code Flow with PKCE for enterprise SSO and local Argon2id credentials for email/password. Keycloak or any compliant OIDC provider can act as the external IdP.
2. **Session & Token Management**: Hiravo issues its own short-lived access JWTs (15 min) and rotating refresh tokens (30 days) stored in the `sessions` table.
3. **MFA Enforcement**: Built-in TOTP RFC 6238 support with encrypted secrets.
4. **Candidate Access**: Candidates apply anonymously; candidate tracking uses signed, time-limited magic links without forcing password creation.
5. **RBAC**: Handled strictly within Hiravo via tenant `memberships` and permissions matrix.

## Consequences
- **Positive**: Enterprise-ready SSO without vendor lock-in; full control over session revocation; clean separation of candidate and employee credential pools.
- **Negative**: The application must maintain its own token refresh and session revocation tables.
