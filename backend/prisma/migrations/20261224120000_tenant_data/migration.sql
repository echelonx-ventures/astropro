-- Separates all data by tenant. What exists becomes the first tenant.

-- The tenant of the current transaction; NULL outside of one, which every
-- table but the audit log refuses.
CREATE FUNCTION current_tenant_id() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.tenant_id', true), '') $$;

-- The first tenant. Its id is fixed, so that the application knows it without looking.
INSERT INTO "tenants" ("id", "path", "name", "slug", "status", "updated_at")
VALUES ('00000000-0000-4000-8000-000000000001', '/00000000-0000-4000-8000-000000000001/', 'Main platform', 'main', 'LIVE', now());

-- DropIndex
DROP INDEX "users_email_key";

-- DropIndex
DROP INDEX "oauth_accounts_provider_provider_account_id_key";

-- DropIndex
DROP INDEX "invoices_invoice_number_key";

-- DropIndex
DROP INDEX "referral_codes_code_key";

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "user_preferences" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "oauth_accounts" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "refresh_tokens" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "password_reset_tokens" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "consultants" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "consultant_payouts" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "consultant_specialties" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "consultant_availability" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "availability_exceptions" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "document_shares" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "ai_chat_sessions" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "ai_chat_messages" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "reviews" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "consents" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN     "tenant_id" TEXT DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "kyc_records" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "referral_codes" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- AlterTable
ALTER TABLE "analytics_events" ADD COLUMN     "tenant_id" TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- CreateIndex
CREATE UNIQUE INDEX "users_tenant_id_email_key" ON "users"("tenant_id", "email");

-- CreateIndex
CREATE INDEX "user_preferences_tenant_id_idx" ON "user_preferences"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_accounts_tenant_id_provider_provider_account_id_key" ON "oauth_accounts"("tenant_id", "provider", "provider_account_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_tenant_id_idx" ON "refresh_tokens"("tenant_id");

-- CreateIndex
CREATE INDEX "password_reset_tokens_tenant_id_idx" ON "password_reset_tokens"("tenant_id");

-- CreateIndex
CREATE INDEX "consultants_tenant_id_idx" ON "consultants"("tenant_id");

-- CreateIndex
CREATE INDEX "consultant_payouts_tenant_id_idx" ON "consultant_payouts"("tenant_id");

-- CreateIndex
CREATE INDEX "consultant_specialties_tenant_id_idx" ON "consultant_specialties"("tenant_id");

-- CreateIndex
CREATE INDEX "consultant_availability_tenant_id_idx" ON "consultant_availability"("tenant_id");

-- CreateIndex
CREATE INDEX "availability_exceptions_tenant_id_idx" ON "availability_exceptions"("tenant_id");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_idx" ON "appointments"("tenant_id");

-- CreateIndex
CREATE INDEX "payments_tenant_id_idx" ON "payments"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_tenant_id_invoice_number_key" ON "invoices"("tenant_id", "invoice_number");

-- CreateIndex
CREATE INDEX "subscriptions_tenant_id_idx" ON "subscriptions"("tenant_id");

-- CreateIndex
CREATE INDEX "documents_tenant_id_idx" ON "documents"("tenant_id");

-- CreateIndex
CREATE INDEX "document_shares_tenant_id_idx" ON "document_shares"("tenant_id");

-- CreateIndex
CREATE INDEX "notifications_tenant_id_idx" ON "notifications"("tenant_id");

-- CreateIndex
CREATE INDEX "ai_chat_sessions_tenant_id_idx" ON "ai_chat_sessions"("tenant_id");

-- CreateIndex
CREATE INDEX "ai_chat_messages_tenant_id_idx" ON "ai_chat_messages"("tenant_id");

-- CreateIndex
CREATE INDEX "reviews_tenant_id_idx" ON "reviews"("tenant_id");

-- CreateIndex
CREATE INDEX "consents_tenant_id_idx" ON "consents"("tenant_id");

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_idx" ON "audit_logs"("tenant_id");

-- CreateIndex
CREATE INDEX "kyc_records_tenant_id_idx" ON "kyc_records"("tenant_id");

-- CreateIndex
CREATE INDEX "conversations_tenant_id_idx" ON "conversations"("tenant_id");

-- CreateIndex
CREATE INDEX "messages_tenant_id_idx" ON "messages"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "referral_codes_tenant_id_code_key" ON "referral_codes"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "analytics_events_tenant_id_idx" ON "analytics_events"("tenant_id");

