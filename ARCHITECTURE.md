# Consultancy Platform - Production Architecture Specification

## Version: 1.0.0
## Date: 2026-04-15
## Status: Implementation-Ready

---

# 1. HIGH-LEVEL ARCHITECTURE DIAGRAM

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT LAYER                                   │
├─────────────────────────────────────────────────────────────────────────────┤
│  Next.js SSR/SSG App (PWA-capable)                                          │
│  ├── Public Pages (SEO-optimized, cached via CDN)                           │
│  ├── User Dashboard (protected routes)                                      │
│  ├── Consultant Dashboard (protected routes)                                │
│  └── Admin Dashboard (protected routes)                                     │
│                                                                             │
│  Technologies: React 19, Next.js 15, TailwindCSS, shadcn/ui,                │
│  React Query (TanStack), Zustand, react-hook-form, Zod,                     │
│  next-intl (i18n), FullCalendar, Tiptap (rich text)                         │
└──────────────────────────────┬──────────────────────────────────────────────┘
                               │ HTTPS / WSS
                               ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           API GATEWAY / EDGE                                  │
├─────────────────────────────────────────────────────────────────────────────┤
│  Next.js API Routes (BFF Pattern) + NestJS Backend                          │
│  ├── Rate Limiting (Redis-backed)                                           │
│  ├── Request Validation (Zod / class-validator)                             │
│  ├── CORS Configuration                                                     │
│  ├── Request ID Tracking (X-Request-ID)                                     │
│  └── Health Check Endpoints                                                 │
└──────────────────────────────┬──────────────────────────────────────────────┘
                               │
            ┌──────────────────┼──────────────────┐
            ▼                  ▼                  ▼
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│   REST API       │ │   GraphQL API    │ │  WebSocket       │
│   (NestJS)       │ │   (Apollo)       │ │  Gateway         │
├──────────────────┤ ├──────────────────┤ ├──────────────────┤
│ Auth Module      │ │ Appointments     │ │ Real-time Chat   │
│ Users Module     │ │ Users            │ │ Notifications    │
│ Consultants      │ │ Consultants      │ │ Live Sessions    │
│ Appointments     │ │ Payments         │ │ Calendar Sync    │
│ Payments         │ │ Documents        │ │                  │
│ Documents        │ │ Analytics        │ │                  │
│ Notifications    │ │                  │ │                  │
│ AI Module        │ │                  │ │                  │
│ Analytics        │ │                  │ │                  │
└────────┬─────────┘ └────────┬─────────┘ └────────┬─────────┘
         │                    │                    │
         └────────────────────┼────────────────────┘
                              ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                          SERVICE LAYER (NestJS)                              │
├─────────────────────────────────────────────────────────────────────────────┤
│  Domain Modules (Domain-Driven Design):                                      │
│  ├── auth/          - JWT, OAuth, refresh tokens, sessions                  │
│  ├── users/         - User profiles, preferences, KYC                       │
│  ├── consultants/   - Consultant profiles, specialties, verification        │
│  ├── appointments/  - Booking, scheduling, timezone handling                │
│  ├── payments/      - Stripe/Razorpay, invoices, subscriptions              │
│  ├── documents/     - File upload, encryption, versioning, sharing          │
│  ├── notifications/ - Email, SMS, push, in-app                               │
│  ├── ai/            - LLM integration, RAG, prompt management               │
│  ├── analytics/     - Reports, metrics, dashboards                          │
│  ├── compliance/    - GDPR, HIPAA, consent, audit logs                      │
│  └── admin/         - Platform management, moderation                       │
│                                                                             │
│  Shared Infrastructure:                                                      │
│  ├── common/        - Guards, interceptors, filters, pipes, decorators       │
│  ├── config/        - Environment configuration management                   │
│  ├── database/      - TypeORM/Prisma connections, migrations                 │
│  └── redis/         - Cache, queues, session storage                         │
└──────────────────────────────┬──────────────────────────────────────────────┘
                               │
            ┌──────────────────┼──────────────────┐
            ▼                  ▼                  ▼
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│   PostgreSQL     │ │     Redis        │ │  ElasticSearch   │
│   (Primary DB)   │ │   (Cache/Queue)  │ │  (Search Engine) │
│                  │ │                  │ │                  │
│ - Users          │ │ - Session cache  │ │ - Full-text      │
│ - Consultants    │ │ - Rate limiting  │ │   search index   │
│ - Appointments   │ │ - API cache      │ │ - Consultant     │
│ - Payments       │ │ - Queue storage  │ │   discovery      │
│ - Documents      │ │ - Real-time pub  │ │ - Document       │
│ - Audit logs     │ │ - Availability   │ │   search         │
└──────────────────┘ └──────────────────┘ └──────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│                        EXTERNAL SERVICES                                     │
├─────────────────────────────────────────────────────────────────────────────┤
│  Stripe/Razorpay    - Payment processing                                     │
│  OpenAI/OpenRouter  - LLM API for AI features                                │
│  SendGrid/AWS SES   - Email delivery                                         │
│  Twilio             - SMS notifications                                      │
│  AWS S3             - Encrypted file storage                                 │
│  Google OAuth       - Social authentication                                  │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

# 2. FOLDER STRUCTURE

## 2.1 Complete Project Structure

