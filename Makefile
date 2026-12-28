# Consultancy Platform - Makefile

.PHONY: help dev dev-up dev-down dev-logs dev-backend dev-frontend \
	db-migrate db-migrate-prod db-seed db-studio db-reset db-generate \
	test test-backend test-frontend test-e2e \
	lint lint-backend lint-frontend lint-fix \
	install install-backend install-frontend \
	docker-build docker-build-prod docker-push \
	build-backend build-frontend \
	clean ps shell-backend shell-frontend shell-db health

help: ## Show this help
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-20s\033[0m %s\n", $$1, $$2}'

# ===========================
# Development
# ===========================

dev: ## Start infrastructure (postgres, redis) and run backend + frontend locally
	docker compose up -d postgres redis
	@echo "Waiting for database to be ready..."
	@until docker compose exec postgres pg_isready -U postgres > /dev/null 2>&1; do sleep 1; done
	@echo "Database is ready!"
	@echo "Starting backend and frontend (Ctrl-C to stop)..."
	cd backend && npm run start:dev & cd frontend && npm run dev & wait

dev-up: ## Start all services in Docker (backend + frontend containers)
	docker compose up -d

dev-down: ## Stop all services
	docker compose down

dev-logs: ## View logs
	docker compose logs -f

dev-backend: ## Start backend only
	cd backend && npm run start:dev

dev-frontend: ## Start frontend only
	cd frontend && npm run dev

# ===========================
# Database
# ===========================

db-migrate: ## Run database migrations
	cd backend && npm run db:migrate

db-migrate-prod: ## Run production migrations
	cd backend && npm run prisma:migrate:prod

db-seed: ## Seed database
	cd backend && npm run db:seed

db-studio: ## Open Prisma Studio
	cd backend && npx prisma studio

db-reset: ## Reset database (WARNING: destroys all data)
	cd backend && npm run db:reset

db-generate: ## Generate Prisma client
	cd backend && npx prisma generate

# ===========================
# Testing
# ===========================

test: test-backend test-frontend ## Run all tests

test-backend: ## Run backend tests
	cd backend && npm run test:cov

test-frontend: ## Run frontend tests
	cd frontend && npm run test

# ===========================
# Linting
# ===========================

lint: lint-backend lint-frontend ## Lint all code

lint-backend: ## Lint backend code
	cd backend && npm run lint

lint-frontend: ## Lint frontend code
	cd frontend && npm run lint

lint-fix: ## Fix linting issues
	cd backend && npm run lint -- --fix
	cd frontend && npm run lint -- --fix

# ===========================
# Installation
# ===========================

install: install-backend install-frontend ## Install all dependencies

install-backend: ## Install backend dependencies
	cd backend && npm install

install-frontend: ## Install frontend dependencies
	cd frontend && npm install

# ===========================
# Docker
# ===========================

docker-build: ## Build all Docker images
	docker compose build

docker-build-prod: ## Build production images (docker-compose.prod.yml)
	docker compose -f docker-compose.yml -f docker-compose.prod.yml build

docker-push: ## Push Docker images to registry
	docker compose push

# ===========================
# Build
# ===========================

build-backend: ## Build backend
	cd backend && npm run build

build-frontend: ## Build frontend
	cd frontend && npm run build

# ===========================
# Utilities
# ===========================

clean: ## Stop and remove the containers of this project (the data stays)
	docker compose down --remove-orphans

ps: ## Show running containers
	docker compose ps

shell-backend: ## Open shell in backend container
	docker compose exec backend sh

shell-frontend: ## Open shell in frontend container
	docker compose exec frontend sh

shell-db: ## Open psql shell
	docker compose exec postgres psql -U postgres -d consultancy_platform

health: ## Check service health
	curl -s http://localhost:3001/api/v1/health
