-- v0.12.8: the active Contribution, Salary and Retirement Profile is marked on its own row, at most
-- one of each. The converter in src/lib/db/migrate/v0128-active-profiles.ts runs after this SQL and
-- on restore of an older backup: it marks the profile each old setting named.
ALTER TABLE "retirement_profiles" ADD COLUMN "is_active" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contribution_profiles" ADD COLUMN "is_active" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "salary_profiles" ADD COLUMN "is_active" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "retirement_profiles_one_active_idx" ON "retirement_profiles" USING btree ("is_active") WHERE "retirement_profiles"."is_active" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "contribution_profiles_one_active_idx" ON "contribution_profiles" USING btree ("is_active") WHERE "contribution_profiles"."is_active" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "salary_profiles_one_active_idx" ON "salary_profiles" USING btree ("is_active") WHERE "salary_profiles"."is_active" = true;