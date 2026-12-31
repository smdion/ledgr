DROP TABLE `budget_income_adjustments`;--> statement-breakpoint
DROP TABLE `brokerage_planned_transactions`;--> statement-breakpoint
DROP TABLE `fpl_by_household`;--> statement-breakpoint
DROP TABLE `glide_path_allocations`;--> statement-breakpoint
DROP TABLE `mc_user_presets`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_people` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`date_of_birth` text NOT NULL,
	`is_primary_user` integer DEFAULT false NOT NULL,
	`medicare_part_d` integer DEFAULT true NOT NULL,
	`medicare_start` text
);
--> statement-breakpoint
INSERT INTO `__new_people`("id", "name", "date_of_birth", "is_primary_user", "medicare_part_d", "medicare_start") SELECT "id", "name", "date_of_birth", "is_primary_user", "medicare_part_d", "medicare_start" FROM `people`;--> statement-breakpoint
DROP TABLE `people`;--> statement-breakpoint
ALTER TABLE `__new_people` RENAME TO `people`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `contribution_accounts` DROP COLUMN `allocation_priority`;--> statement-breakpoint
ALTER TABLE `performance_accounts` DROP COLUMN `allow_penalized_withdrawals`;--> statement-breakpoint
ALTER TABLE `mortgage_extra_payments` DROP COLUMN `is_actual`;--> statement-breakpoint
ALTER TABLE `retirement_settings` DROP COLUMN `return_after_retirement`;--> statement-breakpoint
ALTER TABLE `retirement_settings` DROP COLUMN `gross_up_for_taxes`;--> statement-breakpoint
ALTER TABLE `retirement_settings` DROP COLUMN `roth_bracket_overlay`;--> statement-breakpoint
ALTER TABLE `retirement_settings` DROP COLUMN `discretionary_withdrawal_order`;--> statement-breakpoint
ALTER TABLE `retirement_settings` DROP COLUMN `qcd_maximize`;--> statement-breakpoint
ALTER TABLE `retirement_settings` DROP COLUMN `rmd_smoothing_enabled`;--> statement-breakpoint
ALTER TABLE `retirement_settings` DROP COLUMN `rmd_smoothing_max_bracket_target`;--> statement-breakpoint
ALTER TABLE `retirement_settings` DROP COLUMN `gap_year_draws`;--> statement-breakpoint
ALTER TABLE `retirement_settings` DROP COLUMN `enable_aca_awareness`;--> statement-breakpoint
ALTER TABLE `retirement_settings` DROP COLUMN `household_size`;--> statement-breakpoint
ALTER TABLE `retirement_settings` DROP COLUMN `distribution_tax_rate_hsa`;--> statement-breakpoint
ALTER TABLE `retirement_profiles` DROP COLUMN `growth`;--> statement-breakpoint
ALTER TABLE `projection_cache` DROP COLUMN `seed`;