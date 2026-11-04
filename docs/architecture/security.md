# Hiravo — Security, Privacy & Compliance Architecture

> Phase 0/1 Architectural Contract: Security controls, OWASP Top 10 mitigations, GDPR compliance, SOC 2 alignment, and encryption standards.

---

## 1. Authentication & Identity Architecture (Separation of Concerns)

Hiravo cleanly separates the Identity Provider (IdP) layer from the Session and Authorization layer:

```mermaid
flowchart TD
    subgraph Identity["Identity Layer (Who are you?)"]
        OIDC["Enterprise OIDC / SAML<br/>(Keycloak, Okta, Azure AD)"]
        CRED["Local Credentials<br/>(Argon2id Email + Password)"]
        MFA["TOTP MFA Engine<br/>(RFC 6238 Authenticator App)"]
    end

    subgraph AuthZ["Hiravo Session & AuthZ Layer (What can you do?)"]
        MEMBERSHIP["Tenant Membership Verification<br/>(Role: Admin, Recruiter, HM, Interviewer)"]
        SESSION_DB[("Tenant Sessions Table<br/>(Rotating Refresh Tokens)")]
        JWT["Tenant-Scoped Access JWT<br/>(15-min TTL, Claims: sub, tenant_id, role, perms)"]
    end

    OIDC -->|Verified Email/Sub| MEMBERSHIP
    CRED -->|Password Validated| MFA
    MFA -->|TOTP Validated| MEMBERSHIP

    MEMBERSHIP --> SESSION_DB
    SESSION_DB --> JWT
```

### Division of Responsibilities
1. **OIDC / SAML IdP**:
   - Primary role: Enterprise identity verification.
   - IdP handles corporate single sign-on (SSO), company-wide password policies, and enterprise hardware security keys.
   - IdP returns verified email and identity subject to Hiravo.
2. **Local Credentials & TOTP MFA**:
   - For non-SSO users: Email + password hashed using Argon2id (`m=19456, t=2, p=1`).
   - TOTP MFA (RFC 6238): 6-digit time-based one-time password generated via standard authenticator apps (Google Authenticator, 1Password, Authy). Secrets encrypted at rest using AES-256-GCM.
3. **Hiravo Sessions Table (`sessions`)**:
   - Persists active login sessions per `(user_id, tenant_id)`.
   - Stores sha256 hash of rotating refresh tokens (30-day TTL).
   - Allows instant session revocation (e.g. employee offboarding, security incident, password reset).
4. **Tenant-Scoped Access JWTs**:
   - Short-lived (15-minute TTL) bearer tokens signed with HS256/RS256.
   - Contains immutable claims: `sub`, `tenant_id`, `role`, and computed `permissions` array.
   - Stateless validation at the API edge; verified without database round-trip for high-throughput endpoints.

---

## 2. Threat Model & OWASP Top 10 Mitigations

| Vulnerability | Threat Scenario | Hiravo Technical Control |
|---|---|---|
| **A01: Broken Access Control** | User accesses candidates or jobs belonging to another tenant or unauthorized role. | 1. Kernel-level PostgreSQL RLS (`FORCE ROW LEVEL SECURITY`).<br/>2. `@RequirePermissions()` guards on every API endpoint.<br/>3. Zod-validated UUIDs to prevent IDOR attacks. |
| **A02: Cryptographic Failures** | Compromised credentials or token interception. | 1. Argon2id for password hashing.<br/>2. AES-256-GCM for sensitive fields (MFA secrets, API keys at rest).<br/>3. TLS 1.3 in transit.<br/>4. Short-lived (15 min) JWTs + rotating refresh tokens. |
| **A03: Injection** | SQL injection in search queries or filters. | 1. Drizzle ORM parameterized SQL exclusively; zero string concatenation.<br/>2. Sanitized HTML via DOMPurify for rich-text job descriptions. |
| **A04: Insecure Design** | Unlimited public resume uploads exhausting storage. | 1. Presigned S3 uploads with strict `Content-Length-Range` (max 10 MB).<br/>2. Magic byte file type verification.<br/>3. ClamAV virus scanning in background worker before parsing. |
| **A05: Security Misconfiguration** | Leaked stack traces or unauthenticated debug endpoints. | 1. NestJS global ExceptionFilter formats all errors to RFC 9457; stack traces stripped in production.<br/>2. Helmet HTTP security headers (CSP, HSTS, X-Content-Type-Options). |
| **A06: Vulnerable Dependencies** | Vulnerabilities in npm packages. | 1. Dependabot automated vulnerability scanning.<br/>2. `npm audit --audit-level=high` gated in CI. |
| **A07: Identification & Auth** | Brute-force attacks against staff login or candidate magic links. | 1. Redis sliding-window rate limiting (5 attempts/minute).<br/>2. MFA (TOTP) enforcement for administrative roles. |
| **A08: Software & Data Integrity** | Webhook spoofing or tampered payloads. | 1. Outbound webhooks signed with HMAC-SHA256 headers (`X-Hiravo-Signature`).<br/>2. Inbound webhooks (Stripe) require cryptographic signature validation. |
| **A09: Logging & Monitoring** | Untracked data tampering or exfiltration. | 1. Immutable `audit_logs` table with denied UPDATE/DELETE RLS policy.<br/>2. Redaction of PII/passwords in structured Pino logs. |
| **A10: SSRF** | Attacker inputs malicious webhook URLs targeting internal services. | 1. Webhook dispatcher rejects localhost, RFC 1918 private IPs, and cloud metadata endpoints (`169.254.169.254`). |

---

## 3. GDPR Compliance by Design

1. **Right to Erasure (Article 17)**:
   - Dedicated GDPR endpoint: `POST /api/v1/candidates/:id/gdpr-erasure`.
   - Hard-deletes or cryptographically scrambles candidate PII (`first_name`, `last_name`, `email`, `phone`, `parsed_resume`).
   - Automatically issues S3 `DeleteObject` command for resume and file attachments.
   - Preserves anonymized application telemetry for historical hiring conversion metrics.
2. **Right to Data Portability (Article 20)**:
   - Export endpoint: `POST /api/v1/candidates/:id/gdpr-export`.
   - Generates machine-readable JSON containing all candidate data, applications, notes, and file download links.
3. **Data Retention Policies**:
   - Automated BullMQ cron checks tenant settings for `retention_months` (e.g. 12 or 24 months).
   - Inactive rejected candidates older than the retention threshold are flagged or scheduled for automated redaction.

---

## 4. SOC 2 Type II Alignment

- **Immutable Audit Trail**: State changes (user role promotions, job status changes, offer releases, candidate deletions) are written to `audit_logs` with actor ID, IP address, user agent, and timestamp.
- **Least Privilege Access**: Role-Based Access Control (RBAC) separates duties (Interviewer cannot see salary or offers; Recruiter cannot edit billing or SSO settings).
- **Encryption at Rest**: PostgreSQL tablespaces encrypted via AWS KMS / LUKS. S3 buckets encrypted with SSE-KMS.
