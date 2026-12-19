# AstroPro Local Testing Guide

## Quick Start

Run the automated setup script:

```bash
./setup-local.sh
```

This will:
1. Start PostgreSQL, Redis, Backend, and Frontend in Docker containers
2. Run database migrations
3. Seed an admin user
4. Print all URLs and credentials

**Default credentials:**
- **Email:** `admin@example.com`
- **Password:** `DevAdmin2024!`

## Manual Setup (if script fails)

### 1. Start Services

```bash
docker compose up -d postgres redis
sleep 10
docker compose up -d backend frontend
```

### 2. Run Migrations & Seed

```bash
# Migrations
docker compose exec backend npm run db:migrate -- --name init

# Seed admin user
docker compose exec -e SEED_ADMIN_EMAIL=admin@example.com -e SEED_ADMIN_PASSWORD=DevAdmin2024! backend npm run db:seed
```

## Demo URLs

| Service | URL | Notes |
|---------|-----|-------|
| **Frontend** | http://localhost:3000 | Next.js app |
| **Backend API** | http://localhost:3001/api/v1 | NestJS REST API |
| **Login Page** | http://localhost:3000/login | Admin login |
| **API Docs** | http://localhost:3001/api/docs | Swagger UI (if enabled) |

## Demo Credentials

### Super Admin

```
Email: admin@example.com
Password: DevAdmin2024!
```

### Custom Credentials

To create a different admin user, pass email and password to the setup script:

```bash
./setup-local.sh myadmin@example.com MySecurePassword123!
```

## Testing the Platform

### 1. Login as Admin

1. Open http://localhost:3000/login
2. Enter credentials:
   - Email: `admin@example.com`
   - Password: `DevAdmin2024!`
3. Click "Sign in"
4. You should be redirected to `/dashboard`

### 2. Test API Endpoints

Use `curl` or Postman:

```bash
# Health check
curl http://localhost:3001/api/v1/health

# List payments (requires auth token)
curl http://localhost:3001/api/v1/payments \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

### 3. Test 2FA (if enabled)

1. Go to Settings → Security
2. Enable Two-Factor Authentication
3. Scan QR code with authenticator app
4. Enter 6-digit code to verify

### 4. Test Payments (Sandbox Mode)

Payments are in **test mode** by default. Use Stripe test keys:

```
Test Card: 4242 4242 4242 4242
Expiry: Any future date
CVC: Any 3 digits
```

## Database Access

### Prisma Studio (GUI)

```bash
docker compose exec backend npm run prisma:studio
```

Then open http://localhost:5555 in your browser.

### Direct PostgreSQL Access

```bash
docker compose exec postgres psql -U postgres -d consultancy_platform
```

**Default credentials:**
- User: `postgres`
- Password: `dev_password_123`
- Database: `consultancy_platform`

### Redis Access

```bash
docker compose exec redis redis-cli -a dev_redis_password
```

## Viewing Logs

```bash
# All services
docker compose logs -f

# Backend only
docker compose logs -f backend

# Frontend only
docker compose logs -f frontend

# Database only
docker compose logs -f postgres
```

## Stopping Services

```bash
# Stop all services (keep data)
docker compose down

# Stop and remove volumes (delete all data)
docker compose down -v
```

## Reset Database

```bash
# Reset and re-seed
docker compose exec backend npm run db:reset

# Or manually
docker compose down -v
docker compose up -d
docker compose exec backend npm run db:migrate -- --name init
docker compose exec -e SEED_ADMIN_EMAIL=admin@example.com -e SEED_ADMIN_PASSWORD=DevAdmin2024! backend npm run db:seed
```

## Troubleshooting

### Port Already in Use

If ports 3000, 3001, 5432, or 6379 are in use:

1. Find the process: `lsof -i :3000`
2. Kill it: `kill -9 PID`
3. Or edit `docker-compose.yml` to use different ports

### Backend Won't Start

Check logs:
```bash
docker compose logs backend
```

Common issues:
- PostgreSQL not ready: Wait longer before starting backend
- Migration failed: Run `docker compose exec backend npm run db:migrate` again
- Missing env vars: Check `docker-compose.yml` environment section

### Frontend Won't Connect to Backend

1. Verify backend is running: `curl http://localhost:3001/api/v1/health`
2. Check `NEXT_PUBLIC_API_URL` in frontend env: should be `http://localhost:3001/api/v1`
3. Clear browser cache and reload

### Login Fails with "Invalid Credentials"

1. Verify admin user exists:
   ```bash
   docker compose exec postgres psql -U postgres -d consultancy_platform \
     -c "SELECT email, role FROM \"User\" WHERE role = 'SUPER_ADMIN';"
   ```

2. Re-seed if needed:
   ```bash
   docker compose exec -e SEED_ADMIN_EMAIL=admin@example.com -e SEED_ADMIN_PASSWORD=DevAdmin2024! backend npm run db:seed
   ```

## Security Notes

- **This is development mode only**
- Default passwords are **insecure** — never use in production
- Stripe keys are in test mode — no real payments processed
- Redis password is weak — use strong password in production
- PostgreSQL password is default — change in production

## Production Deployment

For production:

1. Use `docker-compose.prod.yml` instead of `docker-compose.yml`
2. Set strong passwords via environment variables
3. Configure real payment gateway keys (Razorpay, Stripe, PayPal)
4. Enable HTTPS with SSL certificates
5. Set up proper backup strategy (see `scripts/backup.sh`)

## Support

- **Documentation:** See `README.md` and `ARCHITECTURE.md`
- **API Reference:** http://localhost:3001/api/docs (when backend is running)
- **Issues:** Check logs with `docker compose logs -f`