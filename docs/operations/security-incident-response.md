# Hiravo ATS — Security Incident Response Plan

## 1. Scope & Purpose
This document establishes standardized operational procedures for detecting, containing, investigating, and mitigating security incidents across the Hiravo multi-tenant SaaS platform.

---

## 2. Incident Classification & Response Protocols

### A. Tenant Isolation Compromise (Cross-Tenant Leakage)
- **Indicators**: Unintended records returned in API responses, RLS policy bypass alerts, audit anomalies.
- **Immediate Containment**:
  1. Revoke active JWT session tokens of offending identity.
  2. Suspend tenant via Super-Admin console (`PATCH /api/v1/super-admin/tenants/:id/status`).
  3. Validate active connection pool settings (`set_config('app.tenant_id')`).

### B. Credential Compromise / Account Takeover
- **Indicators**: Concurrent logins from disparate geo-locations, repeated failed MFA challenges.
- **Immediate Containment**:
  1. Invalidate all active sessions for compromised user in `sessions` table.
  2. Force password reset and re-enrollment of TOTP MFA.

### C. Malicious File Upload (Malware / Exploit Injection)
- **Indicators**: ClamAV / Virus Scanner detection in MinIO storage queue.
- **Containment**:
  1. Attachment virus scan status marked as `infected`.
  2. Physical file quarantined and purged from MinIO bucket.
  3. Parsing pipeline denied automatically by fail-closed guard.

### D. Webhook SSRF Exploitation Attempt
- **Indicators**: Webhook endpoint registrations targeting internal IP space (`10.*`, `192.168.*`, `169.254.169.254`).
- **Containment**:
  1. URL rejected immediately by `ssrf.validator.ts`.
  2. Security audit event logged under `security.ssrf_blocked`.

---

## 3. Post-Incident Review & Regulatory Notification
- **GDPR Article 33/34 Compliance**: Data breach notifications delivered to supervisory authority within 72 hours where candidate PII is affected.
- **Root Cause Analysis (RCA)**: Post-mortem generated within 5 business days detailing timeline, impact, and remediation tasks.
