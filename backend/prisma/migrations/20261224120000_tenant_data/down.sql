-- The way back, for the version before this migration. Not run by Prisma.
-- Only while no tenant but the first has any data; otherwise restore a backup.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f down.sql
--   npx prisma migrate resolve --rolled-back 20261224120000_tenant_data

DO $$
DECLARE
  t record;
  has_others boolean;
BEGIN
  FOR t IN SELECT tablename FROM pg_policies WHERE policyname = 'tenant_only' AND schemaname = current_schema() LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I WHERE tenant_id <> %L)', t.tablename, '00000000-0000-4000-8000-000000000001') INTO has_others;
    IF has_others THEN RAISE EXCEPTION 'Another tenant has data in %: going back would mix it up', t.tablename; END IF;
    EXECUTE format('DROP POLICY tenant_only ON %I', t.tablename);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;
DROP POLICY own_accounts ON "tenant_members";
ALTER TABLE "tenant_members" DISABLE ROW LEVEL SECURITY;
DROP FUNCTION protect_tenant_tables();
DROP FUNCTION check_same_tenant() CASCADE; -- With its triggers.
ALTER TABLE "users" DROP CONSTRAINT "users_staff_on_main_only";

-- DropIndex
DROP INDEX "users_tenant_id_email_key";

-- DropIndex
DROP INDEX "user_preferences_tenant_id_idx";

-- DropIndex
DROP INDEX "oauth_accounts_tenant_id_provider_provider_account_id_key";

-- DropIndex
DROP INDEX "refresh_tokens_tenant_id_idx";

-- DropIndex
DROP INDEX "password_reset_tokens_tenant_id_idx";

-- DropIndex
DROP INDEX "consultants_tenant_id_idx";

-- DropIndex
DROP INDEX "consultant_payouts_tenant_id_idx";

-- DropIndex
DROP INDEX "consultant_specialties_tenant_id_idx";

-- DropIndex
DROP INDEX "consultant_availability_tenant_id_idx";

-- DropIndex
DROP INDEX "availability_exceptions_tenant_id_idx";

-- DropIndex
DROP INDEX "appointments_tenant_id_idx";

-- DropIndex
DROP INDEX "payments_tenant_id_idx";

-- DropIndex
DROP INDEX "invoices_tenant_id_invoice_number_key";

-- DropIndex
DROP INDEX "subscriptions_tenant_id_idx";

-- DropIndex
DROP INDEX "documents_tenant_id_idx";

-- DropIndex
DROP INDEX "document_shares_tenant_id_idx";

-- DropIndex
DROP INDEX "notifications_tenant_id_idx";

-- DropIndex
DROP INDEX "ai_chat_sessions_tenant_id_idx";

-- DropIndex
DROP INDEX "ai_chat_messages_tenant_id_idx";

-- DropIndex
DROP INDEX "reviews_tenant_id_idx";

-- DropIndex
DROP INDEX "consents_tenant_id_idx";

-- DropIndex
DROP INDEX "audit_logs_tenant_id_idx";

-- DropIndex
DROP INDEX "kyc_records_tenant_id_idx";

-- DropIndex
DROP INDEX "conversations_tenant_id_idx";

-- DropIndex
DROP INDEX "messages_tenant_id_idx";

-- DropIndex
DROP INDEX "referral_codes_tenant_id_code_key";

-- DropIndex
DROP INDEX "analytics_events_tenant_id_idx";

-- AlterTable
ALTER TABLE "users" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "user_preferences" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "oauth_accounts" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "refresh_tokens" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "password_reset_tokens" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "consultants" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "consultant_payouts" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "consultant_specialties" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "consultant_availability" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "availability_exceptions" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "appointments" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "payments" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "invoices" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "subscriptions" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "documents" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "document_shares" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "notifications" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "ai_chat_sessions" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "ai_chat_messages" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "reviews" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "consents" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "audit_logs" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "kyc_records" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "conversations" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "messages" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "referral_codes" DROP COLUMN "tenant_id";

-- AlterTable
ALTER TABLE "analytics_events" DROP COLUMN "tenant_id";

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_accounts_provider_provider_account_id_key" ON "oauth_accounts"("provider", "provider_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoice_number_key" ON "invoices"("invoice_number");

-- CreateIndex
CREATE UNIQUE INDEX "referral_codes_code_key" ON "referral_codes"("code");

DROP FUNCTION current_tenant_id();
DELETE FROM "tenants" WHERE "id" = '00000000-0000-4000-8000-000000000001';
-- Other databases on this server may still use the role, so it stays without rights here.
DROP OWNED BY platform_tenant;
UPDATE "_prisma_migrations" SET "finished_at" = NULL WHERE "migration_name" = '20261224120000_tenant_data';
