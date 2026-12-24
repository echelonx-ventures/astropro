-- What people did not choose themselves is the default language of the site.
-- "en" was only what everybody got.
ALTER TABLE "users" ALTER COLUMN "locale" DROP NOT NULL, ALTER COLUMN "locale" DROP DEFAULT;
UPDATE "users" SET "locale" = NULL WHERE "locale" = 'en';

-- Texts of a tenant in its languages, over those that come with the website.
CREATE TABLE "tenant_translations" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenant_translations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tenant_translations_tenant_id_language_key_key" ON "tenant_translations"("tenant_id", "language", "key");
ALTER TABLE "tenant_translations" ADD CONSTRAINT "tenant_translations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