```
consultancy-platform/
├── docker-compose.yml
├── docker-compose.prod.yml
├── .env.example
├── Makefile
├── README.md
│
├── infrastructure/
│   ├── nginx/
│   │   ├── nginx.conf
│   │   └── ssl/
│   ├── docker/
│   │   ├── backend/
│   │   │   ├── Dockerfile
│   │   │   ├── Dockerfile.dev
│   │   │   └── entrypoint.sh
│   │   ├── frontend/
│   │   │   ├── Dockerfile
│   │   │   └── Dockerfile.dev
│   │   └── worker/
│   │       ├── Dockerfile
│   │       └── entrypoint.sh
│   ├── k8s/
│   │   ├── namespace.yaml
│   │   ├── backend-deployment.yaml
│   │   ├── frontend-deployment.yaml
│   │   ├── postgres-statefulset.yaml
│   │   ├── redis-deployment.yaml
│   │   ├── ingress.yaml
│   │   ├── configmap.yaml
│   │   └── secrets.yaml
│   └── terraform/
│       ├── main.tf
│       ├── variables.tf
│       └── outputs.tf
│
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── tsconfig.build.json
│   ├── nest-cli.json
│   ├── .eslintrc.js
│   ├── jest.config.js
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts
│   ├── src/
│   │   ├── main.ts
│   │   ├── app.module.ts
│   │   ├── health.controller.ts
│   │   │
│   │   ├── config/
│   │   │   ├── app.config.ts
│   │   │   ├── database.config.ts
│   │   │   ├── redis.config.ts
│   │   │   ├── jwt.config.ts
│   │   │   ├── oauth.config.ts
│   │   │   ├── storage.config.ts
│   │   │   ├── email.config.ts
│   │   │   ├── sms.config.ts
│   │   │   ├── payment.config.ts
│   │   │   ├── ai.config.ts
│   │   │   └── index.ts
│   │   │
│   │   ├── common/
│   │   │   ├── decorators/
│   │   │   │   ├── current-user.decorator.ts
│   │   │   │   ├── roles.decorator.ts
│   │   │   │   ├── permissions.decorator.ts
│   │   │   │   ├── public.decorator.ts
│   │   │   │   └── audit-log.decorator.ts
│   │   │   ├── guards/
│   │   │   │   ├── jwt-auth.guard.ts
│   │   │   │   ├── roles.guard.ts
│   │   │   │   ├── permissions.guard.ts
│   │   │   │   └── throttle.guard.ts
│   │   │   ├── interceptors/
│   │   │   │   ├── logging.interceptor.ts
│   │   │   │   ├── timeout.interceptor.ts
│   │   │   │   ├── transform.interceptor.ts
│   │   │   │   └── audit-log.interceptor.ts
│   │   │   ├── filters/
│   │   │   │   ├── global-exception.filter.ts
│   │   │   │   └── validation-exception.filter.ts
│   │   │   ├── pipes/
│   │   │   │   ├── parse-uuid.pipe.ts
│   │   │   │   └── validation.pipe.ts
│   │   │   ├── dtos/
│   │   │   │   ├── pagination.dto.ts
│   │   │   │   ├── sort.dto.ts
│   │   │   │   └── date-range.dto.ts
│   │   │   ├── interfaces/
│   │   │   │   ├── base-entity.interface.ts
│   │   │   │   ├── paginated-response.interface.ts
│   │   │   │   └── user-context.interface.ts
│   │   │   ├── types/
│   │   │   │   ├── appointment.types.ts
│   │   │   │   ├── payment.types.ts
│   │   │   │   ├── notification.types.ts
│   │   │   │   └── ai.types.ts
│   │   │   └── utils/
│   │   │       ├── date-utils.ts
│   │   │       ├── crypto-utils.ts
│   │   │       ├── file-utils.ts
│   │   │       └── string-utils.ts
│   │   │
│   │   ├── modules/
│   │   │   │
│   │   │   ├── auth/
│   │   │   │   ├── auth.module.ts
│   │   │   │   ├── auth.controller.ts
│   │   │   │   ├── auth.service.ts
│   │   │   │   ├── jwt.strategy.ts
│   │   │   │   ├── refresh-token.strategy.ts
│   │   │   │   ├── oauth.strategy.ts
│   │   │   │   ├── oauth.controller.ts
│   │   │   │   ├── password.service.ts
│   │   │   │   ├── session.service.ts
│   │   │   │   ├── dto/
│   │   │   │   │   ├── login.dto.ts
│   │   │   │   │   ├── register.dto.ts
│   │   │   │   │   ├── refresh-token.dto.ts
│   │   │   │   │   ├── forgot-password.dto.ts
│   │   │   │   │   └── reset-password.dto.ts
│   │   │   │   └── auth.controller.spec.ts
│   │   │   │
│   │   │   ├── users/
│   │   │   │   ├── users.module.ts
│   │   │   │   ├── users.controller.ts
│   │   │   │   ├── users.service.ts
│   │   │   │   ├── user.entity.ts
│   │   │   │   ├── dto/
│   │   │   │   │   ├── create-user.dto.ts
│   │   │   │   │   ├── update-user.dto.ts
│   │   │   │   │   ├── update-preferences.dto.ts
│   │   │   │   │   └── kyc-submit.dto.ts
│   │   │   │   └── user.validator.ts
│   │   │   │
│   │   │   ├── consultants/
│   │   │   │   ├── consultants.module.ts
│   │   │   │   ├── consultants.controller.ts
│   │   │   │   ├── consultants.service.ts
│   │   │   │   ├── consultant.entity.ts
│   │   │   │   ├── specialty.entity.ts
│   │   │   │   ├── review.entity.ts
│   │   │   │   ├── dto/
│   │   │   │   │   ├── create-consultant.dto.ts
│   │   │   │   │   ├── update-consultant.dto.ts
│   │   │   │   │   ├── add-specialty.dto.ts
│   │   │   │   │   ├── set-availability.dto.ts
│   │   │   │   │   ├── submit-review.dto.ts
│   │   │   │   │   └── verify-consultant.dto.ts
│   │   │   │   └── availability/
│   │   │   │       ├── availability.service.ts
│   │   │   │       ├── availability.entity.ts
│   │   │   │       └── time-slot.service.ts
│   │   │   │
│   │   │   ├── appointments/
│   │   │   │   ├── appointments.module.ts
│   │   │   │   ├── appointments.controller.ts
│   │   │   │   ├── appointments.service.ts
│   │   │   │   ├── appointment.entity.ts
│   │   │   │   ├── appointment.types.ts
│   │   │   │   ├── dto/
│   │   │   │   │   ├── create-appointment.dto.ts
│   │   │   │   │   ├── update-appointment.dto.ts
│   │   │   │   │   ├── cancel-appointment.dto.ts
│   │   │   │   │   ├── reschedule-appointment.dto.ts
│   │   │   │   │   └── get-slots.dto.ts
│   │   │   │   ├── timezone.service.ts
│   │   │   │   └── calendar.service.ts
│   │   │   │
│   │   │   ├── payments/
│   │   │   │   ├── payments.module.ts
│   │   │   │   ├── payments.controller.ts
│   │   │   │   ├── payments.service.ts
│   │   │   │   ├── stripe.service.ts
│   │   │   │   ├── razorpay.service.ts
│   │   │   │   ├── invoice.service.ts
│   │   │   │   ├── subscription.service.ts
│   │   │   │   ├── payment.entity.ts
│   │   │   │   ├── invoice.entity.ts
│   │   │   │   ├── subscription.entity.ts
│   │   │   │   ├── tax.service.ts
│   │   │   │   ├── dto/
│   │   │   │   │   ├── create-payment-intent.dto.ts
│   │   │   │   │   ├── confirm-payment.dto.ts
│   │   │   │   │   ├── create-subscription.dto.ts
│   │   │   │   │   ├── cancel-subscription.dto.ts
│   │   │   │   │   └── webhook.dto.ts
│   │   │   │   └── webhooks/
│   │   │   │       ├── stripe-webhook.controller.ts
│   │   │   │       └── razorpay-webhook.controller.ts
│   │   │   │
│   │   │   ├── documents/
│   │   │   │   ├── documents.module.ts
│   │   │   │   ├── documents.controller.ts
│   │   │   │   ├── documents.service.ts
│   │   │   │   ├── document.entity.ts
│   │   │   │   ├── document-version.entity.ts
│   │   │   │   ├── storage.service.ts
│   │   │   │   ├── encryption.service.ts
│   │   │   │   ├── dto/
│   │   │   │   │   ├── upload-document.dto.ts
│   │   │   │   │   ├── share-document.dto.ts
│   │   │   │   │   └── update-document.dto.ts
│   │   │   │   └── validators/
│   │   │   │       └── file.validator.ts
│   │   │   │
│   │   │   ├── notifications/
│   │   │   │   ├── notifications.module.ts
│   │   │   │   ├── notifications.controller.ts
│   │   │   │   ├── notifications.service.ts
│   │   │   │   ├── notification.entity.ts
│   │   │   │   ├── email.service.ts
│   │   │   │   ├── sms.service.ts
│   │   │   │   ├── push.service.ts
│   │   │   │   ├── notification-queue.entity.ts
│   │   │   │   ├── templates/
│   │   │   │   │   ├── appointment-confirmation.hbs
│   │   │   │   │   ├── appointment-reminder.hbs
│   │   │   │   │   ├── payment-receipt.hbs
│   │   │   │   │   ├── password-reset.hbs
│   │   │   │   │   └── welcome.hbs
│   │   │   │   └── dto/
│   │   │   │       ├── send-notification.dto.ts
│   │   │   │       └── notification-preferences.dto.ts
│   │   │   │
│   │   │   ├── ai/
│   │   │   │   ├── ai.module.ts
│   │   │   │   ├── ai.controller.ts
│   │   │   │   ├── ai.service.ts
│   │   │   │   ├── llm.service.ts
│   │   │   │   ├── prompt.service.ts
│   │   │   │   ├── rag.service.ts
│   │   │   │   ├── context.service.ts
│   │   │   │   ├── chat-session.entity.ts
│   │   │   │   ├── chat-message.entity.ts
│   │   │   │   ├── prompt-template.entity.ts
│   │   │   │   ├── dto/
│   │   │   │   │   ├── chat-message.dto.ts
│   │   │   │   │   ├── create-chat-session.dto.ts
│   │   │   │   │   └── domain-context.dto.ts
│   │   │   │   └── domain-handlers/
│   │   │   │       ├── legal.handler.ts
│   │   │   │       ├── astrology.handler.ts
│   │   │   │       ├── medical.handler.ts
│   │   │   │       └── education.handler.ts
│   │   │   │
│   │   │   ├── analytics/
│   │   │   │   ├── analytics.module.ts
│   │   │   │   ├── analytics.controller.ts
│   │   │   │   ├── analytics.service.ts
│   │   │   │   ├── report-generator.service.ts
│   │   │   │   ├── dto/
│   │   │   │   │   ├── date-range-report.dto.ts
│   │   │   │   │   └── export-report.dto.ts
│   │   │   │   └── metrics/
│   │   │   │       ├── revenue.metrics.ts
│   │   │   │       ├── appointment.metrics.ts
│   │   │   │       └── user.metrics.ts
│   │   │   │
│   │   │   ├── compliance/
│   │   │   │   ├── compliance.module.ts
│   │   │   │   ├── compliance.controller.ts
│   │   │   │   ├── compliance.service.ts
│   │   │   │   ├── consent.entity.ts
│   │   │   │   ├── audit-log.entity.ts
│   │   │   │   ├── data-retention.service.ts
│   │   │   │   ├── gdpr.service.ts
│   │   │   │   ├── hipaa.service.ts
│   │   │   │   └── dto/
│   │   │   │       ├── give-consent.dto.ts
│   │   │   │       ├── revoke-consent.dto.ts
│   │   │   │       └── data-export-request.dto.ts
│   │   │   │
│   │   │   └── admin/
│   │   │       ├── admin.module.ts
│   │   │       ├── admin.controller.ts
│   │   │       ├── admin.service.ts
│   │   │       ├── dto/
│   │   │       │   ├── approve-consultant.dto.ts
│   │   │       │   ├── ban-user.dto.ts
│   │   │       │   ├── update-platform-settings.dto.ts
│   │   │       │   └── send-system-notification.dto.ts
│   │   │       └── moderation.service.ts
│   │   │
│   │   ├── database/
│   │   │   ├── prisma.service.ts
│   │   │   └── prisma.module.ts
│   │   │
│   │   ├── redis/
│   │   │   ├── redis.service.ts
│   │   │   ├── redis.module.ts
│   │   │   ├── cache.service.ts
│   │   │   └── queue.service.ts
│   │   │
│   │   └── gateway/
│   │       ├── chat.gateway.ts
│   │       ├── notification.gateway.ts
│   │       └── calendar.gateway.ts
│   │
│   ├── test/
│   │   ├── app.e2e-spec.ts
│   │   ├── jest-e2e.json
│   │   └── integration/
│   │
│   └── scripts/
│       ├── seed.ts
│       └── migrate.ts
│
├── frontend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── next.config.ts
│   ├── tailwind.config.ts
│   ├── postcss.config.mjs
│   ├── components.json
│   ├── public/
│   │   ├── locales/
│   │   │   ├── en/
│   │   │   │   ├── common.json
│   │   │   │   ├── auth.json
│   │   │   │   ├── dashboard.json
│   │   │   │   ├── appointments.json
│   │   │   │   ├── payments.json
│   │   │   │   └── ai-chat.json
│   │   │   ├── es/
│   │   │   ├── fr/
│   │   │   ├── hi/
│   │   │   └── ar/
│   │   ├── fonts/
│   │   └── images/
│   ├── src/
│   │   ├── app/
│   │   │   ├── (public)/
│   │   │   │   ├── page.tsx
│   │   │   │   ├── about/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── consultants/
│   │   │   │   │   ├── page.tsx
│   │   │   │   │   └── [id]/
│   │   │   │   │       └── page.tsx
│   │   │   │   ├── pricing/
│   │   │   │   │   └── page.tsx
│   │   │   │   └── contact/
│   │   │   │       └── page.tsx
│   │   │   │
│   │   │   ├── (auth)/
│   │   │   │   ├── login/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── register/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── forgot-password/
│   │   │   │   │   └── page.tsx
│   │   │   │   └── reset-password/
│   │   │   │       └── page.tsx
│   │   │   │
│   │   │   ├── (dashboard)/
│   │   │   │   ├── user/
│   │   │   │   │   ├── layout.tsx
│   │   │   │   │   ├── page.tsx
│   │   │   │   │   ├── appointments/
│   │   │   │   │   │   ├── page.tsx
│   │   │   │   │   │   └── [id]/
│   │   │   │   │   │       └── page.tsx
│   │   │   │   │   ├── bookings/
│   │   │   │   │   │   └── page.tsx
│   │   │   │   │   ├── documents/
│   │   │   │   │   │   └── page.tsx
│   │   │   │   │   ├── payments/
│   │   │   │   │   │   ├── page.tsx
│   │   │   │   │   │   └── invoices/
│   │   │   │   │   │       └── page.tsx
│   │   │   │   │   ├── chat-history/
│   │   │   │   │   │   └── page.tsx
│   │   │   │   │   ├── settings/
│   │   │   │   │   │   ├── page.tsx
│   │   │   │   │   │   ├── profile/
│   │   │   │   │   │   │   └── page.tsx
│   │   │   │   │   │   └── notifications/
│   │   │   │   │   │       └── page.tsx
│   │   │   │   │   └── ai-assistant/
│   │   │   │   │       └── page.tsx
│   │   │   │   │
│   │   │   │   ├── consultant/
│   │   │   │   │   ├── layout.tsx
│   │   │   │   │   ├── page.tsx
│   │   │   │   │   ├── schedule/
│   │   │   │   │   │   └── page.tsx
│   │   │   │   │   ├── appointments/
│   │   │   │   │   │   ├── page.tsx
│   │   │   │   │   │   └── [id]/
│   │   │   │   │   │       └── page.tsx
│   │   │   │   │   ├── earnings/
│   │   │   │   │   │   └── page.tsx
│   │   │   │   │   ├── clients/
│   │   │   │   │   │   └── page.tsx
│   │   │   │   │   ├── documents/
│   │   │   │   │   │   └── page.tsx
│   │   │   │   │   ├── reviews/
│   │   │   │   │   │   └── page.tsx
│   │   │   │   │   ├── settings/
│   │   │   │   │   │   ├── page.tsx
│   │   │   │   │   │   ├── profile/
│   │   │   │   │   │   │   └── page.tsx
│   │   │   │   │   │   └── availability/
│   │   │   │   │   │       └── page.tsx
│   │   │   │   │   └── analytics/
│   │   │   │   │       └── page.tsx
│   │   │   │   │
│   │   │   │   └── admin/
│   │   │   │       ├── layout.tsx
│   │   │   │       ├── page.tsx
│   │   │   │       ├── users/
│   │   │   │       │   └── page.tsx
│   │   │   │       ├── consultants/
│   │   │   │       │   ├── page.tsx
│   │   │   │       │   └── [id]/
│   │   │   │       │       └── page.tsx
│   │   │   │       ├── appointments/
│   │   │   │       │   └── page.tsx
│   │   │   │       ├── payments/
│   │   │   │       │   └── page.tsx
│   │   │   │       ├── reports/
│   │   │   │       │   ├── page.tsx
│   │   │   │       │   ├── financial/
│   │   │   │       │   │   └── page.tsx
│   │   │   │       │   └── usage/
│   │   │   │       │       └── page.tsx
│   │   │   │       ├── compliance/
│   │   │   │       │   ├── page.tsx
│   │   │   │       │   └── audit-logs/
│   │   │   │       │       └── page.tsx
│   │   │   │       └── settings/
│   │   │   │           ├── page.tsx
│   │   │   │           └── platform/
│   │   │   │               └── page.tsx
│   │   │   │
│   │   │   ├── api/
│   │   │   │   ├── auth/
│   │   │   │   │   └── [...nextauth]/
│   │   │   │   │       └── route.ts
│   │   │   │   └── webhook/
│   │   │   │       └── route.ts
│   │   │   │
│   │   │   ├── layout.tsx
│   │   │   ├── not-found.tsx
│   │   │   ├── loading.tsx
│   │   │   └── error.tsx
│   │   │
│   │   ├── components/
│   │   │   ├── ui/
│   │   │   │   ├── button.tsx
│   │   │   │   ├── input.tsx
│   │   │   │   ├── select.tsx
│   │   │   │   ├── dialog.tsx
│   │   │   │   ├── table.tsx
│   │   │   │   ├── card.tsx
│   │   │   │   ├── badge.tsx
│   │   │   │   ├── avatar.tsx
│   │   │   │   ├── dropdown-menu.tsx
│   │   │   │   ├── toast.tsx
│   │   │   │   ├── tabs.tsx
│   │   │   │   ├── accordion.tsx
│   │   │   │   ├── calendar.tsx
│   │   │   │   ├── date-picker.tsx
│   │   │   │   ├── file-upload.tsx
│   │   │   │   ├── rich-text-editor.tsx
│   │   │   │   ├── skeleton.tsx
│   │   │   │   ├── tooltip.tsx
│   │   │   │   ├── alert-dialog.tsx
│   │   │   │   ├── form.tsx
│   │   │   │   ├── pagination.tsx
│   │   │   │   ├── search-input.tsx
│   │   │   │   └── theme-toggle.tsx
│   │   │   │
│   │   │   ├── layout/
│   │   │   │   ├── header/
│   │   │   │   │   ├── main-header.tsx
│   │   │   │   │   ├── header-nav.tsx
│   │   │   │   │   └── language-switcher.tsx
│   │   │   │   ├── sidebar/
│   │   │   │   │   ├── user-sidebar.tsx
│   │   │   │   │   ├── consultant-sidebar.tsx
│   │   │   │   │   └── admin-sidebar.tsx
│   │   │   │   ├── footer.tsx
│   │   │   │   └── mobile-nav.tsx
│   │   │   │
│   │   │   ├── auth/
│   │   │   │   ├── login-form.tsx
│   │   │   │   ├── register-form.tsx
│   │   │   │   ├── forgot-password-form.tsx
│   │   │   │   ├── reset-password-form.tsx
│   │   │   │   ├── oauth-buttons.tsx
│   │   │   │   ├── two-factor-input.tsx
│   │   │   │   └── protected-route.tsx
│   │   │   │
│   │   │   ├── appointments/
│   │   │   │   ├── booking-calendar.tsx
│   │   │   │   ├── time-slot-picker.tsx
│   │   │   │   ├── appointment-card.tsx
│   │   │   │   ├── appointment-list.tsx
│   │   │   │   ├── appointment-detail.tsx
│   │   │   │   ├── reschedule-modal.tsx
│   │   │   │   ├── cancel-appointment-modal.tsx
│   │   │   │   └── availability-manager.tsx
│   │   │   │
│   │   │   ├── payments/
│   │   │   │   ├── payment-form.tsx
│   │   │   │   ├── payment-history.tsx
│   │   │   │   ├── invoice-list.tsx
│   │   │   │   ├── invoice-viewer.tsx
│   │   │   │   ├── subscription-card.tsx
│   │   │   │   └── checkout-modal.tsx
│   │   │   │
│   │   │   ├── documents/
│   │   │   │   ├── file-uploader.tsx
│   │   │   │   ├── document-list.tsx
│   │   │   │   ├── document-card.tsx
│   │   │   │   ├── document-viewer.tsx
│   │   │   │   └── share-dialog.tsx
│   │   │   │
│   │   │   ├── ai/
│   │   │   │   ├── chat-interface.tsx
│   │   │   │   ├── chat-message.tsx
│   │   │   │   ├── chat-input.tsx
│   │   │   │   ├── chat-sidebar.tsx
│   │   │   │   ├── domain-selector.tsx
│   │   │   │   └── typing-indicator.tsx
│   │   │   │
│   │   │   ├── notifications/
│   │   │   │   ├── notification-bell.tsx
│   │   │   │   ├── notification-dropdown.tsx
│   │   │   │   └── notification-list.tsx
│   │   │   │
│   │   │   ├── consultants/
│   │   │   │   ├── consultant-card.tsx
│   │   │   │   ├── consultant-list.tsx
│   │   │   │   ├── consultant-profile.tsx
│   │   │   │   ├── review-list.tsx
│   │   │   │   ├── review-form.tsx
│   │   │   │   └── search-filters.tsx
│   │   │   │
│   │   │   ├── analytics/
│   │   │   │   ├── revenue-chart.tsx
│   │   │   │   ├── appointments-chart.tsx
│   │   │   │   ├── user-growth-chart.tsx
│   │   │   │   ├── stats-card.tsx
│   │   │   │   └── data-table.tsx
│   │   │   │
│   │   │   └── shared/
│   │   │       ├── seo.tsx
│   │   │       ├── page-header.tsx
│   │   │       ├── empty-state.tsx
│   │   │       ├── loading-spinner.tsx
│   │   │       ├── error-boundary.tsx
│   │   │       └── consent-banner.tsx
│   │   │
│   │   ├── lib/
│   │   │   ├── api/
│   │   │   │   ├── client.ts
│   │   │   │   ├── auth.ts
│   │   │   │   ├── users.ts
│   │   │   │   ├── consultants.ts
│   │   │   │   ├── appointments.ts
│   │   │   │   ├── payments.ts
│   │   │   │   ├── documents.ts
│   │   │   │   ├── notifications.ts
│   │   │   │   ├── ai.ts
│   │   │   │   ├── analytics.ts
│   │   │   │   └── admin.ts
│   │   │   ├── hooks/
│   │   │   │   ├── use-auth.ts
│   │   │   │   ├── use-user.ts
│   │   │   │   ├── use-appointments.ts
│   │   │   │   ├── use-payments.ts
│   │   │   │   ├── use-documents.ts
│   │   │   │   ├── use-notifications.ts
│   │   │   │   ├── use-ai-chat.ts
│   │   │   │   ├── use-timezone.ts
│   │   │   │   └── use-debounce.ts
│   │   │   ├── utils/
│   │   │   │   ├── cn.ts
│   │   │   │   ├── format.ts
│   │   │   │   ├── validation.ts
│   │   │   │   └── storage.ts
│   │   │   ├── constants/
│   │   │   │   ├── roles.ts
│   │   │   │   ├── permissions.ts
│   │   │   │   ├── domains.ts
│   │   │   │   └── currencies.ts
│   │   │   ├── types/
│   │   │   │   ├── user.ts
│   │   │   │   ├── appointment.ts
│   │   │   │   ├── payment.ts
│   │   │   │   ├── document.ts
│   │   │   │   ├── notification.ts
│   │   │   │   └── ai.ts
│   │   │   ├── validators/
│   │   │   │   ├── auth.ts
│   │   │   │   ├── appointment.ts
│   │   │   │   └── payment.ts
│   │   │   └── i18n/
│   │   │       ├── request.ts
│   │   │       └── config.ts
│   │   │
│   │   ├── stores/
│   │   │   ├── auth-store.ts
│   │   │   ├── ui-store.ts
│   │   │   └── notification-store.ts
│   │   │
│   │   ├── styles/
│   │   │   └── globals.css
│   │   │
│   │   └── middleware.ts
│   │
│   └── tests/
│       ├── unit/
│       ├── integration/
│       └── e2e/
│
├── worker/
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── index.ts
│   │   ├── queues/
│   │   │   ├── email-queue.ts
│   │   │   ├── sms-queue.ts
│   │   │   ├── notification-queue.ts
│   │   │   ├── document-processing-queue.ts
│   │   │   ├── analytics-queue.ts
│   │   │   └── webhook-queue.ts
│   │   ├── workers/
│   │   │   ├── email-worker.ts
│   │   │   ├── sms-worker.ts
│   │   │   ├── notification-worker.ts
│   │   │   ├── document-worker.ts
│   │   │   └── analytics-worker.ts
│   │   └── config/
│   │       └── queue.config.ts
│   └── tests/
│
└── docs/
    ├── api/
    │   └── openapi.yaml
    ├── database/
    │   └── erd.md
    └── deployment/
        └── guide.md

```

---

# 3. DATABASE SCHEMA

## 3.1 Complete PostgreSQL Schema

### Table: `users`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique user identifier |
| email | VARCHAR(255) | UNIQUE, NOT NULL | User email address |
| email_verified_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Email verification timestamp |
| password_hash | VARCHAR(255) | NULLABLE | Bcrypt hashed password (null for OAuth) |
| first_name | VARCHAR(100) | NOT NULL | User first name |
| last_name | VARCHAR(100) | NOT NULL | User last name |
| phone | VARCHAR(20) | NULLABLE | Phone number with country code |
| phone_verified_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Phone verification timestamp |
| avatar_url | VARCHAR(500) | NULLABLE | Profile image URL |
| role | VARCHAR(20) | NOT NULL, DEFAULT 'user' | Enum: super_admin, consultant, user |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'active' | Enum: active, suspended, deleted |
| timezone | VARCHAR(50) | NOT NULL, DEFAULT 'UTC' | IANA timezone identifier |
| locale | VARCHAR(10) | NOT NULL, DEFAULT 'en' | Language locale code |
| currency | VARCHAR(3) | NULLABLE | Own choice; without one, that of the country or the first one of the site |
| country | VARCHAR(2) | NULLABLE | Decides whether bookings are possible |
| two_factor_enabled | BOOLEAN | NOT NULL, DEFAULT false | 2FA enabled flag |
| two_factor_secret | VARCHAR(255) | NULLABLE | Encrypted 2FA secret |
| last_login_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Last successful login timestamp |
| last_login_ip | INET | NULLABLE | Last login IP address |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |
| deleted_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Soft delete timestamp |

