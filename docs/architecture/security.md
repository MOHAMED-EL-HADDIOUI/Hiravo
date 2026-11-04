# Hiravo — Security, Privacy & Compliance Architecture

> Phase 0 Architectural Contract: Security controls, OWASP Top 10 mitigations, GDPR compliance, SOC 2 alignment, and encryption standards.

---

## 1. Threat Model & OWASP Top 10 Mitigations

| Vulnerability | Threat Scenario | Hiravo Technical Control |
|---|---|---|
| **A01: Broken Access Control** | User accesses candidates or jobs belonging to another tenant or unauthorized role. | 1. Kernel-level PostgreSQL RLS (`FORCE ROW LEVEL SECURITY`).<br/>2. `@RequirePermissions()` guards on every API endpoint.<br/>3. Zod-validated UUIDs to prevent IDOR attacks. |
| **A02: Cryptographic Failures** | Compromised credentials or token interception. | 1. Argon2id for password hashing.<br/>2. AES-256-GCM for sensitive fields (MFA secrets, API keys at rest).<br/>3. TLS 1.3 in transit.<br/>4. Short-lived (15 min) JWTs + rotating refresh tokens. |
| **A03: Injection** | SQL injection in search queries or filters. | 1. Drizzle ORM parameterized SQL exclusively; zero string concatenation.<br/>2. Sanitized HTML via DOMPurify for rich-text job descriptions. |
| **A04: Insecure Design** | Unlimited public resume uploads exhausting storage. | 1. Presigned S3 uploads with strict `Content-Length-Range` (max 10 MB).<br/>2. Magic byte file type verification.<br/>3. ClamAV virus scanning in background worker before parsing. |
| **A05: Security Misconfiguration** | Leaked stack traces or unauthenticated debug endpoints. | 1. NestJS global ExceptionFilter formats all errors to RFC 7807; stack traces stripped in production.<br/>2. Helmet HTTP security headers (CSP, HSTS, X-Content-Type-Options). |
| **A06: Vulnerable Dependencies** | Vulnerabilities in npm packages. | 1. Dependabot automated vulnerability scanning.<br/>2. `npm audit --audit-level=high` gated in CI. |
| **A07: Identification & Auth** | Brute-force attacks against staff login or candidate magic links. | 1. Redis sliding-window rate limiting (5 attempts/minute).<br/>2. MFA (TOTP) enforcement for administrative roles. |
| **A08: Software & Data Integrity** | Webhook spoofing or tampered payloads. | 1. Outbound webhooks signed with HMAC-SHA256 headers (`X-Hiravo-Signature`).<br/>2. Inbound webhooks (Stripe) require cryptographic signature validation. |
| **A09: Logging & Monitoring** | Untracked data tampering or exfiltration. | 1. Immutable `audit_logs` table with denied UPDATE/DELETE RLS policy.<br/>2. Redaction of PII/passwords in structured Pino logs. |
| **A10: SSRF** | Attacker inputs malicious webhook URLs targeting internal services. | 1. Webhook dispatcher rejects localhost, RFC 1918 private IPs, and cloud metadata endpoints (`169.254.169.254`). |

---

## 2. GDPR Compliance by Design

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

## 3. SOC 2 Type II Alignment

- **Immutable Audit Trail**: State changes (user role promotions, job status changes, offer releases, candidate deletions) are written to `audit_logs` with actor ID, IP address, user agent, and timestamp.
- **Least Privilege Access**: Role-Based Access Control (RBAC) separates duties (Interviewer cannot see salary or offers; Recruiter cannot edit billing or SSO settings).
- **Encryption at Rest**: PostgreSQL tablespaces encrypted via AWS KMS / LUKS. S3 buckets encrypted with SSE-KMS.
