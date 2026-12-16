-- v0.11.3 first-admin latch (the latch tag). An install that has a person
-- but no boolean onboarding_completed gets it true, so the first-admin gate
-- (firstRunState) stays closed once every person is deleted. A set flag stays
-- as it is: false keeps the gate open on purpose. An install with no person
-- is left alone (a fresh install's wizard sets the flag). No schema change,
-- and a replay writes nothing. A restore or import keeps a closed gate closed
-- by its own step (settleFirstRunGate, withInstallationRows). The value is
-- JSON text; json_type runs only on valid JSON (it refuses anything else).
INSERT INTO `app_settings` (`key`, `value`)
SELECT 'onboarding_completed', 'true'
WHERE EXISTS (SELECT 1 FROM `people`)
ON CONFLICT (`key`) DO NOTHING;--> statement-breakpoint
UPDATE `app_settings` SET `value` = 'true'
WHERE `key` = 'onboarding_completed'
  AND COALESCE(CASE WHEN json_valid(`value`) THEN json_type(`value`) END, '') NOT IN ('true', 'false')
  AND EXISTS (SELECT 1 FROM `people`);
