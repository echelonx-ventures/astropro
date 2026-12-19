# 🚀 Demo Access — Quick Reference

## One-Command Setup

```bash
./setup-local.sh
```

## Demo URLs

| Service | URL |
|---------|-----|
| **Frontend** | http://localhost:3000 |
| **Backend API** | http://localhost:3001/api/v1 |
| **Login** | http://localhost:3000/login |
| **Health Check** | http://localhost:3001/api/v1/health |

## Demo Credentials

```
Email: admin@example.com
Password: DevAdmin2024!
```

## Stop Services

```bash
docker compose down
```

## View Logs

```bash
docker compose logs -f
```

## Custom Credentials

```bash
./setup-local.sh your@email.com YourPassword123!
```

## Full Documentation

See [LOCAL_TESTING.md](./LOCAL_TESTING.md) for:
- Complete setup instructions
- Troubleshooting guide
- Database access
- Production deployment notes