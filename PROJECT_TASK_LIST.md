# astropro — Production Launch Task List

> **Project:** Consultancy Platform (astropro)  
> **Target Launch:** TBD  
> **Current Status:** ~85% complete — Critical infrastructure done, admin UI & operational hardening remaining  
> **Format:** Phase → Epic → Task (with priority, estimate, dependencies)

---

## 📋 **Phase 0: Launch Blockers (Week 1)**
*Must complete before any staging deployment*

| ID | Epic | Task | Priority | Estimate | Dependencies | Assignee | Status |
|----|------|------|----------|----------|--------------|----------|--------|
| P0-1 | OAuth E2E Validation | Test Google OAuth flow end-to-end in staging (redirect URIs, cookie handoff, account linking, error cases) | 🔴 Critical | 0.5 day | Staging env, Google Cloud Console config | Backend | ⬜ Todo |
| P0-2 | Payment Webhook Idempotency | Add idempotency keys + duplicate event guards to Stripe, Razorpay, PayPal webhook handlers | 🔴 Critical | 0.5 day | Payment webhook endpoints exist | Backend | ⬜ Todo |
| P0-3 | Worker Health Check | Add healthcheck to `worker` service in `docker-compose.prod.yml` (HTTP endpoint or TCP check) | 🔴 Critical | 0.1 day | Worker service runs | DevOps | ⬜ Todo |
| P0-4 | Global Error Boundary | Wrap Next.js app with Sentry ErrorBoundary; add user feedback dialog for production errors | 🔴 Critical | 0.5 day | Sentry DSN configured | Frontend | ⬜ Todo |
| P0-5 | Rate Limit Alerting | Add basic alerting (log-based → Slack/PagerDuty) when `@Throttle` limits exceeded | 🔴 Critical | 0.5 day | ThrottlerGuard active | DevOps | ⬜ Todo |

---

## 📋 **Phase 1: Admin MVP & Core Hardening (Week 2)**
*Admin dashboard + payment reliability + document safety*

| ID | Epic | Task | Priority | Estimate | Dependencies | Assignee | Status |
|----|------|------|----------|----------|--------------|----------|--------|
| P1-1 | Admin Dashboard - Layout | Create admin layout with sidebar navigation (Users, Consultants, Appointments, Payments, Reports, Settings, Compliance) | 🟡 High | 1 day | Backend admin endpoints exist | Frontend | ⬜ Todo |
| P1-2 | Admin Dashboard - User Management | Build user list/table with search, filter (role, status), pagination; ban/suspend/impersonate actions | 🟡 High | 1.5 days | P1-1, AdminService.getUsers | Frontend + Backend | ⬜ Todo |
| P1-3 | Admin Dashboard - Consultant Verification | Queue view for pending consultants; approve/reject with notes; KYC document viewer | 🟡 High | 1 day | P1-1, AdminService.getPendingVerifications | Frontend + Backend | ⬜ Todo |
| P1-4 | Admin Dashboard - Payment/Refund Management | Payment list with filters; refund initiation (full/partial); platform fee split display | 🟡 High | 1.5 days | P1-1, PaymentsService.refund | Frontend + Backend | ⬜ Todo |
| P1-5 | Admin Dashboard - Platform Settings | UI for `PlatformSetting` model (key/value JSON, public/private toggle) | 🟡 High | 0.5 day | P1-1 | Frontend + Backend | ⬜ Todo |
| P1-6 | Admin Dashboard - Revenue Analytics | Charts: revenue trend, domain breakdown, appointment volume, consultant earnings (Recharts) | 🟡 High | 1.5 days | P1-1, AdminService.getRevenueBreakdown | Frontend | ⬜ Todo |
| P1-7 | Admin Dashboard - Consultant Payout Management | Payout request list; approve/process/fail actions; bank details display | 🟡 High | 1 day | P1-1, ConsultantPayout model | Frontend + Backend | ⬜ Todo |
| P1-8 | Payment Retry - Stripe | Implement actual Stripe retry logic in `PaymentRetryProcessor.retryStripePayment` (retrieve + confirm PaymentIntent) | 🟡 High | 0.5 day | Stripe SDK installed | Backend | ⬜ Todo |
| P1-9 | Payment Retry - Razorpay | Implement actual Razorpay retry logic in `PaymentRetryProcessor.retryRazorpayPayment` | 🟡 High | 0.5 day | Razorpay SDK installed | Backend | ⬜ Todo |
| P1-10 | Payment Retry - PayPal | Implement actual PayPal retry logic in `PaymentRetryProcessor.retryPayPalPayment` | 🟡 High | 0.5 day | PayPal SDK installed | Backend | ⬜ Todo |
| P1-11 | Document Virus Scan | ClamAV container; every upload is scanned before it is stored (`VirusScannerService`) | 🟡 High | 1 day | ClamAV container or API key | Backend + DevOps | ✅ Done |
| P1-12 | Notification Delivery Tracking | Persist per-channel delivery status in Notification model; add retry logic for failed email/SMS | 🟡 High | 0.5 day | NotificationProcessor exists | Backend | ⬜ Todo |
| P1-13 | Webhook Dead Letter Queue | Add DLQ table + admin UI for failed webhook events (Stripe/Razorpay/PayPal); manual retry button | 🟡 High | 0.5 day | Webhook controllers exist | Backend + Frontend | ⬜ Todo |

