-- v0.12.8: Changes by year belong to a Retirement Profile. The converter in
-- src/lib/db/migrate/v0128-changes-by-profile.ts runs after this SQL and on restore of an older
-- backup: it copies each household-wide change onto every profile.
DROP INDEX "projection_overrides_type_idx";--> statement-breakpoint
DROP INDEX "retirement_salary_overrides_person_year_idx";--> statement-breakpoint
ALTER TABLE "projection_overrides" ADD COLUMN "profile_id" integer;--> statement-breakpoint
ALTER TABLE "retirement_salary_overrides" ADD COLUMN "profile_id" integer;--> statement-breakpoint
ALTER TABLE "projection_overrides" ADD CONSTRAINT "projection_overrides_profile_id_retirement_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."retirement_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retirement_salary_overrides" ADD CONSTRAINT "retirement_salary_overrides_profile_id_retirement_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."retirement_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "projection_overrides_profile_type_idx" ON "projection_overrides" USING btree ("profile_id","override_type");--> statement-breakpoint
CREATE UNIQUE INDEX "projection_overrides_household_type_idx" ON "projection_overrides" USING btree ("override_type") WHERE "projection_overrides"."profile_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "retirement_salary_overrides_profile_person_year_idx" ON "retirement_salary_overrides" USING btree ("profile_id","person_id","projection_year");