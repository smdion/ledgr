-- v0.11.3 FI rate (tag 0045): each Retirement Profile holds its own FI rate.
-- After this SQL, the converter in src/lib/db/migrate/v0113-fi-rate.ts copies each profile's
-- Initial Withdrawal Rate (its household settings row's withdrawal_rate, the row the FI target
-- read) into fi_rate. A profile with no settings row stays null and reads the default 4%,
-- as before. Restore does the same to an older backup.
ALTER TABLE "retirement_profiles" ADD COLUMN "fi_rate" numeric(8, 6);
