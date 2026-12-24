-- Every version of a tenant's own terms, privacy and refund texts, for good:
-- people accepted one of them. NULL: back to the standard text. Like all
-- tables named tenant_..., only the platform itself can read it.
CREATE TABLE "tenant_legal_texts" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "text" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_legal_texts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "tenant_legal_texts_tenant_id_key_created_at_idx" ON "tenant_legal_texts"("tenant_id", "key", "created_at");
ALTER TABLE "tenant_legal_texts" ADD CONSTRAINT "tenant_legal_texts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Visitors now see this name. Until here the website had it in its code.
UPDATE "tenants" SET "name" = 'Consultancy Platform'
WHERE "id" = '00000000-0000-4000-8000-000000000001' AND "name" = 'Main platform';
