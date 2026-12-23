# Consultancy Platform (astropro)

A full-stack consultancy platform: NestJS API + Next.js frontend, backed by PostgreSQL and Redis.

## 🏗️ Architecture

- **Frontend**: Next.js 15 (React 19) with TypeScript, TailwindCSS
- **Backend**: NestJS 10 with TypeScript, Prisma ORM
- **Database**: PostgreSQL 16, Redis 7
- **Authentication**: JWT + refresh-token rotation with reuse detection, httpOnly cookies + Bearer support
- **Infrastructure**: Docker Compose (dev + prod overlays), GitHub Actions CI

## 🚀 Quick Start

### Prerequisites
- Node.js 22+
- Docker & Docker Compose
- PostgreSQL 16 (or use Docker)
- Redis 7 (or use Docker)

### 🎯 Easiest Way — Automated Local Testing

**Run the automated setup script:**

```bash
./setup-local.sh
```

This starts all services, runs migrations, seeds an admin user, and prints URLs/credentials.

**Demo credentials:**
- Email: `admin@example.com`
- Password: `DevAdmin2024!`

**Frontend:** http://localhost:3000  
**Backend API:** http://localhost:3001/api/v1  
**Login page:** http://localhost:3000/login

👉 **See [LOCAL_TESTING.md](./LOCAL_TESTING.md) for complete testing guide.**

---

### Manual Development Setup

```bash
# 1. Install dependencies
make install

# 2. Set up environment variables
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
# Edit .env files with your configuration

# 3. Start infrastructure (Postgres + Redis)
docker compose up -d postgres redis

# 4. Run database migrations
make db-migrate

# 5. Seed database (optional)
make db-seed

# 6. Start development servers
make dev
```

### Access Points
- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:3001/api/v1
- **Health Check**: http://localhost:3001/api/v1/health
- **Prisma Studio**: `make db-studio`

## 📁 Project Structure

```
astropro/
├── backend/            # NestJS API (src/, prisma/, Dockerfile)
├── frontend/           # Next.js app (src/app/, src/components/, Dockerfile)
├── docker-compose.yml          # Development services
├── docker-compose.override.yml # Local traefik proxy overrides
├── docker-compose.prod.yml     # Production overlay (secrets, no exposed ports)
├── Makefile
└── .github/workflows/ci.yml    # CI: typecheck, tests, builds, docker build
```

## 🔧 Available Commands

| Command | Description |
|---------|-------------|
| `make help` | Show all available commands |
| `make install` | Install all dependencies |
| `make dev` | Start postgres/redis + backend/frontend locally |
| `make dev-up` / `make dev-down` | Start/stop all Docker services |
| `make db-migrate` | Run database migrations |
| `make db-seed` | Seed the database |
| `make db-studio` | Open Prisma Studio |
| `make test` | Run all tests |
| `make lint` | Lint all code |
| `make build-backend` / `make build-frontend` | Production builds |
| `make docker-build` / `make docker-build-prod` | Build Docker images |

## 📋 What's Implemented

### Backend
- ✅ JWT auth: register, login, refresh-token rotation with reuse detection, logout with access-token blacklisting (Redis)
- ✅ Failed-login lockout (5 attempts / 30-minute window), 2FA (TOTP)
- ✅ GDPR-style consent recording at registration
- ✅ Users (profile, avatar upload, admin status), Consultants directory, Appointments booking + availability calendar
- ✅ Role-based access control (global JWT guard + roles guard), logging/transform/timeout interceptors
- ✅ 18 unit tests covering the auth service core logic
- ✅ Prisma schema + migrations + seed