**Indexes:**
- `idx_users_email` ON `users(email)`
- `idx_users_role` ON `users(role)`
- `idx_users_status` ON `users(status)`
- `idx_users_created_at` ON `users(created_at DESC)`

---

### Table: `user_preferences`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| user_id | UUID | FK -> users.id, UNIQUE, NOT NULL | Associated user |
| email_notifications | JSONB | NOT NULL, DEFAULT '{}' | Email notification preferences |
| sms_notifications | JSONB | NOT NULL, DEFAULT '{}' | SMS notification preferences |
| push_notifications | JSONB | NOT NULL, DEFAULT '{}' | Push notification preferences |
| appointment_reminder_minutes | INTEGER[] | NOT NULL, DEFAULT '{60, 1440}' | Reminder intervals in minutes |
| theme | VARCHAR(20) | NOT NULL, DEFAULT 'light' | UI theme preference |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |

---

### Table: `oauth_accounts`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| user_id | UUID | FK -> users.id, NOT NULL | Associated user |
| provider | VARCHAR(50) | NOT NULL | OAuth provider: google, apple, microsoft |
| provider_account_id | VARCHAR(255) | NOT NULL | Provider's user ID |
| access_token | TEXT | NULLABLE | Encrypted access token |
| refresh_token | TEXT | NULLABLE | Encrypted refresh token |
| token_expires_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Token expiration timestamp |
| scope | VARCHAR(500) | NULLABLE | Granted OAuth scopes |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |

**Unique Constraint:** `UNIQUE(provider, provider_account_id)`
**Index:** `idx_oauth_user_id` ON `oauth_accounts(user_id)`

---

### Table: `refresh_tokens`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| user_id | UUID | FK -> users.id, NOT NULL | Associated user |
| token_hash | VARCHAR(255) | UNIQUE, NOT NULL | SHA-256 hash of the refresh token |
| expires_at | TIMESTAMP WITH TIME ZONE | NOT NULL | Token expiration timestamp |
| revoked_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Revocation timestamp |
| replaced_by_token_hash | VARCHAR(255) | FK -> refresh_tokens.token_hash, NULLABLE | Rotation tracking |
| ip_address | INET | NULLABLE | IP that created the token |
| user_agent | VARCHAR(500) | NULLABLE | User agent that created the token |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |

**Index:** `idx_refresh_tokens_user` ON `refresh_tokens(user_id, revoked_at)`

---

### Table: `consultants`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| user_id | UUID | FK -> users.id, UNIQUE, NOT NULL | Associated user account |
| domain | VARCHAR(20) | NOT NULL | Enum: legal, astrology, medical, education |
| bio | TEXT | NULLABLE | Consultant biography |
| tagline | VARCHAR(255) | NULLABLE | Short professional tagline |
| years_of_experience | INTEGER | NOT NULL, DEFAULT 0 | Years in practice |
| hourly_rate | DECIMAL(10,2) | NOT NULL | Base hourly rate in consultant's currency |
| consultation_fee | DECIMAL(10,2) | NOT NULL | Per-session fee |
| currency | VARCHAR(3) | NOT NULL | One of the currencies of the site (setting `currencies.list`) |
| rating_avg | DECIMAL(3,2) | NOT NULL, DEFAULT 0.00 | Average rating (0.00-5.00) |
| rating_count | INTEGER | NOT NULL, DEFAULT 0 | Total number of ratings |
| total_consultations | INTEGER | NOT NULL, DEFAULT 0 | Lifetime consultation count |
| verification_status | VARCHAR(20) | NOT NULL, DEFAULT 'pending' | Enum: pending, verified, rejected |
| verified_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Verification timestamp |
| verified_by | UUID | FK -> users.id, NULLABLE | Admin who verified |
| license_number | VARCHAR(100) | NULLABLE | Professional license number |
| license_expiry | DATE | NULLABLE | License expiration date |
| is_available | BOOLEAN | NOT NULL, DEFAULT true | Online availability flag |
| max_daily_appointments | INTEGER | NOT NULL, DEFAULT 10 | Maximum appointments per day |
| appointment_duration_minutes | INTEGER | NOT NULL, DEFAULT 30 | Default session duration |
| cancellation_policy_hours | INTEGER | NOT NULL, DEFAULT 24 | Hours before appointment for free cancellation |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |

**Indexes:**
- `idx_consultants_domain` ON `consultants(domain)`
- `idx_consultants_verification` ON `consultants(verification_status)`
- `idx_consultants_rating` ON `consultants(rating_avg DESC)`
- `idx_consultants_available` ON `consultants(is_available, verification_status)`

---

### Table: `consultant_specialties`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| consultant_id | UUID | FK -> consultants.id, NOT NULL | Associated consultant |
| name | VARCHAR(100) | NOT NULL | Specialty name |
| description | TEXT | NULLABLE | Specialty description |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |

**Unique Constraint:** `UNIQUE(consultant_id, name)`
**Index:** `idx_specialties_name` ON `consultant_specialties(name)`

---

### Table: `consultant_availability`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| consultant_id | UUID | FK -> consultants.id, NOT NULL | Associated consultant |
| day_of_week | INTEGER | NOT NULL | 0=Sunday, 1=Monday, ..., 6=Saturday |
| start_time | TIME | NOT NULL | Available start time (consultant's timezone) |
| end_time | TIME | NOT NULL | Available end time (consultant's timezone) |
| is_available | BOOLEAN | NOT NULL, DEFAULT true | Availability flag |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |

**Index:** `idx_availability_consultant_day` ON `consultant_availability(consultant_id, day_of_week)`

---

### Table: `availability_exceptions`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| consultant_id | UUID | FK -> consultants.id, NOT NULL | Associated consultant |
| date | DATE | NOT NULL | Exception date |
| is_available | BOOLEAN | NOT NULL | Whether available on this date |
| start_time | TIME | NULLABLE | Override start time |
| end_time | TIME | NULLABLE | Override end time |
| reason | VARCHAR(255) | NULLABLE | Reason for exception |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |

**Index:** `idx_exceptions_consultant_date` ON `availability_exceptions(consultant_id, date)`

---

### Table: `appointments`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| booking_reference | VARCHAR(20) | UNIQUE, NOT NULL | Human-readable booking reference |
| consultant_id | UUID | FK -> consultants.id, NOT NULL | Assigned consultant |
| user_id | UUID | FK -> users.id, NOT NULL | Booking user |
| domain | VARCHAR(20) | NOT NULL | Enum: legal, astrology, medical, education |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'pending' | Enum: pending, confirmed, in_progress, completed, cancelled, no_show, rescheduled |
| scheduled_at | TIMESTAMP WITH TIME ZONE | NOT NULL | Appointment start time (UTC) |
| scheduled_at_user_tz | TIMESTAMP WITH TIME ZONE | NOT NULL | Appointment time in user's timezone |
| scheduled_at_consultant_tz | TIMESTAMP WITH TIME ZONE | NOT NULL | Appointment time in consultant's timezone |
| duration_minutes | INTEGER | NOT NULL | Session duration |
| ends_at | TIMESTAMP WITH TIME ZONE | NOT NULL | Calculated end time (UTC) |
| timezone_user | VARCHAR(50) | NOT NULL | User's IANA timezone |
| timezone_consultant | VARCHAR(50) | NOT NULL | Consultant's IANA timezone |
| meeting_url | VARCHAR(500) | NULLABLE | Video meeting URL |
| meeting_id | VARCHAR(100) | NULLABLE | Meeting platform ID |
| notes | TEXT | NULLABLE | User notes for consultant |
| consultant_notes | TEXT | NULLABLE | Consultant's private notes |
| cancellation_reason | TEXT | NULLABLE | Cancellation reason |
| cancelled_by | UUID | FK -> users.id, NULLABLE | User who cancelled |
| cancelled_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Cancellation timestamp |
| rescheduled_from | UUID | FK -> appointments.id, NULLABLE | Original appointment if rescheduled |
| payment_status | VARCHAR(20) | NOT NULL, DEFAULT 'pending' | Enum: pending, paid, refunded, failed |
| amount_charged | DECIMAL(10,2) | NOT NULL, DEFAULT 0 | Amount charged |
| currency | VARCHAR(3) | NOT NULL | ISO 4217 currency code |
| reminder_sent_60min | BOOLEAN | NOT NULL, DEFAULT false | 60-min reminder sent flag |
| reminder_sent_24h | BOOLEAN | NOT NULL, DEFAULT false | 24-hr reminder sent flag |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |

**Indexes:**
- `idx_appointments_consultant` ON `appointments(consultant_id, scheduled_at)`
- `idx_appointments_user` ON `appointments(user_id, scheduled_at)`
- `idx_appointments_status` ON `appointments(status)`
- `idx_appointments_scheduled` ON `appointments(scheduled_at DESC)`
- `idx_appointments_domain` ON `appointments(domain)`
- `idx_appointments_booking_ref` ON `appointments(booking_reference)`

---

### Table: `payments`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| payment_reference | VARCHAR(30) | UNIQUE, NOT NULL | Human-readable payment reference |
| user_id | UUID | FK -> users.id, NOT NULL | Paying user |
| appointment_id | UUID | FK -> appointments.id, NULLABLE | Associated appointment (null for subscriptions) |
| subscription_id | UUID | FK -> subscriptions.id, NULLABLE | Associated subscription |
| type | VARCHAR(20) | NOT NULL | Enum: appointment, subscription, document, top_up |
| amount | DECIMAL(10,2) | NOT NULL | Payment amount in smallest currency unit |
| currency | VARCHAR(3) | NOT NULL | ISO 4217 currency code |
| tax_amount | DECIMAL(10,2) | NOT NULL, DEFAULT 0 | Tax amount |
| tax_rate | DECIMAL(5,2) | NOT NULL, DEFAULT 0 | Tax rate percentage |
| tax_type | VARCHAR(20) | NULLABLE | Enum: gst, vat, sales_tax, none |
| platform_fee | DECIMAL(10,2) | NOT NULL, DEFAULT 0 | Platform commission |
| consultant_earning | DECIMAL(10,2) | NOT NULL, DEFAULT 0 | Amount to consultant |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'pending' | Enum: pending, processing, succeeded, failed, refunded, disputed |
| payment_method | VARCHAR(30) | NOT NULL | Enum: stripe_card, stripe_bank, razorpay_card, razorpay_upi, paypal |
| payment_gateway | VARCHAR(20) | NOT NULL | Enum: stripe, razorpay, paypal |
| gateway_payment_id | VARCHAR(255) | NULLABLE | Payment gateway transaction ID |
| gateway_customer_id | VARCHAR(255) | NULLABLE | Payment gateway customer ID |
| failure_reason | TEXT | NULLABLE | Failure reason if failed |
| refunded_amount | DECIMAL(10,2) | NOT NULL, DEFAULT 0 | Total refunded amount |
| refund_reason | TEXT | NULLABLE | Refund reason |
| refunded_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Refund timestamp |
| metadata | JSONB | NOT NULL, DEFAULT '{}' | Additional payment metadata |
| paid_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Successful payment timestamp |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |

**Indexes:**
- `idx_payments_user` ON `payments(user_id, created_at DESC)`
- `idx_payments_appointment` ON `payments(appointment_id)`
- `idx_payments_status` ON `payments(status)`
- `idx_payments_gateway` ON `payments(gateway_payment_id)`

---

### Table: `invoices`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| invoice_number | VARCHAR(30) | UNIQUE, NOT NULL | Sequential invoice number |
| payment_id | UUID | FK -> payments.id, NOT NULL | Associated payment |
| user_id | UUID | FK -> users.id, NOT NULL | Billed user |
| consultant_id | UUID | FK -> consultants.id, NULLABLE | Associated consultant |
| amount | DECIMAL(10,2) | NOT NULL | Subtotal amount |
| tax_amount | DECIMAL(10,2) | NOT NULL | Tax amount |
| total_amount | DECIMAL(10,2) | NOT NULL | Total including tax |
| currency | VARCHAR(3) | NOT NULL | ISO 4217 currency code |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'draft' | Enum: draft, issued, paid, void |
| pdf_url | VARCHAR(500) | NULLABLE | Generated PDF URL |
| issued_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Invoice issue date |
| due_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Payment due date |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |

---

### Table: `subscriptions`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| user_id | UUID | FK -> users.id, NOT NULL | Subscribed user |
| consultant_id | UUID | FK -> consultants.id, NULLABLE | Specific consultant (null for platform-wide) |
| plan_name | VARCHAR(50) | NOT NULL | Plan identifier |
| plan_description | TEXT | NULLABLE | Plan description |
| amount | DECIMAL(10,2) | NOT NULL | Recurring amount |
| currency | VARCHAR(3) | NOT NULL | ISO 4217 currency code |
| interval | VARCHAR(20) | NOT NULL | Enum: weekly, monthly, quarterly, yearly |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'active' | Enum: active, cancelled, expired, past_due |
| gateway_subscription_id | VARCHAR(255) | NULLABLE | Gateway subscription ID |
| current_period_start | TIMESTAMP WITH TIME ZONE | NOT NULL | Current billing period start |
| current_period_end | TIMESTAMP WITH TIME ZONE | NOT NULL | Current billing period end |
| cancelled_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Cancellation timestamp |
| cancel_at_period_end | BOOLEAN | NOT NULL, DEFAULT false | Cancel at period end flag |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |

---

### Table: `documents`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| owner_id | UUID | FK -> users.id, NOT NULL | Document owner |
| appointment_id | UUID | FK -> appointments.id, NULLABLE | Associated appointment |
| name | VARCHAR(255) | NOT NULL | Original file name |
| storage_key | VARCHAR(500) | NOT NULL | Encrypted storage path |
| mime_type | VARCHAR(100) | NOT NULL | File MIME type |
| size_bytes | BIGINT | NOT NULL | File size in bytes |
| extension | VARCHAR(10) | NOT NULL | File extension |
| encryption_key_id | VARCHAR(100) | NOT NULL | KMS key identifier |
| checksum | VARCHAR(64) | NOT NULL | SHA-256 file checksum |
| version | INTEGER | NOT NULL, DEFAULT 1 | Document version number |
| is_latest | BOOLEAN | NOT NULL, DEFAULT true | Latest version flag |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'active' | Enum: active, archived, deleted |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |

**Indexes:**
- `idx_documents_owner` ON `documents(owner_id, created_at DESC)`
- `idx_documents_appointment` ON `documents(appointment_id)`

---

### Table: `document_shares`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| document_id | UUID | FK -> documents.id, NOT NULL | Shared document |
| shared_by | UUID | FK -> users.id, NOT NULL | User who shared |
| shared_with | UUID | FK -> users.id, NOT NULL | User receiving access |
| access_level | VARCHAR(20) | NOT NULL, DEFAULT 'view' | Enum: view, download |
| expires_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Access expiration |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |

**Unique Constraint:** `UNIQUE(document_id, shared_with)`

---

### Table: `notifications`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| user_id | UUID | FK -> users.id, NOT NULL | Target user |
| type | VARCHAR(50) | NOT NULL | Notification type identifier |
| title | VARCHAR(255) | NOT NULL | Notification title |
| message | TEXT | NOT NULL | Notification body |
| channel | VARCHAR(20) | NOT NULL | Enum: email, sms, push, in_app |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'pending' | Enum: pending, sent, failed, bounced |
| priority | VARCHAR(20) | NOT NULL, DEFAULT 'normal' | Enum: low, normal, high, critical |
| metadata | JSONB | NOT NULL, DEFAULT '{}' | Additional context data |
| read_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Read timestamp |
| sent_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Delivery timestamp |
| error_message | TEXT | NULLABLE | Error if delivery failed |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |

**Indexes:**
- `idx_notifications_user` ON `notifications(user_id, created_at DESC)`
- `idx_notifications_status` ON `notifications(status)`
- `idx_notifications_unread` ON `notifications(user_id, read_at)` WHERE read_at IS NULL

---

### Table: `ai_chat_sessions`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| user_id | UUID | FK -> users.id, NOT NULL | Session owner |
| domain | VARCHAR(20) | NOT NULL | Enum: legal, astrology, medical, education, general |
| title | VARCHAR(255) | NULLABLE | Auto-generated or user-set title |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'active' | Enum: active, archived |
| message_count | INTEGER | NOT NULL, DEFAULT 0 | Total messages in session |
| token_usage | INTEGER | NOT NULL, DEFAULT 0 | Total LLM tokens used |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Last message timestamp |

**Index:** `idx_ai_sessions_user` ON `ai_chat_sessions(user_id, updated_at DESC)`

---

### Table: `ai_chat_messages`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| session_id | UUID | FK -> ai_chat_sessions.id, NOT NULL | Associated session |
| role | VARCHAR(20) | NOT NULL | Enum: user, assistant, system |
| content | TEXT | NOT NULL | Message content |
| token_count | INTEGER | NULLABLE | Token count for this message |
| model_used | VARCHAR(50) | NULLABLE | LLM model identifier |
| metadata | JSONB | NOT NULL, DEFAULT '{}' | Additional data (sources, citations) |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Message timestamp |

**Index:** `idx_ai_messages_session` ON `ai_chat_messages(session_id, created_at)`

---

### Table: `prompt_templates`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| name | VARCHAR(100) | UNIQUE, NOT NULL | Template identifier |
| domain | VARCHAR(20) | NOT NULL | Enum: legal, astrology, medical, education, general |
| system_prompt | TEXT | NOT NULL | System prompt template |
| variables | JSONB | NOT NULL, DEFAULT '[]' | Available template variables |
| version | INTEGER | NOT NULL, DEFAULT 1 | Template version |
| is_active | BOOLEAN | NOT NULL, DEFAULT true | Active flag |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |

---

### Table: `reviews`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| consultant_id | UUID | FK -> consultants.id, NOT NULL | Reviewed consultant |
| user_id | UUID | FK -> users.id, NOT NULL | Reviewing user |
| appointment_id | UUID | FK -> appointments.id, NOT NULL | Associated appointment |
| rating | INTEGER | NOT NULL | Rating 1-5 |
| title | VARCHAR(255) | NULLABLE | Review title |
| comment | TEXT | NULLABLE | Review body |
| is_verified | BOOLEAN | NOT NULL, DEFAULT true | Verified purchase flag |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'published' | Enum: published, hidden, removed |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |

**Unique Constraint:** `UNIQUE(consultant_id, user_id, appointment_id)`
**Index:** `idx_reviews_consultant` ON `reviews(consultant_id, rating DESC)`

---

### Table: `consents`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| user_id | UUID | FK -> users.id, NOT NULL | Consenting user |
| consent_type | VARCHAR(50) | NOT NULL | Enum: terms_of_service, privacy_policy, data_processing, medical_data, marketing |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'granted' | Enum: granted, revoked |
| ip_address | INET | NULLABLE | IP at time of consent |
| user_agent | VARCHAR(500) | NULLABLE | User agent at time of consent |
| version | VARCHAR(20) | NOT NULL | Document version at consent time |
| granted_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Consent grant timestamp |
| revoked_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Revocation timestamp |

**Index:** `idx_consents_user_type` ON `consents(user_id, consent_type, status)`

---

### Table: `audit_logs`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | BIGSERIAL | PK, NOT NULL | Auto-incrementing identifier |
| user_id | UUID | FK -> users.id, NULLABLE | Acting user (null for system) |
| action | VARCHAR(100) | NOT NULL | Action identifier |
| entity_type | VARCHAR(50) | NOT NULL | Affected entity type |
| entity_id | UUID | NULLABLE | Affected entity ID |
| old_values | JSONB | NULLABLE | Previous state |
| new_values | JSONB | NULLABLE | New state |
| ip_address | INET | NULLABLE | Request IP address |
| user_agent | VARCHAR(500) | NULLABLE | Request user agent |
| metadata | JSONB | NOT NULL, DEFAULT '{}' | Additional context |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Event timestamp |

**Indexes:**
- `idx_audit_logs_user` ON `audit_logs(user_id, created_at DESC)`
- `idx_audit_logs_entity` ON `audit_logs(entity_type, entity_id)`
- `idx_audit_logs_action` ON `audit_logs(action, created_at DESC)`
- `idx_audit_logs_created` ON `audit_logs(created_at DESC)`

---

### Table: `kyc_records`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| user_id | UUID | FK -> users.id, NOT NULL | Associated user |
| document_type | VARCHAR(50) | NOT NULL | Enum: passport, driving_license, national_id, professional_license |
| document_number | VARCHAR(100) | NOT NULL | Document identifier |
| document_front_url | VARCHAR(500) | NOT NULL | Encrypted storage URL |
| document_back_url | VARCHAR(500) | NULLABLE | Encrypted storage URL (back side) |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'pending' | Enum: pending, approved, rejected |
| reviewed_by | UUID | FK -> users.id, NULLABLE | Reviewing admin |
| review_notes | TEXT | NULLABLE | Review notes |
| reviewed_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Review timestamp |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |

---

### Table: `platform_settings`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| key | VARCHAR(100) | UNIQUE, NOT NULL | Setting key |
| value | JSONB | NOT NULL | Setting value |
| description | TEXT | NULLABLE | Setting description |
| is_public | BOOLEAN | NOT NULL, DEFAULT false | Public visibility flag |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |
| updated_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record update timestamp |

---

### Table: `referral_codes`
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | UUID | PK, NOT NULL | Unique identifier |
| user_id | UUID | FK -> users.id, NOT NULL | Code owner |
| code | VARCHAR(20) | UNIQUE, NOT NULL | Referral code |
| usage_count | INTEGER | NOT NULL, DEFAULT 0 | Times used |
| max_uses | INTEGER | NULLABLE | Maximum allowed uses |
| expires_at | TIMESTAMP WITH TIME ZONE | NULLABLE | Expiration date |
| created_at | TIMESTAMP WITH TIME ZONE | NOT NULL, DEFAULT NOW() | Record creation timestamp |

---

# 4. API DESIGN

## 4.1 REST API Routes

### Authentication Endpoints

#### POST `/api/v1/auth/register`
**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "SecureP@ssw0rd!",
  "firstName": "John",
  "lastName": "Doe",
  "phone": "+1234567890",
  "timezone": "America/New_York",
  "locale": "en",
  "currency": "USD",
  "consentTerms": true,
  "consentPrivacy": true
}
```
**Response 201:**
```json
{
  "data": {
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "user@example.com",
      "firstName": "John",
      "lastName": "Doe",
      "role": "user",
      "status": "active",
      "createdAt": "2026-04-15T10:00:00Z"
    },
    "tokens": {
      "accessToken": "eyJhbGciOiJIUzI1NiIs...",
      "refreshToken": "dGhpcyBpcyBhIHJlZnJl...",
      "expiresIn": 900
    }
  }
}
```

#### POST `/api/v1/auth/login`
**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "SecureP@ssw0rd!",
  "twoFactorCode": "123456"
}
```
**Response 200:**
```json
{
  "data": {
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "user@example.com",
      "firstName": "John",
      "lastName": "Doe",
      "role": "user",
      "avatarUrl": "https://cdn.example.com/avatars/550e8400.jpg",
      "lastLoginAt": "2026-04-14T15:30:00Z"
    },
    "tokens": {
      "accessToken": "eyJhbGciOiJIUzI1NiIs...",
      "refreshToken": "dGhpcyBpcyBhIHJlZnJl...",
      "expiresIn": 900
    }
  }
}
```