ALTER TABLE "users" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "user_preferences" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "oauth_accounts" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "refresh_tokens" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "password_reset_tokens" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "consultants" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "consultant_payouts" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "consultant_specialties" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "consultant_availability" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "availability_exceptions" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "appointments" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "payments" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "invoices" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "subscriptions" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "documents" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "document_shares" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "notifications" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "ai_chat_sessions" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "ai_chat_messages" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "reviews" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "consents" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "audit_logs" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "kyc_records" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "conversations" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "messages" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "referral_codes" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();
ALTER TABLE "analytics_events" ALTER COLUMN "tenant_id" SET DEFAULT current_tenant_id();

-- What was recorded about tenants themselves belongs to the platform.
UPDATE "audit_logs" SET "tenant_id" = NULL WHERE "entity_type" = 'Tenant';

-- Only the first tenant has staff of the platform; others have members.
ALTER TABLE "users" ADD CONSTRAINT "users_staff_on_main_only"
  CHECK ("role" NOT IN ('ADMIN', 'SUPER_ADMIN') OR "tenant_id" = '00000000-0000-4000-8000-000000000001');

-- Queries for a tenant run as this role. The owner of the tables, whom the
-- application signs in as, is not bound by row level security; this role is.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'platform_tenant') THEN
    CREATE ROLE platform_tenant NOLOGIN;
  END IF;
  EXECUTE format('GRANT platform_tenant TO %I', current_user);
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO platform_tenant', current_schema());
END $$;

-- Foreign keys do not look at row level security, so a known id of another
-- tenant could be linked to. This refuses it.
CREATE FUNCTION check_same_tenant() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  reference text := to_jsonb(NEW) ->> TG_ARGV[0];
  is_same boolean;
BEGIN
  IF reference IS NULL THEN RETURN NEW; END IF;
  EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I WHERE id = $1 AND tenant_id = $2)', TG_TABLE_SCHEMA, TG_ARGV[1])
    INTO is_same USING reference, NEW.tenant_id;
  IF NOT is_same THEN
    RAISE foreign_key_violation USING MESSAGE = format('%s.%s refers to a row that is not there', TG_TABLE_NAME, TG_ARGV[0]);
  END IF;
  RETURN NEW;
END $$;

-- Protects every table that has a tenant. Can be run again: later migrations do.
CREATE FUNCTION protect_tenant_tables() RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  t record;
  fk record;
BEGIN
  FOR t IN
    SELECT c.oid, c.relname FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id'
    WHERE c.relkind = 'r' AND c.relnamespace = current_schema()::regnamespace AND NOT a.attisdropped
      -- These describe tenants and are for the platform only.
      AND c.relname NOT LIKE 'tenant\_%'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.relname);
    EXECUTE format('DROP POLICY IF EXISTS tenant_only ON %I', t.relname);
    EXECUTE format('CREATE POLICY tenant_only ON %I USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id())', t.relname);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO platform_tenant', t.relname);
    FOR fk IN
      SELECT a.attname, c.conname, r.relname FROM pg_constraint c
      JOIN pg_class r ON r.oid = c.confrelid
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f' AND c.conrelid = t.oid AND r.relname NOT LIKE 'tenant%'
        -- Somebody from above may act in a tenant, and the audit log says who.
        AND NOT (t.relname = 'audit_logs' AND a.attname = 'user_id')
    LOOP
      EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', 'same_tenant_' || fk.attname, t.relname);
      EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OF %I, tenant_id ON %I FOR EACH ROW EXECUTE FUNCTION check_same_tenant(%L, %L)',
        'same_tenant_' || fk.attname, fk.attname, t.relname, fk.attname, fk.relname);
    END LOOP;
  END LOOP;
  -- The audit log is written and read. Only the address of a closed account can be blanked.
  REVOKE UPDATE, DELETE ON "audit_logs" FROM platform_tenant;
  GRANT UPDATE ("ip_address", "user_agent") ON "audit_logs" TO platform_tenant;
  EXECUTE format('GRANT USAGE ON ALL SEQUENCES IN SCHEMA %I TO platform_tenant', current_schema());
END $$;

SELECT protect_tenant_tables();

-- The same for all tenants, and changed by the platform only.
GRANT SELECT ON "prompt_templates" TO platform_tenant;

-- An account may know whether it manages tenants.
ALTER TABLE "tenant_members" ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_accounts ON "tenant_members" FOR SELECT
  USING (EXISTS (SELECT 1 FROM "users" u WHERE u."id" = "user_id"));
GRANT SELECT ON "tenant_members" TO platform_tenant;
