# Backend Dockerfile - Production
#
# Targets:
#   production   (default) API server
#   worker       background job processor (run with WORKER_MODE=true)
#   migrate-deps one-shot "prisma migrate deploy" (docker-compose.prod.yml)

# All dependencies, exactly as pinned by package-lock.json (dev deps are
# needed to build, and the Prisma CLI is a dev dependency).
FROM node:22-alpine AS deps

WORKDIR /app

# Toolchain for native modules (swisseph) compiled by node-gyp. Only
# this build stage has it; runtime stages copy the compiled node_modules.
# py3-setuptools provides `distutils`, which Python 3.12 removed and the
# node-gyp 8 pulled in by swisseph still imports.
RUN apk add --no-cache python3 py3-setuptools make g++

COPY package*.json ./
COPY prisma/ ./prisma/
RUN npm ci && npm cache clean --force

# Build the API and the seed script, then drop dev dependencies.
FROM deps AS builder

COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src/ ./src/
RUN npx prisma generate \
 && npm run build \
 && npx tsc prisma/seed.ts --outDir dist/seed --module commonjs --target ES2021 \
      --esModuleInterop --skipLibCheck

RUN npm prune --omit=dev

# Migrations: uses the lockfile-pinned Prisma CLI from `deps`, so deploys never
# download an unpinned (possibly incompatible) Prisma version at runtime.
FROM deps AS migrate-deps

ENV NODE_ENV=production
CMD ["npx", "prisma", "migrate", "deploy"]

# Worker stage (background job processor, no HTTP server)
FROM node:22-alpine AS worker

WORKDIR /app

ENV NODE_ENV=production \
    WORKER_MODE=true

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nestjs -u 1001

# Copy built application
COPY --from=builder --chown=nestjs:nodejs /app/dist ./dist
COPY --from=builder --chown=nestjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nestjs:nodejs /app/package.json ./
COPY --from=builder --chown=nestjs:nodejs /app/prisma ./prisma

RUN mkdir -p /app/uploads /data/documents && chown nestjs:nodejs /app/uploads /data/documents

USER nestjs

# The worker has no HTTP port. While it reaches Postgres and Redis it leaves a
# mark every 15 seconds (src/common/monitoring/worker-heartbeat.ts).
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD test -n "$(find /tmp/worker-alive -mmin -1)" || exit 1

CMD ["node", "dist/main.js"]

# Production stage (API server). Keep it last: Docker builds the last stage
# when no target is given.
FROM node:22-alpine AS production

WORKDIR /app

ENV NODE_ENV=production

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nestjs -u 1001

# Copy built application (dist/seed/seed.js creates the first super admin:
# see README "Production deployment").
COPY --from=builder --chown=nestjs:nodejs /app/dist ./dist
COPY --from=builder --chown=nestjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nestjs:nodejs /app/package.json ./
COPY --from=builder --chown=nestjs:nodejs /app/prisma ./prisma

# Local document storage (used when S3 is not configured). The compose file
# mounts a named volume at /data/documents.
RUN mkdir -p /app/uploads /data/documents && chown nestjs:nodejs /app/uploads /data/documents

USER nestjs

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3001/api/v1/health/ready || exit 1

CMD ["node", "dist/main.js"]
