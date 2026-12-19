#!/bin/bash
# Local development setup script for AstroPro consultancy platform
# Usage: ./setup-local.sh [email] [password]
#
# This script:
# 1. Starts Docker Compose services (Postgres, Redis, Backend, Frontend)
# 2. Runs database migrations
# 3. Seeds the database with an admin user
# 4. Prints demo URLs and credentials
#
# Prerequisites: Docker, Docker Compose
#
# Default credentials (unless provided as arguments):
#   Email: admin@example.com
#   Password: DevAdmin2024!

set -e

SEED_EMAIL="${1:-admin@example.com}"
SEED_PASSWORD="${2:-DevAdmin2024!}"

echo "🚀 AstroPro Local Development Setup"
echo "===================================="
echo ""
echo "Admin Email: $SEED_EMAIL"
echo "Admin Password: $SEED_PASSWORD"
echo ""

# Check prerequisites
if ! command -v docker &> /dev/null; then
    echo "❌ Docker is not installed. Please install Docker first."
    exit 1
fi

if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
    echo "❌ Docker Compose is not installed. Please install Docker Compose first."
    exit 1
fi

# Use 'docker compose' (v2) or 'docker-compose' (v1) based on availability
if docker compose version &> /dev/null; then
    COMPOSE_CMD="docker compose"
else
    COMPOSE_CMD="docker-compose"
fi

echo "📦 Step 1/4: Starting Docker services..."
$COMPOSE_CMD up -d postgres redis

echo "⏳ Waiting for PostgreSQL to be healthy..."
sleep 10

echo "🔨 Step 2/4: Building and starting backend + frontend..."
$COMPOSE_CMD up -d backend frontend

echo "⏳ Waiting for backend to start..."
sleep 15

echo "🗄️  Step 3/4: Running database migrations..."
$COMPOSE_CMD exec -e SEED_ADMIN_EMAIL="$SEED_EMAIL" -e SEED_ADMIN_PASSWORD="$SEED_PASSWORD" backend npm run db:migrate -- --name init

echo "🌱 Step 4/4: Seeding database with admin user..."
$COMPOSE_CMD exec -e SEED_ADMIN_EMAIL="$SEED_EMAIL" -e SEED_ADMIN_PASSWORD="$SEED_PASSWORD" backend npm run db:seed

echo ""
echo "✅ Setup Complete!"
echo ""
echo "🌐 Demo URLs:"
echo "   Frontend:  http://localhost:3000"
echo "   Backend:   http://localhost:3001/api/v1"
echo "   Admin:     http://localhost:3000/login"
echo ""
echo "🔑 Demo Credentials:"
echo "   Email:    $SEED_EMAIL"
echo "   Password: $SEED_PASSWORD"
echo ""
echo "📊 Database (via Prisma Studio):"
echo "   Run: $COMPOSE_CMD exec backend npm run prisma:studio"
echo "   Then open: http://localhost:5555"
echo ""
echo "🛑 To stop all services:"
echo "   $COMPOSE_CMD down"
echo ""
echo "📝 To view logs:"
echo "   $COMPOSE_CMD logs -f backend"
echo "   $COMPOSE_CMD logs -f frontend"