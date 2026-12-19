# AstroPro Quick Start - Fixed Setup

## Current Status

✅ **PostgreSQL**: Running on localhost:5433 (healthy)
✅ **Redis**: Running on localhost:6380 (healthy)  
❌ **Backend**: Memory issue with `nest start --watch` in Docker
✅ **Frontend**: Ready to start

## 🚀 Solution: Run Backend on Host (Recommended)

The NestJS watch mode is consuming too much memory in the Colima VM. Run the backend directly on your host instead:

### Step 1: Run Migrations (One Time)

```bash
cd "/Users/bipin/Desktop/Folders Container/astropro"
docker compose exec -T postgres psql -U postgres -c "CREATE DATABASE astropro_dev;" 2>/dev/null || true

cd backend
npm ci
npx prisma generate
npx prisma migrate deploy
npm run db:seed
```

### Step 2: Start Backend on Host

```bash
cd "/Users/bipin/Desktop/Folders Container/astropro/backend"
npm run start:dev
```

Backend will start on: http://localhost:3001

### Step 3: Start Frontend

```bash
cd "/Users/bipin/Desktop/Folders Container/astropro"
docker compose up -d frontend
```

Frontend will be at: http://localhost:3002

## 📝 Login Credentials

After migrations and seeding:

**Admin Account:**
- URL: http://localhost:3002/login
- Email: `admin@example.com`
- Password: `DevAdmin2024!`

**Demo User:**
- URL: http://localhost:3002/login
- Email: `demo@astropro.com`
- Password: `DemoUser123!`

## 🔧 Alternative: Backend in Docker (Without Watch Mode)

If you prefer to keep the backend in Docker:

```bash
cd "/Users/bipin/Desktop/Folders Container/astropro"

# Build the application
docker compose run --rm backend npm run build

# Start with compiled version (no watch mode)
docker compose run -d backend npm run start:prod

# Check logs
docker compose logs backend -f
```

## 📊 Port Configuration

Due to conflicts with local services, ports were changed:

- **PostgreSQL**: Host 5433 → Container 5432
- **Redis**: Host 6380 → Container 6379
- **Frontend**: Host 3002 → Container 3000
- **Backend**: Host 3001 → Container 3001 (no change)

The `.env` file has been created with these settings.

## 🐛 Troubleshooting

### Backend Memory Issues
The NestJS watch mode compiles TypeScript on-the-fly and can use 2-4GB of RAM. The Colima VM has 8GB total but Docker containers have limits.

**Fix**: Run backend on host (recommended) or build once then run compiled version.

### Port Already in Use
If you get port conflict errors:

```bash
# Check what's using the port
lsof -i :5433  # for PostgreSQL
lsof -i :6380  # for Redis
lsof -i :3002  # for Frontend

# Change port in docker-compose.yml if needed
```

### Services Not Starting
```bash
# Restart all services
docker compose restart

# View logs
docker compose logs -f

# Check status
docker compose ps
```

## 📁 Files Created

- `.env` - Environment configuration with correct ports
- `DEMO_ACCESS.md` - Quick reference card
- `LOCAL_TESTING.md` - Complete testing guide
- `setup-local.sh` - Automated setup script (needs port fixes)

## ✅ What's Working

1. **Database services** are healthy and running
2. **Frontend is ready** to start
3. **Port conflicts resolved** by changing exposed ports
4. **Environment file created** with correct settings

## 🎯 Next Steps

1. Run the migrations using `docker compose exec` (see Step 1 above)
2. Start backend on your host (Step 2)
3. Start frontend (Step 3)
4. Visit http://localhost:3002 and log in

---

**For the fastest path to testing**: Run the backend on your host machine (Step 2) rather than in Docker. This avoids the memory issues and gives you faster development iteration.
