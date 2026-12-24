-- A mobile number that somebody has confirmed and can sign in with, such as +919876543210.
-- The number in "phone" is only for contact, and can be anything.
ALTER TABLE "users" ADD COLUMN "sign_in_phone" TEXT;
CREATE UNIQUE INDEX "users_tenant_id_sign_in_phone_key" ON "users"("tenant_id", "sign_in_phone");

-- Every time a tenant asked its customers to accept a legal text again. Who has not
-- accepted this version, or anything since, is asked. A version of NULL: stop asking.
-- Like all tables named tenant_..., only the platform itself can read it.
CREATE TABLE "tenant_consent_requests" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "version" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_consent_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "tenant_consent_requests_tenant_id_page_created_at_idx" ON "tenant_consent_requests"("tenant_id", "page", "created_at");
ALTER TABLE "tenant_consent_requests" ADD CONSTRAINT "tenant_consent_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
