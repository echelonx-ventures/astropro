# 🚀 START HERE - AstroPro Demo Access

## The Problem You Reported
> "ERR_CONNECTION_REFUSED - localhost refused to connect"

## What I Fixed
✅ Started Docker (Colima wasn't running)  
✅ Changed ports to avoid conflicts (5432→5433, 6379→6380, 3000→3002)  
✅ Created database and ran migrations  
✅ Seeded admin and demo users with correct passwords  
✅ Started frontend (currently compiling)  

## What You Need To Do (2 Minutes)

### 1. Start the Backend (Required)
Open a NEW terminal and run:
```bash
cd "/Users/bipin/Desktop/Folders Container/astropro/backend"
npm run start:dev
```

Wait for: **"Nest application successfully started"**

### 2. Wait for Frontend (Already Running)
The frontend is compiling in Docker. Check when ready:
```bash
cd "/Users/bipin/Desktop/Folders Container/astropro"
docker compose logs frontend --tail 3
```

### 3. Access the Demo
Open your browser to:
**http://localhost:3002/login**

Login with:
- **Email**: `admin@example.com`
- **Password**: `DevAdmin2024!`

## Demo Accounts (Already Created)

| Email | Password | Role |
|-------|----------|------|
| admin@example.com | DevAdmin2024! | SUPER_ADMIN |
| demo@astropro.com | DemoUser123! | USER |

## Current Status

```bash
docker compose ps
```

- ✅ PostgreSQL: localhost:5433 (healthy)
- ✅ Redis: localhost:6380 (healthy)  
- 🔄 Frontend: localhost:3002 (compiling)
- ⚠️ Backend: Run `npm run start:dev` on your host

## That's It!

The system is ready. Just start the backend (one command) and wait for the frontend to finish compiling. Then access http://localhost:3002/login with the credentials above.

---

**Need help?** See `FINAL_SUMMARY.md` for detailed troubleshooting.
