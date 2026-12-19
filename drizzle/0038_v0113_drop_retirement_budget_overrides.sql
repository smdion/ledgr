-- v0.11.3 drop retirement_budget_overrides (tag 0038): tag 0031 copied each year's per-person
-- budget change onto every Retirement Profile, and nothing reads the old table. Before this SQL, the
-- converter in src/lib/db/migrate/v0113-drop-budget-overrides.ts deletes the app setting
-- retirement_budget_changes_copied. Restore does the same to an older backup and skips its old rows.
DROP TABLE "retirement_budget_overrides" CASCADE;