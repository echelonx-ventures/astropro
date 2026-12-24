-- Currencies are settings of each tenant now, and a person has a country.
ALTER TABLE "users" ADD COLUMN "country" TEXT;

-- Without a choice of their own, people get the currency of their country or
-- the first one of the site. USD was only what everybody got.
ALTER TABLE "users" ALTER COLUMN "currency" DROP NOT NULL, ALTER COLUMN "currency" DROP DEFAULT;
UPDATE "users" SET "currency" = NULL WHERE "currency" = 'USD';

-- The API always says which currency a price is in.
ALTER TABLE "consultants" ALTER COLUMN "currency" DROP DEFAULT;

-- The smallest payout and the reward were saved "in USD". They belong to a
-- currency now, so whoever had changed one gets a list with that amount in it.
CREATE FUNCTION pg_temp.currency_list(payout JSONB, reward JSONB) RETURNS JSONB LANGUAGE sql AS $$
  SELECT jsonb_build_array(
    jsonb_build_object('code', 'USD', 'isOn', true, 'countries', '["US"]'::jsonb, 'payoutMinimum', COALESCE(payout, '50'), 'referralReward', COALESCE(reward, '10')),
    '{"code": "EUR", "isOn": true, "countries": ["AT", "BE", "DE", "ES", "FI", "FR", "GR", "IE", "IT", "NL", "PT"]}'::jsonb,
    '{"code": "GBP", "isOn": true, "countries": ["GB"]}'::jsonb,
    '{"code": "INR", "isOn": true, "countries": ["IN"]}'::jsonb
  )
$$;

-- Tenants first: what one of them had not set was that of the platform.
INSERT INTO "tenant_settings" ("id", "tenant_id", "key", "value", "updated_at")
SELECT gen_random_uuid(), saved."tenant_id", 'currencies.list',
  pg_temp.currency_list(
    COALESCE(MAX(saved."value"::text) FILTER (WHERE saved."key" = 'consultant.payout_minimum_usd'), (SELECT "value"::text FROM "platform_settings" WHERE "key" = 'consultant.payout_minimum_usd'))::jsonb,
    COALESCE(MAX(saved."value"::text) FILTER (WHERE saved."key" = 'referral.reward_usd'), (SELECT "value"::text FROM "platform_settings" WHERE "key" = 'referral.reward_usd'))::jsonb
  ), now()
FROM "tenant_settings" saved
WHERE saved."key" IN ('consultant.payout_minimum_usd', 'referral.reward_usd')
GROUP BY saved."tenant_id";

INSERT INTO "platform_settings" ("id", "key", "value", "description", "updated_at")
SELECT gen_random_uuid(), 'currencies.list',
  pg_temp.currency_list(
    (MAX("value"::text) FILTER (WHERE "key" = 'consultant.payout_minimum_usd'))::jsonb,
    (MAX("value"::text) FILTER (WHERE "key" = 'referral.reward_usd'))::jsonb
  ), 'Currencies', now()
FROM "platform_settings"
WHERE "key" IN ('consultant.payout_minimum_usd', 'referral.reward_usd')
HAVING COUNT(*) > 0;

DELETE FROM "tenant_settings" WHERE "key" IN ('consultant.payout_minimum_usd', 'referral.reward_usd');
DELETE FROM "platform_settings" WHERE "key" IN ('consultant.payout_minimum_usd', 'referral.reward_usd');