#### POST `/api/v1/auth/refresh`
**Request Body:**
```json
{
  "refreshToken": "dGhpcyBpcyBhIHJlZnJl..."
}
```
**Response 200:**
```json
{
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIs...",
    "refreshToken": "bmV3IHJlZnJlc2ggdG9r...",
    "expiresIn": 900
  }
}
```

#### POST `/api/v1/auth/logout`
**Headers:** `Authorization: Bearer <accessToken>`
**Request Body:**
```json
{
  "refreshToken": "dGhpcyBpcyBhIHJlZnJl...",
  "allDevices": false
}
```
**Response 200:**
```json
{
  "data": { "success": true }
}
```

#### POST `/api/v1/auth/forgot-password`
**Request Body:**
```json
{
  "email": "user@example.com"
}
```
**Response 200:**
```json
{
  "data": { "message": "Password reset link sent to your email" }
}
```

#### POST `/api/v1/auth/reset-password`
**Request Body:**
```json
{
  "token": "reset-token-from-email",
  "password": "NewSecureP@ssw0rd!"
}
```
**Response 200:**
```json
{
  "data": { "message": "Password reset successfully" }
}
```

#### GET `/api/v1/auth/oauth/:provider`
**Response 302:** Redirect to OAuth provider

#### GET `/api/v1/auth/oauth/:provider/callback`
**Response 302:** Redirect to frontend with auth tokens

---

### User Endpoints

#### GET `/api/v1/users/me`
**Headers:** `Authorization: Bearer <accessToken>`
**Response 200:**
```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "email": "user@example.com",
    "firstName": "John",
    "lastName": "Doe",
    "phone": "+1234567890",
    "avatarUrl": "https://cdn.example.com/avatars/550e8400.jpg",
    "role": "user",
    "timezone": "America/New_York",
    "locale": "en",
    "currency": "USD",
    "emailVerified": true,
    "twoFactorEnabled": false,
    "preferences": {
      "emailNotifications": { "appointments": true, "payments": true, "marketing": false },
      "smsNotifications": { "appointments": true, "payments": false },
      "appointmentReminderMinutes": [60, 1440],
      "theme": "light"
    },
    "createdAt": "2026-04-15T10:00:00Z",
    "updatedAt": "2026-04-15T10:00:00Z"
  }
}
```

#### PATCH `/api/v1/users/me`
**Request Body:**
```json
{
  "firstName": "Jane",
  "phone": "+1987654321",
  "timezone": "Europe/London",
  "locale": "en-GB"
}
```
**Response 200:** Updated user object

#### PATCH `/api/v1/users/me/preferences`
**Request Body:**
```json
{
  "emailNotifications": { "appointments": true, "payments": true, "marketing": false },
  "appointmentReminderMinutes": [30, 60, 1440],
  "theme": "dark"
}
```
**Response 200:** Updated preferences

#### POST `/api/v1/users/me/change-password`
**Request Body:**
```json
{
  "currentPassword": "OldP@ssw0rd!",
  "newPassword": "NewP@ssw0rd!"
}
```
**Response 200:**
```json
{
  "data": { "message": "Password changed successfully" }
}
```

#### POST `/api/v1/users/me/2fa/enable`
**Response 200:**
```json
{
  "data": {
    "secret": "JBSWY3DPEHPK3PXP",
    "qrCodeUrl": "data:image/png;base64,...",
    "backupCodes": ["ABC123", "DEF456", "GHI789"]
  }
}
```

#### POST `/api/v1/users/me/avatar`
**Content-Type:** `multipart/form-data`
**Request Body:** `file: <image>`
**Response 200:**
```json
{
  "data": { "avatarUrl": "https://cdn.example.com/avatars/550e8400.jpg" }
}
```

---

### Consultant Endpoints

#### GET `/api/v1/consultants`
**Query Parameters:**
- `domain`: legal | astrology | medical | education
- `page`: number (default 1)
- `limit`: number (default 20, max 100)
- `sortBy`: rating | price | experience | name
- `sortOrder`: asc | desc
- `minRating`: number (0-5)
- `maxPrice`: number
- `specialty`: string
- `available`: boolean
- `search`: string

**Response 200:**
```json
{
  "data": {
    "items": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440001",
        "userId": "550e8400-e29b-41d4-a716-446655440000",
        "domain": "legal",
        "firstName": "Sarah",
        "lastName": "Johnson",
        "avatarUrl": "https://cdn.example.com/avatars/sarah.jpg",
        "tagline": "Expert in Corporate Law",
        "yearsOfExperience": 15,
        "consultationFee": 150.00,
        "currency": "USD",
        "ratingAvg": 4.85,
        "ratingCount": 127,
        "totalConsultations": 342,
        "specialties": ["Corporate Law", "Contract Review", "IP Law"],
        "isAvailable": true,
        "nextAvailableSlot": "2026-04-16T09:00:00Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 156,
      "totalPages": 8
    }
  }
}
```

#### GET `/api/v1/consultants/:id`
**Response 200:**
```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "userId": "550e8400-e29b-41d4-a716-446655440000",
    "domain": "legal",
    "firstName": "Sarah",
    "lastName": "Johnson",
    "avatarUrl": "https://cdn.example.com/avatars/sarah.jpg",
    "bio": "Full biography text...",
    "tagline": "Expert in Corporate Law",
    "yearsOfExperience": 15,
    "hourlyRate": 200.00,
    "consultationFee": 150.00,
    "currency": "USD",
    "ratingAvg": 4.85,
    "ratingCount": 127,
    "totalConsultations": 342,
    "specialties": [
      { "name": "Corporate Law", "description": "Business formation, governance..." },
      { "name": "Contract Review", "description": "Drafting and reviewing..." }
    ],
    "isAvailable": true,
    "appointmentDurationMinutes": 30,
    "cancellationPolicyHours": 24,
    "recentReviews": [
      {
        "id": "...",
        "userId": "...",
        "userName": "John D.",
        "rating": 5,
        "title": "Excellent service",
        "comment": "Very thorough and professional...",
        "createdAt": "2026-04-10T14:00:00Z"
      }
    ],
    "createdAt": "2025-01-15T10:00:00Z"
  }
}
```

#### GET `/api/v1/consultants/:id/availability`
**Query Parameters:**
- `startDate`: YYYY-MM-DD
- `endDate`: YYYY-MM-DD
- `userTimezone`: IANA timezone

**Response 200:**
```json
{
  "data": {
    "consultantId": "550e8400-e29b-41d4-a716-446655440001",
    "timezone": "America/New_York",
    "slots": [
      {
        "start": "2026-04-16T09:00:00-04:00",
        "end": "2026-04-16T09:30:00-04:00",
        "startUTC": "2026-04-16T13:00:00Z",
        "available": true
      },
      {
        "start": "2026-04-16T09:30:00-04:00",
        "end": "2026-04-16T10:00:00-04:00",
        "startUTC": "2026-04-16T13:30:00Z",
        "available": false,
        "reason": "booked"
      }
    ]
  }
}
```

#### POST `/api/v1/consultants` (Consultant registration)
**Headers:** `Authorization: Bearer <accessToken>`
**Request Body:**
```json
{
  "domain": "legal",
  "bio": "Professional biography...",
  "tagline": "Expert in Corporate Law",
  "yearsOfExperience": 15,
  "hourlyRate": 200.00,
  "consultationFee": 150.00,
  "currency": "USD",
  "licenseNumber": "LIC-12345",
  "licenseExpiry": "2027-12-31",
  "specialties": [
    { "name": "Corporate Law", "description": "Business formation..." },
    { "name": "Contract Review", "description": "Drafting and..." }
  ],
  "availability": [
    { "dayOfWeek": 1, "startTime": "09:00", "endTime": "17:00" },
    { "dayOfWeek": 2, "startTime": "09:00", "endTime": "17:00" }
  ],
  "appointmentDurationMinutes": 30,
  "maxDailyAppointments": 10,
  "cancellationPolicyHours": 24
}
```
**Response 201:**
```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "verificationStatus": "pending",
    "message": "Application submitted. Verification takes 2-5 business days."
  }
}
```

#### PATCH `/api/v1/consultants/me`
**Request Body:** Same as POST minus domain
**Response 200:** Updated consultant profile