---

## 📋 **Phase 2: Operational Readiness (Week 3)**
*Runbooks, testing, capacity, scaling*

| ID | Epic | Task | Priority | Estimate | Dependencies | Assignee | Status |
|----|------|------|----------|----------|--------------|----------|--------|
| P2-1 | Backup Restore Runbook | Document `pg_restore` procedure; test restore in staging; define RTO/RPO targets | 🟡 High | 0.5 day | backup.sh exists | DevOps | ⬜ Todo |
| P2-2 | Secrets Rotation Runbook | Document zero-downtime rotation for: JWT secrets, DB password, Redis password, OAuth credentials, API keys | 🟡 High | 1 day | All secrets in env vars | DevOps + Backend | ⬜ Todo |
| P2-3 | Load Testing | Write k6 scripts for: auth flow, appointment booking, payment intent, consultant search; run against staging | 🟡 High | 1 day | Staging env | DevOps + Backend | ⬜ Todo |
| P2-4 | Capacity Planning Doc | Document max concurrent users, DB pool sizing, Redis memory, worker concurrency based on load test results | 🟡 High | 0.5 day | P2-3 | DevOps | ⬜ Todo |
| P2-5 | WebSocket Scaling Doc | Document Socket.io + Redis adapter horizontal scaling; sticky sessions; worker vs gateway separation | 🟡 High | 1 day | WebsocketsModule exists | Backend + DevOps | ⬜ Todo |
| P2-6 | E2E Test Expansion | Add 10+ real integration tests (Playwright/Cypress): registration, login, booking, payment, consultant dashboard, admin actions | 🟡 High | 2 days | CI pipeline | QA + Frontend | ⬜ Todo |
| P2-7 | Staging Deployment Job | Add GitHub Actions job: deploy to staging on merge to main; run smoke tests | 🟡 High | 0.5 day | CI exists | DevOps | ⬜ Todo |
| P2-8 | Dependency Update Automation | Enable Dependabot/Renovate for backend + frontend; auto-merge patch/minor with passing CI | 🟡 High | 0.5 day | GitHub repo | DevOps | ⬜ Todo |

---

## 📋 **Phase 3: Polish & Compliance (Week 4)**
*User-facing polish, GDPR, analytics*

| ID | Epic | Task | Priority | Estimate | Dependencies | Assignee | Status |
|----|------|------|----------|----------|--------------|----------|--------|
| P3-1 | Consultant Onboarding Polish | Review `/consultant/onboarding` flow: license upload, KYC steps, verification status UI | 🟢 Medium | 1 day | Consultant dashboard exists | Frontend | ⬜ Todo |
| P3-2 | Email Template Preview/Test | Add `/admin/emails/preview` route; render all HBS templates with sample data; test in Litmus/Email on Acid | 🟢 Medium | 0.5 day | Templates exist | Frontend | ⬜ Todo |
| P3-3 | GDPR Data Export | Implement `POST /api/v1/compliance/data-export` (async job → email with download link) | 🟢 Medium | 1 day | Consent, AuditLog models | Backend | ⬜ Todo |
| P3-4 | GDPR Account Deletion | Implement `DELETE /api/v1/compliance/account-deletion` (soft delete + anonymization job) | 🟢 Medium | 1 day | User model, cascade deletes | Backend | ⬜ Todo |
| P3-5 | KYC Viewer in Admin | Admin UI to view/download KYC documents (passport, license) for consultant verification | 🟢 Medium | 0.5 day | P1-3, KycRecord model | Frontend | ⬜ Todo |
| P3-6 | Consultant Calendar Export | Add `.ics` export for appointments; "Add to Google Calendar/Outlook" buttons | 🟢 Medium | 0.5 day | Appointment model | Frontend + Backend | ⬜ Todo |
| P3-7 | Referral Program | Build referral code generation, tracking, rewards (backend + frontend UI in settings) | 🟢 Medium | 1 day | ReferralCode model | Frontend + Backend | ⬜ Todo |
| P3-8 | Analytics Event Instrumentation | Add custom GA4/Sentry events: booking_started, payment_completed, consultant_contacted, chat_message_sent | 🟢 Medium | 1 day | GA4 + Sentry configured | Frontend | ⬜ Todo |
| P3-9 | Search Indexing Job | If Elasticsearch enabled: add cron job to reindex consultants, appointments, documents nightly | 🟢 Medium | 0.5 day | ElasticsearchModule | Backend | ⬜ Todo |

---

## 📋 **Phase 4: Post-Launch / Nice-to-Have (Month 2+)**

