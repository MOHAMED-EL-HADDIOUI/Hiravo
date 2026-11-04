# Hiravo ATS — Automated Tenant Provisioning Architecture

## 1. Customer Onboarding Pipeline

```
  [ Customer Signup: POST /api/v1/auth/register-company ]
                            │
                            ▼
     [ 1. Subdomain Availability & Conflict Check ]
                            │
                            ▼
         [ 2. Tenant Entity Creation (tenants) ]
                            │
                            ▼
    [ 3. Initial Administrator Creation (Argon2 Hash) ]
                            │
                            ▼
  [ 4. Tenant Membership Provisioning (company_admin) ]
                            │
                            ▼
     [ 5. Free Trial Subscription Activation (14 Days) ]
                            │
                            ▼
    [ 6. Default Department & Pipeline Stages Seeding ]
                            │
                            ▼
    [ 7. Audit Logging & Provisioning State Tracking ]
                            │
                            ▼
    [ 8. Instant JWT Token Issuance & Auto-Login ]
```

---

## 2. Idempotency & Failure Compensation
- Unique index on `tenants.slug` prevents race-condition duplicate provisioning.
- Step-by-step progress recorded in `tenant_provisioning_logs`.
- Atomic transaction rollbacks guarantee no orphaned user records upon signup failure.
