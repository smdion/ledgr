-- v0.11.3 drop what-if refinance (tag 0044): a saved mortgage what-if carries no refinance rate or term.
-- No screen writes or reads them; the refinance calculator keeps its own unsaved inputs. No converter
-- runs. Restore strips the columns from an older backup (src/lib/db/migrate/v0113-drop-whatif-refinance.ts).
ALTER TABLE "mortgage_what_if_scenarios" DROP COLUMN IF EXISTS "refinance_rate";--> statement-breakpoint
ALTER TABLE "mortgage_what_if_scenarios" DROP COLUMN IF EXISTS "refinance_term";