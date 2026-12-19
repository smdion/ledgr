-- v0.11.3 one active budget profile: at most one budget profile is active, held by a partial unique index.
-- Before this SQL, the converter in src/lib/db/migrate/v0113-one-active-budget-profile.ts keeps the lowest id
-- of the profiles marked active (the one every read already picks) and marks the others inactive. No profile
-- or budget item is deleted or moved. Restore does the same to an older backup.
CREATE UNIQUE INDEX "budget_profiles_one_active_idx" ON "budget_profiles" USING btree ("is_active") WHERE "budget_profiles"."is_active" = true;
