# Frontend Dockerfile - Production
FROM node:22-alpine AS builder

WORKDIR /app

# NEXT_PUBLIC_* values (and the CSP/Permissions-Policy headers built from
# them in next.config.ts) are fixed at build time by Next.js — the runtime
# environment cannot change them. docker-compose.prod.yml passes them as
# build args; defaults keep local builds working.
ARG NEXT_PUBLIC_APP_URL=""
ARG NEXT_PUBLIC_API_URL=""
ARG NEXT_PUBLIC_WS_URL=""
ARG NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED="false"
ARG NEXT_PUBLIC_CSP_SCRIPT_SRC=""
ARG NEXT_PUBLIC_CSP_FRAME_SRC=""
ARG NEXT_PUBLIC_CSP_CONNECT_SRC=""
ARG NEXT_PUBLIC_S3_HOST=""
ARG NEXT_PUBLIC_SENTRY_DSN=""
ARG NEXT_PUBLIC_LEGAL_NAME=""
ARG NEXT_PUBLIC_LEGAL_ADDRESS=""
ARG NEXT_PUBLIC_LEGAL_EMAIL=""
ARG NEXT_PUBLIC_LEGAL_JURISDICTION=""
ARG NEXT_PUBLIC_LEGAL_COMPLAINTS_OFFICER=""
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL \
    NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=$NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED \
    NEXT_PUBLIC_CSP_SCRIPT_SRC=$NEXT_PUBLIC_CSP_SCRIPT_SRC \
    NEXT_PUBLIC_CSP_FRAME_SRC=$NEXT_PUBLIC_CSP_FRAME_SRC \
    NEXT_PUBLIC_CSP_CONNECT_SRC=$NEXT_PUBLIC_CSP_CONNECT_SRC \
    NEXT_PUBLIC_S3_HOST=$NEXT_PUBLIC_S3_HOST \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_LEGAL_NAME=$NEXT_PUBLIC_LEGAL_NAME \
    NEXT_PUBLIC_LEGAL_ADDRESS=$NEXT_PUBLIC_LEGAL_ADDRESS \
    NEXT_PUBLIC_LEGAL_EMAIL=$NEXT_PUBLIC_LEGAL_EMAIL \
    NEXT_PUBLIC_LEGAL_JURISDICTION=$NEXT_PUBLIC_LEGAL_JURISDICTION \
    NEXT_PUBLIC_LEGAL_COMPLAINTS_OFFICER=$NEXT_PUBLIC_LEGAL_COMPLAINTS_OFFICER \
    NEXT_TELEMETRY_DISABLED=1

COPY package*.json ./
RUN npm ci && npm cache clean --force

COPY . .
RUN npm run build

# Production stage
FROM node:22-alpine AS production

WORKDIR /app

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nextjs -u 1001

# HOSTNAME: Docker sets it to the container id, and the standalone server
# binds to $HOSTNAME — which would make it unreachable on localhost (the
# healthcheck) and on other interfaces. Bind to all interfaces explicitly.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

# Standalone output (see next.config.ts output: 'standalone')
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/ || exit 1

CMD ["node", "server.js"]