#### PATCH `/api/v1/consultants/me/availability`
**Request Body:**
```json
{
  "availability": [
    { "dayOfWeek": 1, "startTime": "10:00", "endTime": "18:00", "isAvailable": true },
    { "dayOfWeek": 6, "startTime": "09:00", "endTime": "13:00", "isAvailable": true }
  ],
  "exceptions": [
    { "date": "2026-04-20", "isAvailable": false, "reason": "Holiday" }
  ]
}
```
**Response 200:** Updated availability

---

### Appointment Endpoints

#### POST `/api/v1/appointments`
**Headers:** `Authorization: Bearer <accessToken>`
**Request Body:**
```json
{
  "consultantId": "550e8400-e29b-41d4-a716-446655440001",
  "scheduledAt": "2026-04-16T13:00:00Z",
  "timezone": "America/New_York",
  "notes": "I need help with contract review for a SaaS agreement.",
  "paymentMethodId": "pm_1234567890"
}
```
**Response 201:**
```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440002",
    "bookingReference": "APT-20260415-0001",
    "consultantId": "550e8400-e29b-41d4-a716-446655440001",
    "consultantName": "Sarah Johnson",
    "domain": "legal",
    "status": "pending",
    "scheduledAt": "2026-04-16T13:00:00Z",
    "scheduledAtUserTz": "2026-04-16T09:00:00-04:00",
    "durationMinutes": 30,
    "endsAt": "2026-04-16T13:30:00Z",
    "meetingUrl": "https://meet.example.com/abc-def-ghi",
    "paymentStatus": "pending",
    "amountCharged": 150.00,
    "currency": "USD",
    "paymentIntent": {
      "clientSecret": "pi_xxx_secret_yyy",
      "paymentIntentId": "pi_xxx"
    },
    "createdAt": "2026-04-15T10:00:00Z"
  }
}
```

#### GET `/api/v1/appointments`
**Query Parameters:**
- `status`: pending | confirmed | completed | cancelled
- `domain`: legal | astrology | medical | education
- `fromDate`: YYYY-MM-DD
- `toDate`: YYYY-MM-DD
- `page`: number
- `limit`: number

**Response 200:**
```json
{
  "data": {
    "items": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440002",
        "bookingReference": "APT-20260415-0001",
        "consultant": {
          "id": "...",
          "firstName": "Sarah",
          "lastName": "Johnson",
          "avatarUrl": "...",
          "domain": "legal"
        },
        "status": "confirmed",
        "scheduledAt": "2026-04-16T13:00:00Z",
        "scheduledAtUserTz": "2026-04-16T09:00:00-04:00",
        "durationMinutes": 30,
        "meetingUrl": "https://meet.example.com/abc-def-ghi",
        "paymentStatus": "paid",
        "amountCharged": 150.00,
        "currency": "USD"
      }
    ],
    "pagination": { "page": 1, "limit": 20, "total": 45, "totalPages": 3 }
  }
}
```

#### GET `/api/v1/appointments/:id`
**Response 200:** Full appointment details

#### PATCH `/api/v1/appointments/:id/reschedule`
**Request Body:**
```json
{
  "newScheduledAt": "2026-04-17T14:00:00Z",
  "timezone": "America/New_York",
  "reason": "Conflict with another meeting"
}
```
**Response 200:** Updated appointment with new time

#### POST `/api/v1/appointments/:id/cancel`
**Request Body:**
```json
{
  "reason": "No longer needed",
  "requestRefund": true
}
```
**Response 200:**
```json
{
  "data": {
    "status": "cancelled",
    "refundStatus": "processing",
    "refundAmount": 150.00,
    "currency": "USD",
    "message": "Appointment cancelled. Refund will be processed within 5-7 business days."
  }
}
```

#### GET `/api/v1/appointments/:id/documents`
**Response 200:** List of documents associated with appointment

---

### Payment Endpoints

#### POST `/api/v1/payments/intent`
**Headers:** `Authorization: Bearer <accessToken>`
**Request Body:**
```json
{
  "amount": 150.00,
  "currency": "USD",
  "type": "appointment",
  "appointmentId": "550e8400-e29b-41d4-a716-446655440002",
  "paymentMethod": "stripe_card",
  "metadata": {
    "consultantId": "550e8400-e29b-41d4-a716-446655440001"
  }
}
```
**Response 201:**
```json
{
  "data": {
    "paymentId": "550e8400-e29b-41d4-a716-446655440003",
    "paymentReference": "PAY-20260415-0001",
    "clientSecret": "pi_xxx_secret_yyy",
    "amount": 150.00,
    "currency": "USD",
    "status": "pending"
  }
}
```

#### POST `/api/v1/payments/:id/confirm`
**Request Body:**
```json
{
  "paymentMethodId": "pm_1234567890"
}
```
**Response 200:**
```json
{
  "data": {
    "paymentId": "550e8400-e29b-41d4-a716-446655440003",
    "status": "succeeded",
    "paidAt": "2026-04-15T10:05:00Z"
  }
}
```

#### GET `/api/v1/payments`
**Query Parameters:**
- `status`: succeeded | failed | refunded
- `fromDate`: YYYY-MM-DD
- `toDate`: YYYY-MM-DD
- `page`: number
- `limit`: number

**Response 200:** Paginated payment history

#### GET `/api/v1/payments/:id/invoice`
**Response 200:**
```json
{
  "data": {
    "invoiceNumber": "INV-2026-00001",
    "issuedAt": "2026-04-15T10:05:00Z",
    "amount": 150.00,
    "taxAmount": 0.00,
    "totalAmount": 150.00,
    "currency": "USD",
    "pdfUrl": "https://cdn.example.com/invoices/INV-2026-00001.pdf",
    "lineItems": [
      { "description": "Legal Consultation - Sarah Johnson", "amount": 150.00 }
    ]
  }
}
```

#### POST `/api/v1/subscriptions`
**Request Body:**
```json
{
  "planName": "monthly_premium",
  "consultantId": "550e8400-e29b-41d4-a716-446655440001",
  "paymentMethodId": "pm_1234567890"
}
```
**Response 201:** Created subscription

#### DELETE `/api/v1/subscriptions/:id`
**Request Body:**
```json
{
  "cancelAtPeriodEnd": true
}
```
**Response 200:** Subscription cancellation confirmation

---

### Document Endpoints

#### POST `/api/v1/documents/upload`
**Headers:** `Authorization: Bearer <accessToken>`, `Content-Type: multipart/form-data`
**Request Body:**
```
file: <binary>
appointmentId: "550e8400-e29b-41d4-a716-446655440002" (optional)
name: "contract_draft.pdf"
```
**Response 201:**
```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440004",
    "name": "contract_draft.pdf",
    "mimeType": "application/pdf",
    "sizeBytes": 245760,
    "version": 1,
    "createdAt": "2026-04-15T10:10:00Z"
  }
}
```

#### GET `/api/v1/documents`
**Query Parameters:**
- `appointmentId`: UUID (optional filter)
- `page`: number
- `limit`: number

**Response 200:** Paginated document list

#### GET `/api/v1/documents/:id/download`
**Response 200:** File stream or presigned URL

#### POST `/api/v1/documents/:id/share`
**Request Body:**
```json
{
  "sharedWithEmail": "consultant@example.com",
  "accessLevel": "download",
  "expiresAt": "2026-05-15T00:00:00Z"
}
```
**Response 201:** Share confirmation

#### DELETE `/api/v1/documents/:id`
**Response 200:** Soft delete confirmation

---

### AI Chat Endpoints

#### POST `/api/v1/ai/sessions`
**Headers:** `Authorization: Bearer <accessToken>`
**Request Body:**
```json
{
  "domain": "legal",
  "title": "Contract Review Help"
}
```
**Response 201:**
```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440005",
    "domain": "legal",
    "title": "Contract Review Help",
    "status": "active",
    "messageCount": 0,
    "createdAt": "2026-04-15T10:15:00Z"
  }
}
```

#### GET `/api/v1/ai/sessions`
**Response 200:**
```json
{
  "data": {
    "items": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440005",
        "domain": "legal",
        "title": "Contract Review Help",
        "messageCount": 12,
        "updatedAt": "2026-04-15T11:00:00Z"
      }
    ]
  }
}
```

#### POST `/api/v1/ai/sessions/:id/messages`
**Request Body:**
```json
{
  "content": "What clauses should I include in a SaaS service agreement?",
  "context": {
    "appointmentId": "550e8400-e29b-41d4-a716-446655440002",
    "consultantId": "550e8400-e29b-41d4-a716-446655440001"
  }
}
```
**Response 200 (streaming or SSE):**
```json
{
  "data": {
    "message": {
      "id": "550e8400-e29b-41d4-a716-446655440006",
      "role": "assistant",
      "content": "For a SaaS service agreement, you should include the following key clauses:\n\n1. **Service Description** - Clear definition of the software service...\n2. **Subscription Terms** - Billing cycle, pricing, and renewal terms...\n3. **Data Privacy** - How user data is collected, stored, and processed...\n4. **Service Level Agreement (SLA)** - Uptime guarantees and remedies...\n5. **Intellectual Property** - Ownership of the software and user data...\n6. **Limitation of Liability** - Caps on damages and exclusions...\n7. **Termination** - Conditions under which either party can terminate...\n\nWould you like me to elaborate on any of these clauses?",
      "tokenCount": 185,
      "modelUsed": "gpt-4-turbo",
      "metadata": {
        "sources": ["prompt_template:legal_contract_review_v2"],
        "disclaimer": "This is AI-generated information and does not constitute legal advice."
      },
      "createdAt": "2026-04-15T10:16:00Z"
    }
  }
}
```

#### DELETE `/api/v1/ai/sessions/:id`
**Response 200:** Session archived

---

### Notification Endpoints

#### GET `/api/v1/notifications`
**Query Parameters:**
- `unreadOnly`: boolean
- `channel`: email | sms | push | in_app
- `page`: number
- `limit`: number

**Response 200:**
```json
{
  "data": {
    "items": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440007",
        "type": "appointment_confirmed",
        "title": "Appointment Confirmed",
        "message": "Your appointment with Sarah Johnson on Apr 16, 2026 at 9:00 AM has been confirmed.",
        "channel": "in_app",
        "priority": "high",
        "readAt": null,
        "metadata": { "appointmentId": "550e8400-e29b-41d4-a716-446655440002" },
        "createdAt": "2026-04-15T10:05:00Z"
      }
    ],
    "pagination": { "page": 1, "limit": 20, "total": 34 },
    "unreadCount": 5
  }
}
```

#### PATCH `/api/v1/notifications/:id/read`
**Response 200:** Marked as read

#### PATCH `/api/v1/notifications/read-all`
**Response 200:** All marked as read

---

### Analytics Endpoints

#### GET `/api/v1/analytics/dashboard`
**Headers:** `Authorization: Bearer <accessToken>` (consultant or admin)
**Query Parameters:**
- `fromDate`: YYYY-MM-DD
- `toDate`: YYYY-MM-DD

**Response 200 (Consultant):**
```json
{
  "data": {
    "period": { "from": "2026-04-01", "to": "2026-04-15" },
    "appointments": {
      "total": 45,
      "completed": 38,
      "cancelled": 4,
      "noShow": 3,
      "completionRate": 84.4
    },
    "revenue": {
      "total": 5700.00,
      "currency": "USD",
      "platformFees": 570.00,
      "netEarnings": 5130.00,
      "pendingPayout": 1200.00
    },
    "clients": {
      "new": 12,
      "returning": 26,
      "total": 38
    },
    "rating": {
      "average": 4.85,
      "count": 38,
      "trend": "+0.15"
    },
    "dailyAppointments": [
      { "date": "2026-04-01", "count": 3 },
      { "date": "2026-04-02", "count": 5 }
    ]
  }
}
```

#### GET `/api/v1/analytics/reports/financial`
**Response 200:** Financial report data

#### GET `/api/v1/analytics/reports/usage`
**Response 200:** Usage report data

#### POST `/api/v1/analytics/reports/export`
**Request Body:**
```json
{
  "reportType": "financial",
  "format": "csv",
  "fromDate": "2026-01-01",
  "toDate": "2026-04-15"
}
```
**Response 200:**
```json
{
  "data": {
    "downloadUrl": "https://cdn.example.com/reports/financial-2026-q1.csv",
    "expiresAt": "2026-04-16T10:00:00Z"
  }
}
```

---

### Admin Endpoints

#### GET `/api/v1/admin/users`
**Headers:** `Authorization: Bearer <accessToken>` (super_admin only)
**Query Parameters:**
- `role`: user | consultant
- `status`: active | suspended | deleted
- `search`: string
- `page`: number
- `limit`: number

**Response 200:** Paginated user list

#### PATCH `/api/v1/admin/users/:id/status`
**Request Body:**
```json
{
  "status": "suspended",
  "reason": "Violation of terms of service"
}
```
**Response 200:** Updated user status

#### GET `/api/v1/admin/consultants/pending`
**Response 200:** Consultants awaiting verification

#### POST `/api/v1/admin/consultants/:id/verify`
**Request Body:**
```json
{
  "status": "verified",
  "notes": "License verified with state bar association."
}
```
**Response 200:** Verification confirmation

#### POST `/api/v1/admin/consultants/:id/reject`
**Request Body:**
```json
{
  "reason": "Invalid license number"
}
```
**Response 200:** Rejection confirmation

#### GET `/api/v1/admin/analytics/overview`
**Response 200:**
```json
{
  "data": {
    "totalUsers": 15420,
    "totalConsultants": 342,
    "totalAppointments": 45230,
    "totalRevenue": 2450000.00,
    "currency": "USD",
    "growth": {
      "users": { "thisMonth": 420, "lastMonth": 380, "percentChange": 10.5 },
      "revenue": { "thisMonth": 185000, "lastMonth": 172000, "percentChange": 7.6 }
    },
    "domainBreakdown": {
      "legal": { "consultants": 120, "appointments": 15230, "revenue": 980000 },
      "astrology": { "consultants": 85, "appointments": 12400, "revenue": 620000 },
      "medical": { "consultants": 78, "appointments": 10200, "revenue": 510000 },
      "education": { "consultants": 59, "appointments": 7400, "revenue": 340000 }
    }
  }
}
```

#### GET `/api/v1/admin/compliance/audit-logs`
**Query Parameters:**
- `userId`: UUID
- `entityType`: string
- `action`: string
- `fromDate`: YYYY-MM-DD
- `toDate`: YYYY-MM-DD
- `page`: number
- `limit`: number

**Response 200:** Paginated audit log entries

#### POST `/api/v1/admin/notifications/system`
**Request Body:**
```json
{
  "title": "Scheduled Maintenance",
  "message": "The platform will undergo maintenance on April 20, 2026 from 2:00-4:00 AM UTC.",
  "targetAudience": "all",
  "channels": ["email", "in_app"],
  "priority": "high"
}
```
**Response 201:** Notification queued

---

### Compliance Endpoints

#### POST `/api/v1/compliance/consent`
**Headers:** `Authorization: Bearer <accessToken>`
**Request Body:**
```json
{
  "consentType": "data_processing",
  "version": "2.1",
  "granted": true
}
```
**Response 201:** Consent recorded

#### DELETE `/api/v1/compliance/consent/:id`
**Response 200:** Consent revoked

#### POST `/api/v1/compliance/data-export`
**Request Body:**
```json
{
  "format": "json",
  "includeAppointments": true,
  "includeDocuments": true,
  "includeChatHistory": true
}
```
**Response 201:**
```json
{
  "data": {
    "requestId": "550e8400-e29b-41d4-a716-446655440008",
    "status": "processing",
    "estimatedCompletionAt": "2026-04-15T12:00:00Z",
    "message": "Your data export is being prepared. You will receive an email when ready."
  }
}
```

#### DELETE `/api/v1/compliance/account-deletion`
**Request Body:**
```json
{
  "confirm": true,
  "reason": "No longer using the service"
}
```
**Response 200:**
```json
{
  "data": {
    "message": "Account deletion scheduled. All personal data will be removed within 30 days per GDPR requirements.",
    "deletionDate": "2026-05-15T00:00:00Z"
  }
}
```

---

## 4.2 GraphQL Schema

