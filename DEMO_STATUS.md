# AstroPro Demo Setup Status

## ✅ Services Running

### Database Services (Docker)
- **PostgreSQL**: localhost:5433 (container port 5432)
- **Redis**: localhost:6380 (container port 6379)
- Status: **HEALTHY** ✅

### Backend
- Status: **BUILDING/STARTING** ⚠️
- Port: 3001
- Issue: NestJS watch mode running out of memory in Colima VM
- Solution: Need to build once then run without watch mode

### Frontend
- Status: **READY** ✅
- Port: **3002** (changed from 3000 due to conflict)
- URL: http://localhost:3002

## 🔧 Quick Fix for Backend

The backend container is experiencing memory issues with `nest start --watch`. Run this to start it without watch mode:

```bash
cd "/Users/bipin/Desktop/Folders Container/astropro"

# Build once
docker compose build backend

# Run without watch mode (production-like)
docker compose run -d backend npm run build
docker compose up -d backend

# Or use the compiled version directly
docker compose exec backend npm run start:prod
```

## 📝 Credentials (After Setup)

**Admin Login:**
- Email: `admin@example.com`
- Password: `DevAdmin2024!`

**Demo User:**
- Email: `demo@astropro.com`
- Password: `DemoUser123!`

## 🌐 URLs

Once all services are running:
- **Frontend**: http://localhost:3002
- **Backend API**: http://localhost:3001/api
- **Login Page**: http://localhost:3002/login

## 🔄 Next Steps

1. **Wait for current build** (may take 2-3 minutes)
2. **Run migrations**:
   ```bash
   docker compose exec backend npx prisma migrate deploy
   ```
3. **Seed database**:
   ```bash
   docker compose exec backend npm run db:seed
   ```
4. **Access frontend**: http://localhost:3002

## 📋 Current Docker Status

```bash
docker compose ps
```

Expected output when all working:
- astropro-postgres-1: Up (healthy) - port 5433
- astropro-redis-1: Up (healthy) - port 6380  
- astropro-backend-1: Up - port 3001
- astropro-frontend-1: Up - port 3002

## 🐛 Known Issues

1. **Port Conflicts**: Changed ports due to local services using defaults
   - PostgreSQL: 5432 → 5433
   - Redis: 6379 → 6380
   - Frontend: 3000 → 3002

2. **Backend Memory**: NestJS watch mode needs more memory
   - Solution: Build once, run compiled version
   - Or increase Colima memory

## 📞 Alternative: Run Backend Locally

If Docker backend continues to have issues, you can run the backend directly on your host:

```bash
cd "/Users/bipin/Desktop/Folders Container/astropro/backend"

# Install dependencies
npm ci

# Generate Prisma client
npx prisma generate

# Run migrations
npx prisma migrate deploy

# Seed database
npm run db:seed

# Start backend
npm run start:dev
```

The frontend will connect to it at http://localhost:3001
