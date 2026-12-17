-- v0.11.3 retirement person values. Before this SQL, the converter in
-- src/lib/db/migrate/v0113-retirement-person-values.ts gives each person in a
-- profile with a settings row a retirement_profile_people row. An empty start
-- age there takes the household row's, and an empty Social Security amount the
-- person's own settings row's. Then the settings table drops the copies.
-- Restore does the same to an older backup.
ALTER TABLE "retirement_settings" DROP COLUMN IF EXISTS "retirement_age";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN IF EXISTS "end_age";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN IF EXISTS "social_security_monthly";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN IF EXISTS "ss_start_age";
