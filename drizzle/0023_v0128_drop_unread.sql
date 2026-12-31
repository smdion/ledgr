ALTER TABLE "budget_income_adjustments" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brokerage_planned_transactions" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fpl_by_household" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "glide_path_allocations" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "mc_user_presets" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "budget_income_adjustments" CASCADE;--> statement-breakpoint
DROP TABLE "brokerage_planned_transactions" CASCADE;--> statement-breakpoint
DROP TABLE "fpl_by_household" CASCADE;--> statement-breakpoint
DROP TABLE "glide_path_allocations" CASCADE;--> statement-breakpoint
DROP TABLE "mc_user_presets" CASCADE;--> statement-breakpoint
ALTER TABLE "people" DROP CONSTRAINT "people_spouse_person_id_people_id_fk";
--> statement-breakpoint
DROP INDEX "people_spouse_person_id_idx";--> statement-breakpoint
ALTER TABLE "people" DROP COLUMN "spouse_person_id";--> statement-breakpoint
ALTER TABLE "contribution_accounts" DROP COLUMN "allocation_priority";--> statement-breakpoint
ALTER TABLE "performance_accounts" DROP COLUMN "allow_penalized_withdrawals";--> statement-breakpoint
ALTER TABLE "mortgage_extra_payments" DROP COLUMN "is_actual";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN "return_after_retirement";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN "gross_up_for_taxes";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN "roth_bracket_overlay";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN "discretionary_withdrawal_order";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN "qcd_maximize";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN "rmd_smoothing_enabled";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN "rmd_smoothing_max_bracket_target";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN "gap_year_draws";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN "enable_aca_awareness";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN "household_size";--> statement-breakpoint
ALTER TABLE "retirement_settings" DROP COLUMN "distribution_tax_rate_hsa";--> statement-breakpoint
ALTER TABLE "retirement_profiles" DROP COLUMN "growth";--> statement-breakpoint
ALTER TABLE "projection_cache" DROP COLUMN "seed";