-- v0.12.8: Changes by year belong to a Retirement Profile. The converter in
-- src/lib/db/migrate/v0128-changes-by-profile.ts runs after this SQL and on restore of an older
-- backup: it copies each household-wide change onto every profile.
DROP INDEX `projection_overrides_type_idx`;--> statement-breakpoint
ALTER TABLE `projection_overrides` ADD `profile_id` integer REFERENCES retirement_profiles(id) ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX `projection_overrides_profile_type_idx` ON `projection_overrides` (`profile_id`,`override_type`);--> statement-breakpoint
CREATE UNIQUE INDEX `projection_overrides_household_type_idx` ON `projection_overrides` (`override_type`) WHERE "projection_overrides"."profile_id" IS NULL;--> statement-breakpoint
DROP INDEX `retirement_salary_overrides_person_year_idx`;--> statement-breakpoint
ALTER TABLE `retirement_salary_overrides` ADD `profile_id` integer REFERENCES retirement_profiles(id) ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX `retirement_salary_overrides_profile_person_year_idx` ON `retirement_salary_overrides` (`profile_id`,`person_id`,`projection_year`);