| ID | Epic | Task | Priority | Estimate | Dependencies | Assignee | Status |
|----|------|------|----------|----------|--------------|----------|--------|
| P4-1 | Kubernetes Manifests | Create `infrastructure/k8s/`: namespace, deployments, statefulsets, ingress, configmaps, secrets | 🔵 Low | 3 days | Docker images | DevOps | ⬜ Todo |
| P4-2 | Terraform Infrastructure | Create `infrastructure/terraform/`: VPC, RDS, ElastiCache, ECS/EKS, ALB, ACM, Route53 | 🔵 Low | 4 days | Cloud provider account | DevOps | ⬜ Todo |
| P4-3 | GraphQL API | Implement Apollo Server schema from ARCHITECTURE.md; resolvers for appointments, consultants, users | 🔵 Low | 3 days | REST API complete | Backend | ⬜ Todo |
| P4-4 | AI Domain Handlers | Build legal/astrology/medical/education prompt handlers + RAG context injection | 🔵 Low | 2 days | AiModule exists | Backend | ⬜ Todo |
| P4-5 | Subscription Management UI | Frontend for creating/cancelling subscriptions; Stripe Billing Portal integration | 🔵 Low | 1 day | Subscription model | Frontend | ⬜ Todo |
| P4-6 | Multi-Currency Support | Exchange rate service (OpenExchangeRates); consultant payout in local currency; display conversion | 🔵 Low | 2 days | Payment model has currency | Backend + Frontend | ⬜ Todo |
| P4-7 | PWA / Offline Support | Service worker (Workbox), web manifest, offline queue for draft messages/appointments | 🔵 Low | 1 day | Next.js PWA plugin | Frontend | ⬜ Todo |
| P4-8 | i18n / Multi-Language | Implement next-intl: en, es, fr, hi, ar; translate all UI strings | 🔵 Low | 2 days | ARCHITECTURE.md spec | Frontend | ⬜ Todo |
| P4-9 | White-Label Theming | Tenant configuration: logo, colors, custom domain, email templates per platform | 🔵 Low | 3 days | PlatformSetting model | Full Stack | ⬜ Todo |

---

## 📊 **Summary by Role**

| Role | Phase 0 | Phase 1 | Phase 2 | Phase 3 | Phase 4 | Total |
|------|---------|---------|---------|---------|---------|-------|
| **Backend** | 3 tasks (1.6d) | 8 tasks (5.5d) | 2 tasks (1.5d) | 4 tasks (3.5d) | 3 tasks (7d) | **20 tasks (19.1d)** |
| **Frontend** | 1 task (0.5d) | 7 tasks (8.5d) | 1 task (2d) | 5 tasks (4.5d) | 4 tasks (7d) | **18 tasks (22.5d)** |
| **DevOps** | 2 tasks (0.6d) | 1 task (1d) | 6 tasks (5.5d) | 0 tasks | 2 tasks (7d) | **11 tasks (14.1d)** |
| **QA** | 0 | 0 | 1 task (2d) | 0 | 0 | **1 task (2d)** |
| **Full Stack** | 0 | 0 | 0 | 0 | 1 task (3d) | **1 task (3d)** |

---

## 🔗 **Key Dependencies Graph**

```
P0-1, P0-2, P0-3, P0-4, P0-5 (Parallel - Week 1)
    │
    ├──→ P1-1 → P1-2, P1-3, P1-4, P1-5, P1-6, P1-7 (Admin UI chain)
    ├──→ P1-8, P1-9, P1-10 (Payment retries - parallel)
    ├──→ P1-11 (Virus scan)
    ├──→ P1-12 (Notifications)
    └──→ P1-13 (Webhook DLQ)
          │
          ├──→ P2-1 (Backup restore - after P0-3)
          ├──→ P2-2 (Secrets rotation - after P0-3)
          ├──→ P2-3 (Load test - after P1-8/9/10)
          ├──→ P2-5 (WS scaling - after P1)
          ├──→ P2-6 (E2E tests - after P1)
          ├──→ P2-7 (Staging deploy - after P0)
          └──→ P2-8 (Dependabot - independent)
                │
                ├──→ P3-1 to P3-9 (Polish - parallel after P1)
                │
                └──→ P4-1 to P4-9 (Post-launch - after P2)
```

---

## ✅ **Definition of Done per Task**

- [ ] Code implemented + type-checked (`npm run build` passes)
- [ ] Unit tests added/updated (backend: Jest; frontend: Jest/React Testing Library)
- [ ] Manual verification in staging environment
- [ ] Documentation updated (README, ARCHITECTURE.md, or runbook)
- [ ] Code reviewed + merged to `main`
- [ ] CI pipeline passes (typecheck, tests, build, Docker, secret scan)

---

## 🏷️ **Labels for GitHub Issues**

| Label | Meaning |
|-------|---------|
| `phase-0-blocker` | Must complete before staging deploy |
| `phase-1-admin` | Admin dashboard & core hardening |
| `phase-2-ops` | Operational readiness |
| `phase-3-polish` | User-facing polish & compliance |
| `phase-4-future` | Post-launch enhancements |
| `backend` / `frontend` / `devops` | Team ownership |
| `critical` / `high` / `medium` / `low` | Priority |
| `needs-design` | Requires UI/UX design before implementation |
| `needs-research` | Technical spike needed first |

---

*Generated: 2026-12-08*  
*Total Tasks: 51 | Total Estimate: ~60.7 person-days*