```graphql
type Query {
  # Appointments
  appointment(id: ID!): Appointment
  appointments(filter: AppointmentFilterInput, pagination: PaginationInput): AppointmentConnection!

  # Consultants
  consultant(id: ID!): Consultant
  consultants(filter: ConsultantFilterInput, pagination: PaginationInput): ConsultantConnection!

  # User
  me: User!

  # Documents
  documents(appointmentId: ID, pagination: PaginationInput): DocumentConnection!

  # AI
  chatSessions(pagination: PaginationInput): ChatSessionConnection!
  chatSession(id: ID!): ChatSession

  # Analytics
  dashboardAnalytics(fromDate: Date!, toDate: Date!): DashboardAnalytics!
}

type Mutation {
  # Appointments
  createAppointment(input: CreateAppointmentInput!): AppointmentPayload!
  updateAppointment(id: ID!, input: UpdateAppointmentInput!): AppointmentPayload!
  cancelAppointment(id: ID!, input: CancelAppointmentInput!): AppointmentPayload!
  rescheduleAppointment(id: ID!, input: RescheduleAppointmentInput!): AppointmentPayload!

  # Payments
  createPaymentIntent(input: CreatePaymentIntentInput!): PaymentIntentPayload!
  confirmPayment(id: ID!, input: ConfirmPaymentInput!): PaymentPayload!

  # Documents
  uploadDocument(input: UploadDocumentInput!): DocumentPayload!
  shareDocument(documentId: ID!, input: ShareDocumentInput!): DocumentSharePayload!
  deleteDocument(id: ID!): DeletePayload!

  # AI Chat
  createChatSession(input: CreateChatSessionInput!): ChatSessionPayload!
  sendChatMessage(sessionId: ID!, input: ChatMessageInput!): ChatMessagePayload!
  archiveChatSession(id: ID!): DeletePayload!

  # Reviews
  submitReview(input: SubmitReviewInput!): ReviewPayload!
}

type Subscription {
  appointmentUpdated(userId: ID!): Appointment!
  newNotification(userId: ID!): Notification!
  chatMessageReceived(sessionId: ID!): ChatMessage!
}

input CreateAppointmentInput {
  consultantId: ID!
  scheduledAt: DateTime!
  timezone: String!
  notes: String
  paymentMethodId: String!
}

input ConsultantFilterInput {
  domain: Domain
  minRating: Float
  maxPrice: Float
  specialty: String
  available: Boolean
  search: String
}

enum Domain {
  LEGAL
  ASTROLOGY
  MEDICAL
  EDUCATION
}

enum AppointmentStatus {
  PENDING
  CONFIRMED
  IN_PROGRESS
  COMPLETED
  CANCELLED
  NO_SHOW
  RESCHEDULED
}
```

---

# 5. AUTHENTICATION FLOW

## 5.1 Registration Flow
```
1. User submits POST /api/v1/auth/register
   - Email, password, name, timezone, locale, currency
   - Consent flags for terms and privacy policy

2. Backend validates:
   - Email format and uniqueness
   - Password strength (min 8 chars, upper, lower, number, special)
   - Consent flags are true

3. Backend creates:
   - User record with hashed password (bcrypt, cost factor 12)
   - User preferences record with defaults
   - Consent records for terms_of_service and privacy_policy
   - Email verification token (JWT, 24h expiry)

4. Backend sends:
   - Email verification email with token link
   - Welcome notification (in-app)

5. Backend returns:
   - User object (without password)
   - Access token (JWT, 15min expiry)
   - Refresh token (UUID, 30-day expiry, stored hashed)
```

## 5.2 Login Flow
```
1. User submits POST /api/v1/auth/login
   - Email and password
   - Optional 2FA code

2. Backend validates:
   - Email exists and account is active
   - Password matches hash
   - If 2FA enabled, TOTP code is valid

3. If 2FA is enabled and code not provided:
   - Return 403 with { "requiresTwoFactor": true }

4. On success:
   - Update last_login_at and last_login_ip
   - Create new refresh token (rotated)
   - Return access token + refresh token

5. On failure:
   - Increment failed login attempts
   - Lock account after 5 consecutive failures (30-min lockout)
   - Return generic error: "Invalid email or password"
```

## 5.3 Token Refresh Flow
```
1. Client sends POST /api/v1/auth/refresh with refresh token

2. Backend validates:
   - Token hash exists in database
   - Token is not expired
   - Token is not revoked
   - Token chain is valid (rotation tracking)

3. On success:
   - Revoke current refresh token
   - Generate new access token (15min)
   - Generate new refresh token (30-day)
   - Store new refresh token hash
   - Return both tokens

4. On failure (compromised token detection):
   - Revoke entire token chain for user
   - Return 401, forcing re-authentication
```

## 5.4 OAuth Flow (Google)
```
1. User navigates to GET /api/v1/auth/oauth/google

2. Backend redirects to Google OAuth consent screen
   - Scopes: email, profile

3. Google redirects back to /api/v1/auth/oauth/google/callback
   - With authorization code

4. Backend exchanges code for tokens with Google

5. Backend checks if user exists:
   - If exists: Link OAuth account, login
   - If new: Create user account, link OAuth, send welcome email

6. Backend returns:
   - Redirect to dashboard with auth tokens in secure cookie
```

## 5.5 Password Reset Flow
```
1. User submits POST /api/v1/auth/forgot-password with email

2. Backend validates email exists

3. Backend generates reset token (JWT, 1-hour expiry, single-use)

4. Backend sends reset email with link containing token

5. User clicks link, submits POST /api/v1/auth/reset-password
   - Token + new password

6. Backend validates:
   - Token is valid and not expired
   - New password meets strength requirements
   - New password is not same as current

7. Backend:
   - Updates password hash
   - Revokes all existing refresh tokens
   - Returns success

8. User must log in with new password
```

## 5.6 Session Management
```
- Access tokens: JWT, 15-minute expiry, RS256 signed
- Refresh tokens: Opaque UUIDs, 30-day expiry, rotation-based
- Session tracking: Redis-backed for real-time revocation
- Concurrent sessions: Unlimited (configurable)
- Token storage: HttpOnly, Secure, SameSite=Strict cookies
```

---

# 6. RBAC MODEL

## 6.1 Role Hierarchy
```
super_admin (Level 3)
    └── consultant (Level 2)
        └── user (Level 1)
```

## 6.2 Permission Matrix

| Permission | super_admin | consultant | user |
|------------|:-----------:|:----------:|:----:|
| **User Management** |
| view_all_users | ✅ | ❌ | ❌ |
| view_own_profile | ✅ | ✅ | ✅ |
| update_own_profile | ✅ | ✅ | ✅ |
| update_any_user | ✅ | ❌ | ❌ |
| suspend_user | ✅ | ❌ | ❌ |
| delete_user | ✅ | ❌ | ❌ |
| **Consultant Management** |
| apply_as_consultant | ❌ | ✅ | ✅ |
| view_all_consultants | ✅ | ✅ | ✅ |
| update_own_consultant_profile | ❌ | ✅ | ❌ |
| verify_consultant | ✅ | ❌ | ❌ |
| reject_consultant | ✅ | ❌ | ❌ |
| **Appointments** |
| view_all_appointments | ✅ | ❌ | ❌ |
| view_own_appointments | ✅ | ✅ | ✅ |
| book_appointment | ❌ | ❌ | ✅ |
| manage_own_availability | ❌ | ✅ | ❌ |
| cancel_own_appointment | ❌ | ✅ | ✅ |
| cancel_any_appointment | ✅ | ❌ | ❌ |
| reschedule_appointment | ❌ | ✅ | ✅ |
| join_meeting | ❌ | ✅ | ✅ |
| **Payments** |
| view_all_payments | ✅ | ❌ | ❌ |
| view_own_payments | ✅ | ✅ | ✅ |
| view_consultant_earnings | ❌ | ✅ | ❌ |
| process_refund | ✅ | ❌ | ❌ |
| **Documents** |
| upload_documents | ✅ | ✅ | ✅ |
| view_own_documents | ✅ | ✅ | ✅ |
| share_documents | ✅ | ✅ | ✅ |
| view_appointment_documents | ❌ | ✅ | ✅ |
| delete_own_documents | ✅ | ✅ | ✅ |
| **AI Chat** |
| use_ai_chat | ✅ | ✅ | ✅ |
| view_own_chat_history | ✅ | ✅ | ✅ |
| delete_own_chat_history | ✅ | ✅ | ✅ |
| manage_prompt_templates | ✅ | ❌ | ❌ |
| **Reviews** |
| submit_review | ❌ | ❌ | ✅ |
| view_reviews | ✅ | ✅ | ✅ |
| moderate_reviews | ✅ | ❌ | ❌ |
| **Analytics** |
| view_platform_analytics | ✅ | ❌ | ❌ |
| view_consultant_analytics | ❌ | ✅ | ❌ |
| export_reports | ✅ | ✅ | ❌ |
| **Notifications** |
| view_own_notifications | ✅ | ✅ | ✅ |
| send_system_notifications | ✅ | ❌ | ❌ |
| **Compliance** |
| manage_consents | ✅ | ✅ | ✅ |
| request_data_export | ✅ | ✅ | ✅ |
| request_account_deletion | ✅ | ✅ | ✅ |
| view_audit_logs | ✅ | ❌ | ❌ |
| **Admin** |
| manage_platform_settings | ✅ | ❌ | ❌ |
| manage_kyc_records | ✅ | ❌ | ❌ |

## 6.3 Permission Implementation

```typescript
// Permission check decorator usage in NestJS
@Permissions('appointments:book')
@Post()
createAppointment(@CurrentUser() user: UserContext, @Body() dto: CreateAppointmentDto) {
  // Only users with 'appointments:book' permission can access
}

// Guard implementation
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector, private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.get<string[]>('permissions', context.getHandler());
    if (!requiredPermissions) return true;

    const request = context.switchToHttp().getRequest();
    const userId = request.user.id;

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true }
    });

    const userPermissions = PERMISSION_MAP[user.role];
    return requiredPermissions.every(p => userPermissions.includes(p));
  }
}
```

## 6.4 Permission Constants

```typescript
export const PERMISSIONS = {
  // User
  'users:view_all': 'View all users',
  'users:update_any': 'Update any user',
  'users:suspend': 'Suspend users',
  'users:delete': 'Delete users',

  // Consultant
  'consultants:apply': 'Apply as consultant',
  'consultants:verify': 'Verify consultants',
  'consultants:reject': 'Reject consultants',
  'consultants:update_own': 'Update own consultant profile',

  // Appointments
  'appointments:view_all': 'View all appointments',
  'appointments:view_own': 'View own appointments',
  'appointments:book': 'Book appointments',
  'appointments:cancel_own': 'Cancel own appointments',
  'appointments:cancel_any': 'Cancel any appointment',
  'appointments:reschedule': 'Reschedule appointments',
  'appointments:manage_availability': 'Manage availability',

  // Payments
  'payments:view_all': 'View all payments',
  'payments:view_own': 'View own payments',
  'payments:view_earnings': 'View consultant earnings',
  'payments:refund': 'Process refunds',

  // Documents
  'documents:upload': 'Upload documents',
  'documents:view_own': 'View own documents',
  'documents:share': 'Share documents',
  'documents:delete_own': 'Delete own documents',

  // AI
  'ai:use': 'Use AI chat',
  'ai:manage_templates': 'Manage prompt templates',

  // Reviews
  'reviews:submit': 'Submit reviews',
  'reviews:moderate': 'Moderate reviews',

  // Analytics
  'analytics:platform': 'View platform analytics',
  'analytics:consultant': 'View consultant analytics',
  'analytics:export': 'Export reports',

  // Notifications
  'notifications:send_system': 'Send system notifications',

  // Compliance
  'compliance:audit_logs': 'View audit logs',
  'compliance:data_export': 'Request data export',
  'compliance:account_deletion': 'Request account deletion',

  // Admin
  'admin:platform_settings': 'Manage platform settings',
  'admin:kyc': 'Manage KYC records',
} as const;
```

---

# 7. KEY UI SCREENS DESCRIPTION

## 7.1 Public Pages

### Homepage (`/`)
- Hero section with value proposition per domain
- Search bar for consultants with domain filter
- Featured consultants carousel
- Domain cards (Legal, Astrology, Medical, Education)
- Testimonials section
- Trust indicators (total consultations, ratings, consultants)
- CTA: "Get Started" / "Browse Consultants"
- SEO: Meta tags, structured data, Open Graph

### Consultant Listing (`/consultants`)
- Grid/list view toggle
- Filter sidebar: domain, specialty, price range, rating, availability
- Sort dropdown: rating, price, experience, name
- Consultant cards with avatar, name, domain, tagline, rating, price, next available slot
- Pagination with page numbers
- Search bar in header
- Responsive: 1 column mobile, 2 tablet, 3-4 desktop

### Consultant Profile (`/consultants/:id`)
- Header: Avatar, name, domain, tagline, verification badge
- Stats row: rating, total consultations, years experience
- Bio section with expandable text
- Specialties tags
- Availability calendar (FullCalendar integration)
- Time slot picker with timezone selector
- Booking CTA
- Reviews section with pagination
- Review submission form (for users with completed appointments)
- Related consultants section

### Pricing (`/pricing`)
- Plan comparison table (Free, Monthly, Annual)
- Feature checklist per plan
- Per-domain pricing explanation
- FAQ accordion
- CTA buttons

## 7.2 Auth Pages

### Login (`/login`)
- Email/password form with validation
- "Remember me" checkbox
- "Forgot password" link
- OAuth buttons (Google)
- Link to registration
- 2FA input modal (if triggered)

### Register (`/register`)
- Multi-step form:
  - Step 1: Email, password, confirm password
  - Step 2: First name, last name, phone
  - Step 3: Timezone, locale, currency (auto-detected)
  - Step 4: Consent checkboxes (terms, privacy)
- Password strength meter
- OAuth registration option

## 7.3 User Dashboard (`/user`)

### Dashboard Home
- Welcome banner
- Upcoming appointments (next 3)
- Quick actions: Book appointment, Start AI chat, Upload document
- Recent notifications
- Spending summary (current month)

