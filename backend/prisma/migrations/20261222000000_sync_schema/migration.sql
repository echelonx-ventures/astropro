-- CreateEnum
CREATE TYPE "ProviderType" AS ENUM ('AUTH', 'EMAIL', 'SMS', 'PAYMENT', 'STORAGE', 'AI', 'VIDEO', 'MONITORING');

-- CreateEnum
CREATE TYPE "ProviderStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'DEPRECATED', 'MAINTENANCE', 'ERROR');

-- CreateEnum
CREATE TYPE "AuthProviderSubType" AS ENUM ('GOOGLE', 'GITHUB', 'MICROSOFT', 'APPLE', 'GENERIC_OAUTH2', 'GENERIC_OIDC', 'SAML', 'LDAP');

-- CreateEnum
CREATE TYPE "EmailProviderSubType" AS ENUM ('SENDGRID', 'MAILGUN', 'POSTMARK', 'SES', 'SMTP');

-- CreateEnum
CREATE TYPE "SmsProviderSubType" AS ENUM ('TWILIO', 'VONAGE', 'PLIVO', 'TELNYX');

-- CreateEnum
CREATE TYPE "PaymentProviderSubType" AS ENUM ('STRIPE', 'RAZORPAY', 'PAYPAL', 'PAYTM', 'PHONEPE', 'CASHFREE');

-- CreateEnum
CREATE TYPE "StorageProviderSubType" AS ENUM ('S3', 'GCS', 'AZURE_BLOB', 'LOCAL', 'MINIO');

-- CreateEnum
CREATE TYPE "AiProviderSubType" AS ENUM ('OPENAI', 'ANTHROPIC', 'GOOGLE', 'AZURE_OPENAI', 'OLLAMA', 'HUGGINGFACE', 'LOCAL');

-- CreateEnum
CREATE TYPE "VideoProviderSubType" AS ENUM ('DAILY', 'AGORA', 'TWILIO_VIDEO', 'ZOOM', 'WHEREBY');

-- CreateEnum
CREATE TYPE "MonitoringProviderSubType" AS ENUM ('SENTRY', 'DATADOG', 'NEW_RELIC', 'GRAFANA', 'PROMETHEUS', 'ELASTIC_APM');

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "metadata" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "referred_by" TEXT;

-- CreateTable
CREATE TABLE "webhook_events" (
    "id" TEXT NOT NULL,
    "gateway" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "processed" BOOLEAN NOT NULL DEFAULT false,
    "processedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_events" (
    "id" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "user_id" TEXT,
    "session_id" TEXT,
    "properties" JSONB NOT NULL DEFAULT '{}',
    "context" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "providers" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT,
    "type" "ProviderType" NOT NULL,
    "sub_type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "credentials" JSONB NOT NULL DEFAULT '{}',
    "encrypted_credentials" JSONB NOT NULL DEFAULT '{}',
    "status" "ProviderStatus" NOT NULL DEFAULT 'INACTIVE',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "config" JSONB NOT NULL DEFAULT '{}',
    "metadata" JSONB DEFAULT '{}',
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_credentials" (
    "id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value_encrypted" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "provider_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_health_checks" (
    "id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "healthy" BOOLEAN NOT NULL,
    "details" JSONB,
    "latency_ms" INTEGER,
    "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_health_checks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "webhook_events_gateway_processed_idx" ON "webhook_events"("gateway", "processed");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_events_gateway_eventId_key" ON "webhook_events"("gateway", "eventId");

-- CreateIndex
CREATE INDEX "analytics_events_event_idx" ON "analytics_events"("event");

-- CreateIndex
CREATE INDEX "analytics_events_user_id_idx" ON "analytics_events"("user_id");

-- CreateIndex
CREATE INDEX "analytics_events_session_id_idx" ON "analytics_events"("session_id");

-- CreateIndex
CREATE INDEX "analytics_events_created_at_idx" ON "analytics_events"("created_at" DESC);

-- CreateIndex
CREATE INDEX "analytics_events_user_id_created_at_idx" ON "analytics_events"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "providers_tenant_id_type_idx" ON "providers"("tenant_id", "type");

-- CreateIndex
CREATE INDEX "providers_type_status_idx" ON "providers"("type", "status");

-- CreateIndex
CREATE INDEX "providers_tenant_id_type_is_default_idx" ON "providers"("tenant_id", "type", "is_default");

-- CreateIndex
CREATE INDEX "providers_created_at_idx" ON "providers"("created_at" DESC);

-- CreateIndex
CREATE INDEX "provider_credentials_provider_id_idx" ON "provider_credentials"("provider_id");

-- CreateIndex
CREATE UNIQUE INDEX "provider_credentials_provider_id_key_key" ON "provider_credentials"("provider_id", "key");

-- CreateIndex
CREATE INDEX "provider_health_checks_provider_id_checked_at_idx" ON "provider_health_checks"("provider_id", "checked_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "referral_codes_user_id_key" ON "referral_codes"("user_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_referred_by_fkey" FOREIGN KEY ("referred_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_codes" ADD CONSTRAINT "referral_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_credentials" ADD CONSTRAINT "provider_credentials_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_health_checks" ADD CONSTRAINT "provider_health_checks_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

