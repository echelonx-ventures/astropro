-- What the AI chat is told is now a setting (ai.fields). The four prompts that came with
-- the platform needed a birth chart, which the chat never had, so they are not taken over.
-- Prompts that somebody added are: for each field the one that the chat used.
INSERT INTO "platform_settings" ("id", "key", "value", "description", "updated_at")
SELECT gen_random_uuid(), 'ai.fields', jsonb_agg(jsonb_build_object('field', "domain", 'instructions', left("system_prompt", 20000))), 'For single fields', now()
FROM (
  SELECT DISTINCT ON ("domain") "domain", "system_prompt"
  FROM "prompt_templates"
  WHERE "is_active" AND btrim("system_prompt") <> '' AND "name" NOT IN (
    'astrology-natal-chart-reading', 'astrology-compatibility-analysis', 'astrology-panchang-guidance',
    'astrology-muhurta-selection'
  )
  ORDER BY "domain", "version" DESC
) AS used
HAVING count(*) > 0
ON CONFLICT ("key") DO NOTHING;

DROP TABLE "prompt_templates";