### Appointments (`/user/appointments`)
- Tab view: Upcoming | Past | Cancelled
- Appointment cards with consultant info, date/time (user's timezone), status, meeting link
- Filter by domain, status, date range
- Search by consultant name or booking reference
- Cancel/reschedule actions with confirmation modals

### Bookings (`/user/bookings`)
- FullCalendar view of booked appointments
- Click date to book new appointment
- Color-coded by domain

### Documents (`/user/documents`)
- File upload dropzone with drag-and-drop
- Document list with name, size, date, associated appointment
- Actions: view, download, share, delete
- Filter by appointment
- Storage usage indicator

### Payments (`/user/payments`)
- Payment history table
- Status badges (paid, pending, refunded)
- Invoice download links
- Subscription management card
- Filter by date range, status

### Chat History (`/user/chat-history`)
- Session list with domain, title, last message, date
- Search sessions
- Archive/delete actions

### AI Assistant (`/user/ai-assistant`)
- Full-screen chat interface
- Domain selector at top
- Message bubbles with markdown rendering
- Typing indicator
- Session management sidebar
- Disclaimer banner for domain-specific advice
- Export chat button

### Settings (`/user/settings`)
- Profile editing form
- Password change form
- 2FA setup wizard
- Notification preferences toggles
- Connected OAuth accounts
- Danger zone: account deletion

## 7.4 Consultant Dashboard (`/consultant`)

### Dashboard Home
- Earnings summary (today, this week, this month)
- Today's appointments timeline
- Pending review requests
- Rating trend chart
- Quick actions: Set availability, View clients

### Schedule (`/consultant/schedule`)
- Weekly calendar view
- Click to set availability blocks
- Drag-and-drop availability management
- Exception date management (holidays, time off)
- Timezone display

### Appointments (`/consultant/appointments`)
- Tab view: Today | Upcoming | Past
- Appointment cards with user info, notes, status
- Join meeting button (when active)
- Private notes textarea
- Reschedule/cancel actions

### Earnings (`/consultant/earnings`)
- Revenue chart (line chart, selectable period)
- Earnings breakdown by domain/specialty
- Pending payout amount and date
- Payout history table
- Tax summary

### Clients (`/consultant/clients`)
- Client list with name, total appointments, last seen
- Client detail: appointment history, shared documents, notes
- Search and filter

### Documents (`/consultant/documents`)
- Same as user documents, plus appointment-filtered view
- Bulk share with appointment participants

### Reviews (`/consultant/reviews`)
- Review list with rating, comment, date
- Response capability
- Rating distribution chart

### Analytics (`/consultant/analytics`)
- Appointments chart
- Revenue chart
- Client retention metrics
- Export reports

## 7.5 Admin Dashboard (`/admin`)

### Dashboard Home
- Platform KPIGs: total users, consultants, appointments, revenue
- Growth charts (users, revenue)
- Domain breakdown cards
- Recent activity feed
- System health indicators

### Users (`/admin/users`)
- Data table with search, filters (role, status)
- Bulk actions: suspend, activate
- User detail drawer with full profile
- Activity log per user

### Consultants (`/admin/consultants`)
- Pending verification queue
- Verified consultants list
- Verification detail view: documents, license info, bio
- Approve/reject actions with notes
- Consultant performance metrics

### Appointments (`/admin/appointments`)
- All appointments table
- Filter by domain, status, date, consultant
- Appointment detail view
- Manual status override (with audit log)

### Payments (`/admin/payments`)
- Revenue overview
- Payment status breakdown
- Refund management
- Platform fee configuration
- Tax configuration

### Reports (`/admin/reports`)
- Financial reports with date range picker
- Usage reports
- Consultant performance reports
- Export to CSV/PDF/Excel

### Compliance (`/admin/compliance`)
- Consent management
- Data export request queue
- Account deletion queue
- Audit log viewer with advanced filters

### Settings (`/admin/settings`)
- Platform configuration
- Email template editor
- Notification template editor
- Payment gateway configuration
- AI model configuration
- Feature flags

---

# 8. AI INTEGRATION ARCHITECTURE

## 8.1 Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    Frontend Chat UI                          │
│  - React chat component with streaming support              │
│  - Markdown rendering (react-markdown)                      │
│  - Code syntax highlighting                                 │
│  - Typing indicator with SSE                                │
└────────────────────────┬────────────────────────────────────┘
                         │ WebSocket / SSE
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                  AI Module (NestJS)                          │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │ AI Controller│  │ AI Service   │  │ LLM Service  │      │
│  │              │  │              │  │              │      │
│  │ POST /sess   │─▶│ orchestrate  │─▶│ generate     │      │
│  │ POST /msg    │  │ validate     │  │ stream       │      │
│  │ GET /sess    │  │ enrich       │  │ count_tokens │      │
│  └──────────────┘  └──────┬───────┘  └──────┬───────┘      │
│                           │                 │               │
│  ┌──────────────┐  ┌──────▼───────┐  ┌──────▼───────┐      │
│  │ Context Svc  │  │ Prompt Svc   │  │ Domain       │      │
│  │              │  │              │  │ Handlers     │      │
│  │ get_history  │  │ get_template │  │ legal.handler│      │
│  │ get_docs     │  │ fill_vars    │  │ astro.handler│      │
│  │ get_appt_ctx │  │ cache        │  │ med.handler  │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐                         │
│  │ RAG Service  │  │ Safety Filter│                         │
│  │              │  │              │                         │
│  │ embed_query  │  │ filter_input │                         │
│  │ search_docs  │  │ filter_output│                         │
│  │ build_context│  │ disclaimers  │                         │
│  └──────────────┘  └──────────────┘                         │
└────────────────────────┬────────────────────────────────────┘
                         │ HTTPS
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                    LLM Providers                              │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │ OpenAI API   │  │ OpenRouter   │  │ Local LLM    │      │
│  │ gpt-4-turbo  │  │ multi-model  │  │ Ollama/vLLM  │      │
│  │ gpt-3.5-turbo│  │ fallback     │  │ self-hosted  │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
└─────────────────────────────────────────────────────────────┘
```

## 8.2 Prompt Engineering Layer

### Prompt Template Structure
```json
{
  "name": "legal_contract_review_v2",
  "domain": "legal",
  "system_prompt": "You are an expert legal consultant specializing in {specialty}. Your role is to provide accurate, helpful information about {topic}. Always include a disclaimer that your responses do not constitute formal legal advice. Be concise but thorough. Use clear language accessible to non-lawyers. Reference relevant legal principles when applicable.",
  "variables": ["specialty", "topic"],
  "temperature": 0.3,
  "max_tokens": 1024,
  "model": "gpt-4-turbo",
  "safety_rules": ["no_specific_legal_advice", "always_disclaimer", "jurisdiction_aware"]
}
```

### Domain-Specific System Prompts

**Legal:**
```
You are a legal consultant AI specializing in {specialty}. Provide general legal information and guidance. 
IMPORTANT: Always state that your responses are for informational purposes only and do not constitute legal advice. 
Recommend consulting a licensed attorney for specific legal matters. Be aware of jurisdiction differences.
```

**Astrology:**
```
You are an astrology consultant AI. Provide astrology readings and insights based on {aspect}. 
Be respectful of different belief systems. Use established astrological frameworks. 
Acknowledge that astrology is a belief system and not scientifically proven.
```

**Medical:**
```
You are a medical information AI assistant. Provide general health information based on {condition}. 
CRITICAL: Always include a medical disclaimer. State that you are not a substitute for professional medical advice, 
diagnosis, or treatment. Never diagnose conditions. Recommend seeing a healthcare provider for medical concerns.
Do not provide emergency guidance - direct users to emergency services for urgent situations.
```

**Education:**
```
You are an educational tutor AI specializing in {subject}. Provide clear explanations, examples, and practice suggestions. 
Adapt your explanations to the user's level ({level}). Encourage learning and critical thinking. 
Provide step-by-step solutions when appropriate.
```

## 8.3 Context Memory Implementation

```typescript
// Context enrichment pipeline
async buildContext(sessionId: string, userMessage: string): Promise<AIContext> {
  const session = await this.getSession(sessionId);
  
  // 1. Get recent conversation history (last 10 messages)
  const history = await this.getRecentMessages(sessionId, 10);
  
  // 2. Get user context
  const userContext = await this.getUserContext(session.userId);
  
  // 3. Get domain-specific context
  const domainContext = await this.getDomainContext(session.domain);
  
  // 4. Get RAG-relevant documents (if enabled)
  const ragContext = session.domain === 'medical' 
    ? await this.ragService.searchMedicalDocs(userMessage)
    : null;
  
  // 5. Get appointment context (if linked)
  const appointmentContext = userMessage.appointmentId
    ? await this.getAppointmentContext(userMessage.appointmentId)
    : null;
  
  return {
    systemPrompt: this.promptService.getTemplate(session.domain),
    history: history.map(m => ({ role: m.role, content: m.content })),
    userContext,
    domainContext,
    ragContext,
    appointmentContext,
    currentMessage: userMessage
  };
}
```

## 8.4 RAG Implementation

```typescript
// RAG Service for domain-specific knowledge retrieval
@Injectable()
export class RagService {
  private embeddingModel = 'text-embedding-3-small';
  private vectorStore: ElasticSearch;

  async indexDocument(domain: string, content: string, metadata: Record<string, any>): Promise<void> {
    const embedding = await this.generateEmbedding(content);
    await this.vectorStore.index({
      index: `rag_${domain}`,
      document: {
        content,
        embedding,
        metadata,
        createdAt: new Date()
      }
    });
  }

  async search(domain: string, query: string, topK: number = 5): Promise<RagResult[]> {
    const queryEmbedding = await this.generateEmbedding(query);
    
    const results = await this.vectorStore.search({
      index: `rag_${domain}`,
      knn: {
        field: 'embedding',
        query_vector: queryEmbedding,
        k: topK,
        num_candidates: topK * 2
      }
    });

    return results.hits.map(hit => ({
      content: hit._source.content,
      score: hit._score,
      metadata: hit._source.metadata
    }));
  }

  private async generateEmbedding(text: string): Promise<number[]> {
    const response = await openai.embeddings.create({
      model: this.embeddingModel,
      input: text,
      encoding_format: 'float'
    });
    return response.data[0].embedding;
  }
}
```

## 8.5 Safety & Compliance Filters

```typescript
// Input/Output filtering for safety
@Injectable()
export class SafetyFilterService {
  private blockedPatterns = [
    /emergency.*call.*911/i,  // Redirect to proper emergency
    /diagnose.*condition/i,    // Medical diagnosis blocking
    /guaranteed.*outcome/i,    // Guarantee blocking
  ];

  async filterInput(message: string, domain: string): Promise<SafetyResult> {
    // Check for blocked patterns
    for (const pattern of this.blockedPatterns) {
      if (pattern.test(message)) {
        return { blocked: true, reason: 'Safety policy violation' };
      }
    }

    // Domain-specific validation
    if (domain === 'medical') {
      if (this.containsSymptomDescription(message)) {
        return { 
          blocked: false, 
          requiresDisclaimer: true,
          disclaimer: 'I can provide general health information, but I cannot diagnose conditions. Please consult a healthcare provider for medical advice.'
        };
      }
    }

    return { blocked: false };
  }

  async filterOutput(response: string, domain: string): Promise<string> {
    // Add domain-specific disclaimers
    if (domain === 'legal' && !response.includes('not legal advice')) {
      response += '\n\n*Disclaimer: This information is for educational purposes only and does not constitute legal advice.*';
    }
    
    if (domain === 'medical' && !response.includes('not medical advice')) {
      response += '\n\n*Disclaimer: This information is for educational purposes only and does not constitute medical advice. Consult a healthcare provider for medical guidance.*';
    }

    return response;
  }
}
```

## 8.6 Token Management & Cost Control

```typescript
// Token usage tracking and limits
@Injectable()
export class TokenBudgetService {
  // Per-user daily token limits
  private limits = {
    user: { daily: 10000, monthly: 200000 },
    consultant: { daily: 20000, monthly: 500000 },
    admin: { daily: 50000, monthly: 1000000 }
  };

  async checkBudget(userId: string, estimatedTokens: number): Promise<boolean> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    const today = startOfDay(new Date());
    const monthStart = startOfMonth(new Date());

    const dailyUsage = await this.getUsage(userId, today, endOfDay(today));
    const monthlyUsage = await this.getUsage(userId, monthStart, endOfMonth(today));

    const limit = this.limits[user.role];
    
    return (dailyUsage + estimatedTokens <= limit.daily) &&
           (monthlyUsage + estimatedTokens <= limit.monthly);
  }

  async recordUsage(sessionId: string, tokens: number): Promise<void> {
    await this.prisma.aiChatSession.update({
      where: { id: sessionId },
      data: { tokenUsage: { increment: tokens } }
    });
  }
}
```

---

# 9. DEVOPS & DEPLOYMENT PLAN

## 9.1 Docker Configuration

### Backend Dockerfile
```dockerfile
# Build stage
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY prisma/ ./prisma/
RUN npm ci --only=production && npm cache clean --force
COPY . .
RUN npm run build

# Production stage
FROM node:22-alpine AS production
WORKDIR /app

RUN addgroup -g 1001 -S nodejs && \
    adduser -S nestjs -u 1001

COPY --from=builder --chown=nestjs:nodejs /app/dist ./dist
COPY --from=builder --chown=nestjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nestjs:nodejs /app/package.json ./
COPY --from=builder --chown=nestjs:nodejs /app/prisma ./prisma

USER nestjs

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3001/health || exit 1

CMD ["node", "dist/main.js"]
```

### Frontend Dockerfile
```dockerfile
# Build stage
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci && npm cache clean --force
COPY . .
RUN npm run build

# Production stage
FROM node:22-alpine AS production
WORKDIR /app
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

EXPOSE 3000
ENV NODE_ENV=production

CMD ["node", "server.js"]
```

### Worker Dockerfile
```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci && npm cache clean --force
COPY . .
RUN npm run build

CMD ["node", "dist/index.js"]
```

## 9.2 Docker Compose (Development)

```yaml
version: '3.9'

services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: consultancy_platform
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: dev_password_123
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  elasticsearch:
    image: elasticsearch:8.12.0
    environment:
      - discovery.type=single-node
      - xpack.security.enabled=false
      - ES_JAVA_OPTS=-Xms512m -Xmx512m
    ports:
      - "9200:9200"
    volumes:
      - elasticsearch_data:/usr/share/elasticsearch/data

  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile.dev
    ports:
      - "3001:3001"
    environment:
      - DATABASE_URL=postgresql://postgres:dev_password_123@postgres:5432/consultancy_platform
      - REDIS_URL=redis://redis:6379
      - NODE_ENV=development
    volumes:
      - ./backend:/app
      - /app/node_modules
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile.dev
    ports:
      - "3000:3000"
    environment:
      - NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1
    volumes:
      - ./frontend:/app
      - /app/node_modules
      - /app/.next
    depends_on:
      - backend

  worker:
    build:
      context: ./worker
      dockerfile: Dockerfile.dev
    environment:
      - DATABASE_URL=postgresql://postgres:dev_password_123@postgres:5432/consultancy_platform
      - REDIS_URL=redis://redis:6379
    volumes:
      - ./worker:/app
      - /app/node_modules
    depends_on:
      - redis

volumes:
  postgres_data:
  redis_data:
  elasticsearch_data:
```

## 9.3 CI/CD Pipeline (GitHub Actions)

```yaml
name: CI/CD Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

env:
  NODE_VERSION: '22'
  REGISTRY: ghcr.io

jobs:
  # Backend Tests
  backend-test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_PASSWORD: test_password
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
      redis:
        image: redis:7-alpine
        ports:
          - 6379:6379
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'npm'
          cache-dependency-path: backend/package-lock.json
      
      - name: Install dependencies
        working-directory: backend
        run: npm ci
      
      - name: Run linter
        working-directory: backend
        run: npm run lint
      
      - name: Run type check
        working-directory: backend
        run: npm run type-check
      
      - name: Run tests
        working-directory: backend
        env:
          DATABASE_URL: postgresql://postgres:test_password@localhost:5432/test_db
          REDIS_URL: redis://localhost:6379
        run: npm run test:cov
      
      - name: Upload coverage
        uses: codecov/codecov-action@v4
        with:
          directory: backend/coverage

  # Frontend Tests
  frontend-test:
    runs-on: ubuntu-latest
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'npm'
          cache-dependency-path: frontend/package-lock.json
      
      - name: Install dependencies
        working-directory: frontend
        run: npm ci
      
      - name: Run linter
        working-directory: frontend
        run: npm run lint
      
      - name: Run type check
        working-directory: frontend
        run: npm run type-check
      
      - name: Run tests
        working-directory: frontend
        run: npm run test
      
      - name: Build
        working-directory: frontend
        run: npm run build

  # Build and Push Docker Images
  build-and-push:
    needs: [backend-test, frontend-test]
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    
    strategy:
      matrix:
        service: [backend, frontend, worker]
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Log in to Container Registry
        uses: docker/login-action@v3
        with:
          registry: ${{ env.REGISTRY }}
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      
      - name: Extract metadata
        id: meta
        uses: docker/metadata-action@v5
        with:
          images: ${{ env.REGISTRY }}/${{ github.repository }}/${{ matrix.service }}
          tags: |
            type=sha
            type=ref,event=branch
            type=semver,pattern={{version}}
      
      - name: Build and push
        uses: docker/build-push-action@v5
        with:
          context: ./${{ matrix.service }}
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          cache-from: type=gha
          cache-to: type=gha,mode=max

  # Deploy to Production
  deploy-production:
    needs: build-and-push
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: us-east-1
      
      - name: Update ECS service
        run: |
          aws ecs update-service \
            --cluster production \
            --service consultancy-platform \
            --force-new-deployment
      
      - name: Run database migrations
        run: |
          aws ecs run-task \
            --cluster production \
            --task-definition migrations \
            --launch-type FARGATE \
            --network-configuration "..."
      
      - name: Health check
        run: |
          for i in {1..30}; do
            if curl -sf https://api.platform.com/health; then
              echo "Deployment successful"
              exit 0
            fi
            sleep 10
          done
          echo "Deployment failed - health check timeout"
          exit 1
