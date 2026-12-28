# Consultancy Platform (astropro)

A full-stack consultancy platform: NestJS API + Next.js frontend, backed by PostgreSQL and Redis.

## 🏗️ Architecture

- **Frontend**: Next.js 15 (React 19) with TypeScript, TailwindCSS
- **Backend**: NestJS 11 with TypeScript, Prisma ORM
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
- ✅ Prisma schema + migrations + seed

### Backend (optional modules: without keys the rest keeps working)
- ✅ **Payments** — Stripe + Razorpay intents, webhook reconciliation, refunds with platform-fee split (`STRIPE_SECRET_KEY`, `RAZORPAY_KEY_ID`, `PLATFORM_FEE_PERCENTAGE`)
- ✅ **Documents** — upload with MIME/size limits, virus scan (ClamAV, `CLAMAV_HOST`), AES-256-GCM at-rest encryption (local disk or S3 with SSE), sharing with access levels, audit trail (`DOCUMENTS_*`, `AWS_*`)
- ✅ **AI chat** — persisted sessions/messages, OpenRouter or OpenAI provider, prompts from the database (`OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `AI_*`)
- ✅ **Notifications** — SendGrid email, Twilio SMS, in-app/push channels; without keys they are only logged, and count as failed in production (`SENDGRID_API_KEY`, `TWILIO_*`)
- ✅ **Admin** — SUPER_ADMIN dashboard: platform counters, revenue aggregates, appointment trends, audit log, verification queue
- ✅ **Websockets** — socket.io `/realtime` sends new in-app notifications to open pages; same session checks as the API; Redis carries them from the worker to every API process
- ✅ **Search** — Elasticsearch when `ELASTICSEARCH_URL` is set, parameterised Postgres fallback when not; admin reindex endpoint

### Frontend
- ✅ Home, login and register pages wired to the API (cookie sessions), theme provider, route middleware
- ✅ Type-checked and builds clean

## 🚧 Not Yet Implemented

The original design (see ARCHITECTURE.md) covers far more; the following were part of that
vision but are **not built**:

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

One server. Caddy handles HTTPS and passes everything on to nginx, which serves the web app
at `/`, the API at `/api/v1` and live messages at `/socket.io/`. This works the same at the
platform's own address and at every tenant's.

1. **Point the domain to the server** and open ports 80 and 443. Add two DNS entries: one for
   the domain itself, and one with a star (`*.your-domain.com`) for the sub-domains of the
   tenants. Certificates come from Let's Encrypt, for every address at its first visit, and
   are renewed automatically. Let's Encrypt gives about 50 new ones a week per domain, so
   not more than about 50 new sub-domains can open in a week.
   To use your own certificate for the platform's address, put it in `caddy/certificates/`
   (see the README there).

2. **Set up and start**
   ```bash
   ./setup.sh
   ```
   It asks for the domain, the business details for the legal pages and an
   off-site backup bucket, creates every password and secret, writes `.env`,
   starts the site and creates the first super admin. Run it again to change an
   answer: it never replaces a secret that exists. The domain and the business
   details are part of the built website, so let it build again afterwards.
   `./setup.sh --check` only reports what is missing.

3. **Keep a copy of `.env`** in a safe place away from the server.

4. **Enter the service keys** on the site, as the super admin, under
   **Admin > Settings**: Stripe, Razorpay, PayPal, SendGrid, Twilio, Daily.co,
   OpenAI or OpenRouter, and Google sign-in. "Test" asks the service whether it
   accepts them. They are stored encrypted with `CRYPTO_MASTER_KEY` and work at
   once. The page also shows the webhook address to enter at each payment service.
   A key in `.env` works too; one saved on the page wins. Business rules, such
   as the platform fee and switching features off, are on the same page. To add a
   setting, add it to `backend/src/modules/platform-settings/settings-catalog.ts`.

   Tenants have their own keys, on the tenant's page under **Service keys**. They always need
   their own payment account and their own Google sign-in. For email, SMS, video and AI they can
   use the platform's account if the Super Admin allows it under **Permissions**.

5. **Verify** — `https://your-domain.com/api/v1/health/ready` returns 200 only
   when Postgres and Redis are reachable (503 otherwise); `docker compose ps`
   should show every service healthy. `https://your-domain.com/api/v1/health`
   also shows the virus scanner: `ok`, `outdated` (no new virus definitions for
   a week: check that the server can reach `database.clamav.net`) or `error`.

**Errors** — set `SENTRY_DSN` in `.env` to get every error of the API and the worker
in Sentry; without it they are only in the container logs. Set `NEXT_PUBLIC_SENTRY_DSN` too
for errors of the website, also those in the browsers of visitors; the website has to be built
again after a change (`docker compose build frontend`). Super admins also get an
email when a payment needs a person, for example a refund that keeps failing.

**Email has to work before customers can book**: they confirm their address with a
link first. The rule, and how long an unpaid booking is kept (30 minutes), can be
changed under Admin > Settings > Appointments.

What the production stack runs: the API (`backend`), a background `worker`
(`WORKER_MODE=true`: notifications, email, appointment reminders, document
jobs), the Next.js `frontend`, Postgres and Redis on persistent volumes (not
published to the host), daily `db-backup`, the virus scanner `clamav`, `nginx` and
`caddy`. The scanner needs about 1 GB of memory, and 2 GB for a moment when it
loads new virus definitions. While it is down, uploads are refused and
everything else keeps working. Swagger UI is off in production unless `SWAGGER_ENABLED=true`.

**Update** — on the server:
```bash
alias dc='docker compose -f docker-compose.yml -f docker-compose.prod.yml'
dc run --rm db-backup once      # a fresh backup first
git pull
dc up -d --build                # builds, applies new migrations, then replaces the containers
dc restart nginx caddy          # only when nginx/ or caddy/ changed
dc ps                           # everything healthy after a minute or two
```
To go back, see "A bad update" in `DISASTER_RECOVERY_RUNBOOK.md`. Never add `-v` to `docker compose down`:
it deletes the database.

**Limits you can set in `.env`** — `RATE_LIMIT_MAX` requests for each visitor and address in `RATE_LIMIT_TTL`
seconds (100 in 60), `DATABASE_POOL_SIZE` connections for the API and as many for the worker (20 each; Postgres
allows 100 in all), `JWT_ACCESS_EXPIRATION` and `JWT_REFRESH_EXPIRATION` (15m and 30d). How many AI questions
and photo readings a day the site pays for is under Admin > Settings.

**Logs** — `dc logs -f backend worker`. Docker keeps the newest 100 MB of each container. Every line of a
request ends with its id, which is also in the answer to the visitor (`requestId`, `X-Request-ID`).

**User roles** — `USER` (clients) land on `/user`, `CONSULTANT` on
`/consultant/dashboard`, `SUPER_ADMIN` on `/admin`; `ADMIN` has API-level
analytics access and starts on `/user`. Users with two-factor authentication
enter their code on the login page. The admin area opens only with two-factor
on: an admin without it is sent to set it up first. Keep the backup codes: an
admin who loses both the phone and the codes only gets back in through the
database: `UPDATE users SET two_factor_enabled = false, two_factor_secret = NULL,
two_factor_backup_codes = NULL WHERE email = '...'`.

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
2. Backend: install → audit → prisma generate → `tsc --noEmit` → lint → unit tests → e2e tests → migrations and database tests → build
3. Frontend: install → audit → `tsc --noEmit` → lint → unit tests → build
4. Docker: builds the api, worker, migrate and frontend images and validates the
   merged production compose against `.env.example`

## 🔐 Environment Variables

- Production (Docker Compose): [`.env.example`](./.env.example)
- Local development: `backend/.env.example` and `frontend/.env.example`

## Third-party data and libraries

- Birthplaces: [GeoNames](https://www.geonames.org/), CC BY 4.0, trimmed by `backend/scripts/make-places.py`. The website has to show this credit.
- Planet positions: Swiss Ephemeris (`swisseph`), GPL v2 or a commercial licence from Astrodienst. This has to be settled before going live with closed source.
- The reference births in the tests come from `backend/scripts/reference-births.py`, which calculates without Swiss Ephemeris.

## 📄 License

Proprietary - All rights reserved.