### Backend (optional modules — env-gated, no keys = graceful fallback)
- ✅ **Payments** — Stripe + Razorpay intents, webhook reconciliation, refunds with platform-fee split (`STRIPE_SECRET_KEY`, `RAZORPAY_KEY_ID`, `PLATFORM_FEE_PERCENTAGE`)
- ✅ **Documents** — upload with MIME/size limits, virus scan (ClamAV, `CLAMAV_HOST`), AES-256-GCM at-rest encryption (local disk or S3 with SSE), sharing with access levels, audit trail (`DOCUMENTS_*`, `AWS_*`)
- ✅ **AI chat** — persisted sessions/messages, OpenRouter or OpenAI provider, prompts from the database (`OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `AI_*`)
- ✅ **Notifications** — SendGrid email, Twilio SMS, in-app/push channels; missing keys degrade to log-only delivery (`SENDGRID_API_KEY`, `TWILIO_*`)
- ✅ **Admin** — SUPER_ADMIN dashboard: platform counters, revenue aggregates, appointment trends, audit log, verification queue
- ✅ **Websockets** — socket.io `/realtime` sends new in-app notifications to open pages; same session checks as the API; Redis carries them from the worker to every API process
- ✅ **Search** — Elasticsearch when `ELASTICSEARCH_URL` is set, parameterised Postgres fallback when not; admin reindex endpoint

### Frontend
- ✅ Home, login and register pages wired to the API (cookie sessions), theme provider, route middleware
- ✅ Type-checked and builds clean

## 🚧 Not Yet Implemented

The original design (see ARCHITECTURE.md) covers far more; the following were part of that
vision but are **not built**:

- OAuth (Google) login
- Kubernetes / Terraform deployment automation

## 📖 Documentation

- [**Local Testing Guide**](./LOCAL_TESTING.md) - Quick start, demo URLs, credentials, troubleshooting
- [Architecture Specification](./ARCHITECTURE.md) - Complete system design
- [Implementation Tracker](./IMPLEMENTATION_TRACKER.md) - What is built, verified and pending
- **API reference** — run the backend and open http://localhost:3001/api/docs (Swagger UI)

## 🧪 Testing

```bash
make test          # all tests
make test-backend  # backend (jest unit tests)
make test-frontend # frontend (jest)
```

## 🚢 Deployment

### Docker Compose (development)
```bash
make dev-up
```

### Production deployment

One host, one domain: nginx terminates TLS and serves the web app at `/`, the
API at `/api/v1` and websockets at `/socket.io/`.

1. **Configure** — copy the template and replace every `CHANGE_ME`:
   ```bash
   cp .env.example .env
   ```
   Required (the stack refuses to start without them): the public URLs
   (`APP_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`,
   `CORS_ORIGINS`), `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `APP_SECRET`,
   `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CRYPTO_MASTER_KEY`,
   `DOCUMENTS_ENCRYPTION_KEY`, `SENDGRID_API_KEY`, `EMAIL_FROM`,
   `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `OPENAI_API_KEY`, and
   the business details for the legal pages (`NEXT_PUBLIC_LEGAL_*`).
   Google sign-in, Razorpay, PayPal, Daily.co, Twilio, S3 and Sentry are optional.
   `NEXT_PUBLIC_*` and `NEXT_PUBLIC_CSP_*` values are baked in at build time:
   rebuild the frontend image after changing them.

2. **TLS certificates** — place `fullchain.pem` and `privkey.pem` in `nginx/ssl/`
   (git-ignored), e.g.:
   ```bash
   certbot certonly --webroot -w /var/www/certbot -d your-domain.com
   cp /etc/letsencrypt/live/your-domain.com/fullchain.pem nginx/ssl/
   cp /etc/letsencrypt/live/your-domain.com/privkey.pem nginx/ssl/
   ```

3. **Build and start** — migrations run automatically (one-shot `migrate`
   service) before the API and the worker start:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
   ```

4. **Create the first super admin** (once):
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml run --rm \
     -e SEED_ADMIN_EMAIL=you@your-domain.com -e SEED_ADMIN_PASSWORD='a-long-unique-password' \
     backend node dist/seed/seed.js
   ```
   In production the seed refuses to run without both values (no default
   `admin@example.com`, no password-less admin).

5. **Verify** — `https://your-domain.com/api/v1/health/ready` returns 200 only
   when Postgres and Redis are reachable (503 otherwise); `docker compose ps`
   should show every service healthy. `https://your-domain.com/api/v1/health`
   also shows the virus scanner: `ok`, `outdated` (no new virus definitions for
   a week: check that the server can reach `database.clamav.net`) or `error`.

6. **Payment webhooks** — point Stripe (and Razorpay/PayPal if used) at
   `https://your-domain.com/api/v1/payments/webhooks/<gateway>` and put the
   signing secrets in `.env`.

What the production stack runs: the API (`backend`), a background `worker`
(`WORKER_MODE=true`: notifications, email, appointment reminders, document
jobs), the Next.js `frontend`, Postgres and Redis on persistent volumes (not
published to the host), daily `db-backup`, the virus scanner `clamav`, and
`nginx`. The scanner needs about 1 GB of memory, and 2 GB for a moment when it
loads new virus definitions. While it is down, uploads are refused and
everything else keeps working. Swagger UI is off in production unless `SWAGGER_ENABLED=true`.

**User roles** — `USER` (clients) land on `/user`, `CONSULTANT` on
`/consultant/dashboard`, `SUPER_ADMIN` on `/admin`; `ADMIN` has API-level
analytics access and starts on `/user`. Users with two-factor authentication
enter their code on the login page.

**Backups** — `db-backup` backs up the database and the uploaded documents
daily, and restores every database backup into a throwaway Postgres to prove it
works. Super admins get an email if a backup fails or is overdue; the state is
at `GET /api/v1/admin/backup/health`.
- Set `BACKUP_S3_BUCKET` before launch. Without it the backups exist only on the
  server they are meant to protect.
- Keep a copy of `.env` somewhere safe, away from the server. Backups don't
  include it, and without `DOCUMENTS_ENCRYPTION_KEY` and `CRYPTO_MASTER_KEY`
  the documents and stored secrets can't be read.
- Before each deploy, make a fresh backup:
  `docker compose -f docker-compose.yml -f docker-compose.prod.yml run --rm db-backup once`
- To restore, follow section 4 of `DISASTER_RECOVERY_RUNBOOK.md`.

### CI
`.github/workflows/ci.yml` runs on push/PR to `main`:
1. Secret scan (gitleaks)
2. Backend: install → prisma generate → `tsc --noEmit` → unit tests → e2e tests → migration check → build
3. Frontend: install → `tsc --noEmit` → unit tests → build
4. Docker: builds the api, worker, migrate and frontend images and validates the
   merged production compose against `.env.example`

## 🔐 Environment Variables

- Production (Docker Compose): [`.env.example`](./.env.example)
- Local development: `backend/.env.example` and `frontend/.env.example`

## 📄 License

Proprietary - All rights reserved.
