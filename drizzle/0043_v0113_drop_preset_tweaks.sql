-- v0.11.3 drop preset tweaks (tag 0043): the glide paths carry no return or volatility scaling, no
-- inflation, clamp or description of their own, and no per-class return overrides. The Simulation reads
-- the household's settings and the asset classes, so nothing reads these. No converter runs. Restore
-- strips the columns and the table from an older backup (src/lib/db/migrate/v0113-drop-preset-tweaks.ts).
DROP TABLE "mc_preset_return_overrides" CASCADE;--> statement-breakpoint
ALTER TABLE "mc_presets" DROP COLUMN IF EXISTS "description";--> statement-breakpoint
ALTER TABLE "mc_presets" DROP COLUMN IF EXISTS "return_multiplier";--> statement-breakpoint
ALTER TABLE "mc_presets" DROP COLUMN IF EXISTS "vol_multiplier";--> statement-breakpoint
ALTER TABLE "mc_presets" DROP COLUMN IF EXISTS "inflation_mean";--> statement-breakpoint
ALTER TABLE "mc_presets" DROP COLUMN IF EXISTS "inflation_std_dev";--> statement-breakpoint
ALTER TABLE "mc_presets" DROP COLUMN IF EXISTS "return_clamp_min";--> statement-breakpoint
ALTER TABLE "mc_presets" DROP COLUMN IF EXISTS "return_clamp_max";