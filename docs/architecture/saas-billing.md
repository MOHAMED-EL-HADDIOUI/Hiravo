# Hiravo ATS — SaaS Commercialization & Subscription Billing Architecture

## 1. Product Catalog & Tier Matrix

| Plan Tier | Monthly Price | Annual Price | Active Jobs | Seats | AI Operations | Enterprise Features |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Starter** | $99/mo | $990/yr | 5 | 5 | 200/mo | Standard tracking |
| **Professional** | $249/mo | $2,490/yr | 20 | 15 | 1,000/mo | Webhooks, Developer API, Custom Domain |
| **Enterprise** | $799/mo | $7,990/yr | Unlimited | Unlimited | 10,000/mo | SSO/SAML, SCIM 2.0, Dedicated Support |

---

## 2. Server-Side Entitlements Engine
- Hard quota enforcement on candidate creation, job publishing, and AI operations.
- Direct API calls validate active subscription state (`active` or `trialing`) and remaining quota balance.
- Fails closed with RFC 9457 compliant exceptions when quotas are exceeded.

---

## 3. Usage Metering Ledger
- Authoritative event-driven recording into `usage_records`.
- Unique constraint `(tenant_id, idempotency_key)` guarantees exactly-once billing ingestion.
- Billing periods normalized to UTC calendar months (`YYYY-MM`).

---

## 4. Payment Provider Integration & Delinquency Handling
- Provider-independent abstraction supporting Stripe checkout sessions and billing portal.
- Authenticated webhooks update subscription state idempotently.
- Payment failures transition subscription to `past_due` with grace periods; customer data is strictly preserved.
