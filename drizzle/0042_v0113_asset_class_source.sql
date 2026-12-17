-- v0.11.3 asset-class source (tag 0042): where each asset class's mean and volatility come from
-- (a published series and its years, or a Ledgr estimate), and what kind of mean it holds.
-- Nullable, no default. After this SQL, the converter in src/lib/db/migrate/v0113-asset-class-source.ts
-- gives each row a kind (and its source at the old shipped figures), and moves the old shipped
-- stock row to the shipped figures. Restore does the same to an older backup. Nothing is deleted.
ALTER TABLE "asset_class_params" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "asset_class_params" ADD COLUMN "first_year" integer;--> statement-breakpoint
ALTER TABLE "asset_class_params" ADD COLUMN "last_year" integer;--> statement-breakpoint
ALTER TABLE "asset_class_params" ADD COLUMN "kind" text;