```

## 9.4 Kubernetes Deployment (Production)

### Backend Deployment
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: backend
  namespace: consultancy-platform
spec:
  replicas: 3
  selector:
    matchLabels:
      app: backend
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  template:
    metadata:
      labels:
        app: backend
    spec:
      containers:
        - name: backend
          image: ghcr.io/consultancy-platform/backend:latest
          ports:
            - containerPort: 3001
          envFrom:
            - configMapRef:
                name: backend-config
            - secretRef:
                name: backend-secrets
          resources:
            requests:
              cpu: 250m
              memory: 512Mi
            limits:
              cpu: 1000m
              memory: 1Gi
          livenessProbe:
            httpGet:
              path: /health
              port: 3001
            initialDelaySeconds: 30
            periodSeconds: 10
          readinessProbe:
            httpGet:
              path: /health
              port: 3001
            initialDelaySeconds: 10
            periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: backend
  namespace: consultancy-platform
spec:
  selector:
    app: backend
  ports:
    - port: 80
      targetPort: 3001
  type: ClusterIP
```

### Ingress Configuration
```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: platform-ingress
  namespace: consultancy-platform
  annotations:
    kubernetes.io/ingress.class: nginx
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/rate-limit: "100"
    nginx.ingress.kubernetes.io/rate-limit-window: "1m"
spec:
  tls:
    - hosts:
        - platform.example.com
        - api.platform.example.com
      secretName: platform-tls
  rules:
    - host: platform.example.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: frontend
                port:
                  number: 80
    - host: api.platform.example.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: backend
                port:
                  number: 80
```

## 9.5 Environment Configuration

### Backend `.env.example`
```env
# Application
NODE_ENV=production
PORT=3001
APP_URL=https://api.platform.example.com
APP_SECRET=your-256-bit-secret-key-here

# Database
DATABASE_URL=postgresql://user:password@postgres:5432/consultancy_platform
DATABASE_POOL_SIZE=20
DATABASE_SSL=true

# Redis
REDIS_URL=redis://redis:6379
REDIS_TLS=true

# ElasticSearch
ELASTICSEARCH_URL=https://elasticsearch:9200

# JWT
JWT_ACCESS_SECRET=your-access-secret
JWT_REFRESH_SECRET=your-refresh-secret
JWT_ACCESS_EXPIRATION=15m
JWT_REFRESH_EXPIRATION=30d

# OAuth
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret

# Storage (AWS S3)
AWS_ACCESS_KEY_ID=your-aws-key
AWS_SECRET_ACCESS_KEY=your-aws-secret
AWS_REGION=us-east-1
AWS_S3_BUCKET=platform-documents
AWS_S3_ENCRYPTION=true

# Email (SendGrid)
SENDGRID_API_KEY=your-sendgrid-key
EMAIL_FROM=noreply@platform.example.com

# SMS (Twilio)
TWILIO_ACCOUNT_SID=your-twilio-sid
TWILIO_AUTH_TOKEN=your-twilio-token
TWILIO_PHONE_NUMBER=+1234567890

# Payments (Stripe)
STRIPE_SECRET_KEY=sk_live_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx
STRIPE_CURRENCY=usd

# Payments (Razorpay)
RAZORPAY_KEY_ID=rzp_live_xxx
RAZORPAY_KEY_SECRET=your-razorpay-secret

# AI (OpenAI)
OPENAI_API_KEY=sk-xxx
OPENAI_MODEL=gpt-4-turbo
OPENAI_EMBEDDING_MODEL=text-embedding-3-small

# AI (OpenRouter - fallback)
OPENROUTER_API_KEY=sk-or-xxx
OPENROUTER_MODEL=anthropic/claude-3-opus

# Rate Limiting
RATE_LIMIT_TTL=60
RATE_LIMIT_MAX=100

# CORS
CORS_ORIGINS=https://platform.example.com,https://www.platform.example.com

# Logging
LOG_LEVEL=info
LOG_FORMAT=json
SENTRY_DSN=https://xxx@sentry.io/xxx
```

### Frontend `.env.example`
```env
# API
NEXT_PUBLIC_API_URL=https://api.platform.example.com/api/v1
NEXT_PUBLIC_WS_URL=wss://api.platform.example.com

# OAuth
NEXTAUTH_URL=https://platform.example.com
NEXTAUTH_SECRET=your-nextauth-secret

# Google OAuth
GOOGLE_CLIENT_ID=your-google-client-id

# Analytics
NEXT_PUBLIC_GA_ID=G-XXXXXXXXXX

# Feature Flags
NEXT_PUBLIC_AI_CHAT_ENABLED=true
NEXT_PUBLIC_PAYMENT_ENABLED=true

# Sentry
NEXT_PUBLIC_SENTRY_DSN=https://xxx@sentry.io/xxx
```

---

# 10. STEP-BY-STEP IMPLEMENTATION ROADMAP

## Phase 1: Foundation (Weeks 1-3)

### Week 1: Project Setup
- [ ] Initialize monorepo structure
- [ ] Configure backend (NestJS) with TypeScript
- [ ] Configure frontend (Next.js 15) with TypeScript
- [ ] Set up Prisma with PostgreSQL schema
- [ ] Configure Docker Compose for local development
- [ ] Set up ESLint, Prettier, Husky pre-commit hooks
- [ ] Configure CI pipeline (GitHub Actions)
- [ ] Set up environment configuration system

### Week 2: Authentication & Users
- [ ] Implement User entity and CRUD operations
- [ ] Implement JWT authentication (access + refresh tokens)
- [ ] Implement token rotation mechanism
- [ ] Implement password hashing (bcrypt)
- [ ] Implement registration endpoint with validation
- [ ] Implement login endpoint with rate limiting
- [ ] Implement refresh token endpoint
- [ ] Implement logout endpoint
- [ ] Implement OAuth (Google) integration
- [ ] Implement password reset flow
- [ ] Create login/register UI pages
- [ ] Implement auth state management (Zustand)
- [ ] Create protected route wrapper

### Week 3: RBAC & User Profiles
- [ ] Implement RBAC guards and decorators
- [ ] Implement role-based permission matrix
- [ ] Implement user profile CRUD
- [ ] Implement user preferences management
- [ ] Implement avatar upload (S3)
- [ ] Implement 2FA setup flow
- [ ] Create user settings UI
- [ ] Implement audit logging interceptor
- [ ] Create consent management system

## Phase 2: Core Features (Weeks 4-7)

### Week 4: Consultant Management
- [ ] Implement Consultant entity and relations
- [ ] Implement consultant registration flow
- [ ] Implement specialty management
- [ ] Implement availability scheduling
- [ ] Implement availability exceptions
- [ ] Implement consultant search with filters
- [ ] Implement consultant profile page
- [ ] Create consultant listing UI
- [ ] Create consultant profile UI
- [ ] Implement consultant application review (admin)

### Week 5: Appointment System
- [ ] Implement Appointment entity
- [ ] Implement booking reference generation
- [ ] Implement time slot calculation service
- [ ] Implement timezone conversion service
- [ ] Implement appointment booking flow
- [ ] Implement appointment cancellation logic
- [ ] Implement rescheduling logic
- [ ] Implement availability conflict detection
- [ ] Create booking calendar UI (FullCalendar)
- [ ] Create time slot picker component
- [ ] Create appointment list UI

### Week 6: Payment Integration
- [ ] Implement Payment entity
- [ ] Implement Stripe integration
- [ ] Implement Razorpay integration
- [ ] Implement payment intent creation
- [ ] Implement payment confirmation flow
- [ ] Implement webhook handlers
- [ ] Implement invoice generation (PDF)
- [ ] Implement tax calculation service
- [ ] Implement subscription management
- [ ] Create payment form UI
- [ ] Create payment history UI
- [ ] Create invoice viewer

### Week 7: Document Management
- [ ] Implement Document entity
- [ ] Implement document versioning
- [ ] Implement S3 storage service
- [ ] Implement file encryption (AES-256)
- [ ] Implement document sharing
- [ ] Implement presigned URL generation
- [ ] Implement file type validation
- [ ] Create file upload component
- [ ] Create document list UI
- [ ] Create document viewer

## Phase 3: Communication & AI (Weeks 8-10)

### Week 8: Notifications
- [ ] Implement Notification entity
- [ ] Implement email service (SendGrid)
- [ ] Implement SMS service (Twilio)
- [ ] Implement in-app notifications
- [ ] Implement notification preferences
- [ ] Implement notification queue (Bull/Redis)
- [ ] Create email templates (Handlebars)
- [ ] Implement appointment reminder scheduler
- [ ] Create notification bell/dropdown UI
- [ ] Implement WebSocket notification gateway

### Week 9: AI Chat Foundation
- [ ] Implement AI Chat Session entity
- [ ] Implement AI Chat Message entity
- [ ] Implement LLM service (OpenAI)
- [ ] Implement prompt template system
- [ ] Implement context building pipeline
- [ ] Implement chat session management
- [ ] Create chat interface UI
- [ ] Implement streaming responses (SSE)
- [ ] Implement typing indicator

### Week 10: AI Advanced Features
- [ ] Implement domain-specific handlers
- [ ] Implement RAG service with ElasticSearch
- [ ] Implement safety filter pipeline
- [ ] Implement token budget management
- [ ] Implement conversation summarization
- [ ] Create domain selector UI
- [ ] Implement chat history UI
- [ ] Add disclaimers per domain
- [ ] Implement chat export functionality

## Phase 4: Dashboards & Analytics (Weeks 11-13)

### Week 11: User Dashboard
- [ ] Create user dashboard home page
- [ ] Implement upcoming appointments widget
- [ ] Implement quick actions section
- [ ] Implement recent notifications widget
- [ ] Create bookings calendar view
- [ ] Implement spending summary
- [ ] Create chat history page
- [ ] Implement document management page

### Week 12: Consultant Dashboard
- [ ] Create consultant dashboard home
- [ ] Implement earnings summary widget
- [ ] Implement today's appointments timeline
- [ ] Implement rating trend chart
- [ ] Create schedule management page
- [ ] Create earnings detail page
- [ ] Create client management page
- [ ] Create reviews management page
- [ ] Implement consultant analytics

### Week 13: Admin Dashboard & Reports
- [ ] Create admin dashboard home
- [ ] Implement platform KPIs widgets
- [ ] Implement user management page
- [ ] Implement consultant verification queue
- [ ] Implement platform analytics
- [ ] Create financial reports page
- [ ] Create usage reports page
- [ ] Implement report export (CSV/PDF)
- [ ] Create audit log viewer
- [ ] Implement system notification sender

## Phase 5: Polish & Production (Weeks 14-16)

### Week 14: Internationalization & Accessibility
- [ ] Set up next-intl configuration
- [ ] Create translation files for all locales
- [ ] Implement language switcher
- [ ] Implement locale-based formatting
- [ ] Implement multi-currency display
- [ ] Add ARIA labels to all interactive elements
- [ ] Implement keyboard navigation
- [ ] Add skip navigation links
- [ ] Test with screen readers
- [ ] Ensure color contrast compliance

### Week 15: Performance & Security
- [ ] Implement API response caching (Redis)
- [ ] Implement database query optimization
- [ ] Implement image optimization
- [ ] Implement code splitting analysis
- [ ] Implement CDN configuration
- [ ] Run security audit (npm audit)
- [ ] Implement rate limiting per endpoint
- [ ] Implement input sanitization
- [ ] Set up WAF rules
- [ ] Run penetration testing
- [ ] Implement Sentry error tracking

### Week 16: Deployment & Monitoring
- [ ] Set up production infrastructure
- [ ] Configure Kubernetes manifests
- [ ] Set up monitoring (Prometheus + Grafana)
- [ ] Set up log aggregation (ELK Stack)
- [ ] Configure auto-scaling policies
- [ ] Set up backup strategy
- [ ] Configure disaster recovery
- [ ] Run load testing
- [ ] Create runbook documentation
- [ ] Final security review
- [ ] Production deployment

## Phase 6: Post-Launch (Weeks 17+)

### Week 17+: Iteration & Enhancement
- [ ] Monitor production metrics
- [ ] Gather user feedback
- [ ] Fix production bugs
- [ ] Implement requested features
- [ ] Add video meeting integration
- [ ] Implement calendar sync (Google, Outlook)
- [ ] Add referral program
- [ ] Implement affiliate system
- [ ] Add mobile app (React Native)
- [ ] Implement advanced AI features
- [ ] Add multi-tenant support
- [ ] Implement white-label capability

---

# APPENDIX A: Technology Stack Summary

| Layer | Technology | Version | Purpose |
|-------|-----------|---------|---------|
| Frontend Framework | Next.js | 15.x | SSR/SSG React framework |
| UI Library | React | 19.x | Component library |
| Styling | TailwindCSS | 3.4+ | Utility-first CSS |
| Components | shadcn/ui | latest | Accessible component primitives |
| State Management | Zustand | 5.x | Client state |
| Server State | TanStack Query | 5.x | API state management |
| Forms | react-hook-form | 7.x | Form handling |
| Validation | Zod | 3.x | Schema validation |
| i18n | next-intl | 3.x | Internationalization |
| Calendar | FullCalendar | 6.x | Appointment scheduling |
| Rich Text | Tiptap | 2.x | Content editing |
| Backend Framework | NestJS | 11.x | Node.js framework |
| Language | TypeScript | 5.x | Type safety |
| ORM | Prisma | 6.x | Database ORM |
| Database | PostgreSQL | 16.x | Primary database |
| Cache | Redis | 7.x | Caching, queues, sessions |
| Search | ElasticSearch | 8.x | Full-text search, RAG |
| API | REST + GraphQL | - | API protocols |
| Real-time | WebSocket | - | Live updates |
| Auth | JWT + Passport | - | Authentication |
| Queue | BullMQ | 5.x | Job processing |
| File Storage | AWS S3 | - | Document storage |
| Email | SendGrid | - | Email delivery |
| SMS | Twilio | - | SMS delivery |
| Payments | Stripe | - | Payment processing |
| Payments | Razorpay | - | Payment processing (India) |
| AI | OpenAI API | - | LLM integration |
| AI | OpenRouter | - | Multi-model fallback |
| Monitoring | Sentry | - | Error tracking |
| Monitoring | Prometheus | - | Metrics |
| Logging | Winston | - | Application logging |
| Container | Docker | - | Containerization |
| Orchestration | Kubernetes | - | Container orchestration |
| CI/CD | GitHub Actions | - | Pipeline automation |
| Web Server | Nginx | - | Reverse proxy |
| TLS | Let's Encrypt | - | SSL certificates |

---

# APPENDIX B: Security Checklist

- [ ] HTTPS enforced everywhere (HSTS)
- [ ] Password hashing with bcrypt (cost 12)
- [ ] JWT tokens with RS256 signing
- [ ] Refresh token rotation
- [ ] HttpOnly, Secure, SameSite cookies
- [ ] CSRF protection
- [ ] Rate limiting on all auth endpoints
- [ ] Account lockout after failed attempts
- [ ] Input validation on all endpoints
- [ ] SQL injection prevention (parameterized queries)
- [ ] XSS prevention (content security policy)
- [ ] File upload validation (type, size, content)
- [ ] Encrypted file storage (AES-256)
- [ ] Encrypted data in transit (TLS 1.3)
- [ ] Audit logging for all sensitive operations
- [ ] Regular dependency audits
- [ ] Secrets management (AWS Secrets Manager)
- [ ] Database encryption at rest
- [ ] GDPR compliance (data export, deletion)
- [ ] HIPAA-like controls for medical module
- [ ] Regular security penetration testing

---

# APPENDIX C: Performance Targets

| Metric | Target |
|--------|--------|
| API Response Time (p50) | < 100ms |
| API Response Time (p95) | < 500ms |
| API Response Time (p99) | < 1000ms |
| Page Load (FCP) | < 1.5s |
| Page Load (LCP) | < 2.5s |
| Time to Interactive | < 3.5s |
| Database Query Time (p95) | < 50ms |
| Cache Hit Rate | > 80% |
| Uptime SLA | 99.9% |
| Concurrent Users | 10,000+ |
| Daily Appointments | 50,000+ |
| File Upload Max Size | 50MB |
| AI Response Time (p50) | < 3s |
| AI Response Time (p95) | < 8s |

---

Document Version: 1.0.0
Last Updated: 2026-04-15
Author: Principal Architect Team
Status: Implementation-Ready
