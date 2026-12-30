-- v0.12.5: each budget line says what it counts as. Filled here once, from the mapping by category
-- name that Settings kept, or from its default list when none was saved. Not a converter: those run
-- again on every restore, which would sort a line someone left unsorted. A restore does this for
-- backups from before this tag (backup/restore-counts-as.ts). The list leaves out the starter
-- budget's "Not in Emergency Fund", which mixes giving with saving: its lines stay unsorted.
ALTER TABLE "budget_items" ADD COLUMN "counts_as" text;--> statement-breakpoint
WITH "saved" AS (
  SELECT "value" FROM "app_settings"
  WHERE "key" = 'living_cost_mapping' AND jsonb_typeof("value") = 'object'
), "mapping" AS (
  SELECT "value" FROM "saved"
  UNION ALL
  SELECT '{"Housing":["Housing"],"Food":["Food"],"Transportation":["Transportation"],"Utilities":["Utilities","Water/Sewer"],"Insurance":["Insurance"],"Savings":["Savings","Retirement","Contributions"],"Personal":["Personal","Personal Care","Education"],"Recreation":["Fun Money","Recreation","Travel"],"Giving":["Giving"],"House Upkeep":["House Upkeep","Maintenance"]}'::jsonb
  WHERE NOT EXISTS (SELECT 1 FROM "saved")
), "ranges" ("place", "name", "kind") AS (
  VALUES (1, 'Housing', 'housing'), (2, 'Food', 'food'), (3, 'Transportation', 'transportation'),
    (4, 'Utilities', 'utilities'), (5, 'Insurance', 'insurance'), (6, 'Savings', 'saving'),
    (7, 'Personal', 'personal'), (8, 'Recreation', 'recreation'), (9, 'Giving', 'giving'),
    (10, 'House Upkeep', 'housing')
), "named" AS (
  -- A category under two names takes the first, in the order above.
  SELECT DISTINCT ON ("listed"."category") "listed"."category", "ranges"."kind"
  FROM "mapping" CROSS JOIN "ranges" CROSS JOIN LATERAL jsonb_array_elements_text(
    CASE WHEN jsonb_typeof("mapping"."value" -> "ranges"."name") = 'array'
      THEN "mapping"."value" -> "ranges"."name" ELSE '[]'::jsonb END
  ) AS "listed" ("category")
  ORDER BY "listed"."category", "ranges"."place"
)
UPDATE "budget_items" SET "counts_as" = "named"."kind"
FROM "named" WHERE "budget_items"."category" = "named"."category";
