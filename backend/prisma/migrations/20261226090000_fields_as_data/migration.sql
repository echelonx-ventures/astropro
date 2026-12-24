-- Fields are settings of each tenant now, not a fixed list. Every row keeps
-- the field it has. As long as only the four old ones are used, the way back
-- is: CREATE TYPE again, and ALTER COLUMN ... TYPE ... USING "domain"::"ConsultantDomain".
ALTER TABLE "consultants" ALTER COLUMN "domain" TYPE TEXT USING "domain"::TEXT;
ALTER TABLE "appointments" ALTER COLUMN "domain" TYPE TEXT USING "domain"::TEXT;
ALTER TABLE "ai_chat_sessions" ALTER COLUMN "domain" TYPE TEXT USING "domain"::TEXT;
ALTER TABLE "prompt_templates" ALTER COLUMN "domain" TYPE TEXT USING "domain"::TEXT;
DROP TYPE "ConsultantDomain";
