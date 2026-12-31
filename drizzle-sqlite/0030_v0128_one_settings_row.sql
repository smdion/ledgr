PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_retirement_settings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`person_id` integer,
	`annual_inflation` text NOT NULL,
	`post_retirement_inflation` text,
	`salary_cap` text,
	`tax_multiplier` text DEFAULT '1.0' NOT NULL,
	`roth_bracket_target` text DEFAULT '0.12',
	`enable_roth_conversions` integer DEFAULT false NOT NULL,
	`roth_conversion_target` text,
	`withdrawal_strategy` text DEFAULT 'fixed' NOT NULL,
	`withdrawal_routing_mode` text DEFAULT 'bracket_filling' NOT NULL,
	`withdrawal_order` text,
	`withdrawal_splits` text,
	`gk_upper_guardrail` text DEFAULT '0.80',
	`gk_lower_guardrail` text DEFAULT '1.20',
	`gk_increase_pct` text DEFAULT '0.10',
	`gk_decrease_pct` text DEFAULT '0.10',
	`gk_skip_inflation_after_loss` integer DEFAULT true NOT NULL,
	`sd_annual_decline_rate` text DEFAULT '0.02',
	`cp_withdrawal_percent` text DEFAULT '0.05',
	`cp_floor_percent` text DEFAULT '0.90',
	`en_withdrawal_percent` text DEFAULT '0.05',
	`en_rolling_years` integer DEFAULT 10,
	`en_floor_percent` text DEFAULT '0.90',
	`vd_base_percent` text DEFAULT '0.05',
	`vd_ceiling_percent` text DEFAULT '0.05',
	`vd_floor_percent` text DEFAULT '0.025',
	`rmd_multiplier` text DEFAULT '1.0',
	`vpw_cap` text,
	`vpw_end_age` integer,
	`ss_in_amount` integer,
	`cp_ss_in_amount` integer,
	`en_ss_in_amount` integer,
	`vd_ss_in_amount` integer,
	`rmd_ss_in_amount` integer,
	`vpw_ss_in_amount` integer,
	`rmd_excess_handling` text DEFAULT 'reinvest' NOT NULL,
	`rmd_excess_target_performance_account_id` integer,
	`enable_irmaa_awareness` integer DEFAULT false NOT NULL,
	`gap_year_stop_saving` integer DEFAULT false NOT NULL,
	`irmaa_on_top_of_budget` integer DEFAULT false NOT NULL,
	`filing_status` text,
	`profile_id` integer,
	`distribution_tax_rate_traditional` text,
	`distribution_tax_rate_roth` text,
	`distribution_tax_rate_brokerage` text,
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`rmd_excess_target_performance_account_id`) REFERENCES `performance_accounts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`profile_id`) REFERENCES `retirement_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_retirement_settings`("id", "person_id", "annual_inflation", "post_retirement_inflation", "salary_cap", "tax_multiplier", "roth_bracket_target", "enable_roth_conversions", "roth_conversion_target", "withdrawal_strategy", "withdrawal_routing_mode", "withdrawal_order", "withdrawal_splits", "gk_upper_guardrail", "gk_lower_guardrail", "gk_increase_pct", "gk_decrease_pct", "gk_skip_inflation_after_loss", "sd_annual_decline_rate", "cp_withdrawal_percent", "cp_floor_percent", "en_withdrawal_percent", "en_rolling_years", "en_floor_percent", "vd_base_percent", "vd_ceiling_percent", "vd_floor_percent", "rmd_multiplier", "vpw_cap", "vpw_end_age", "ss_in_amount", "cp_ss_in_amount", "en_ss_in_amount", "vd_ss_in_amount", "rmd_ss_in_amount", "vpw_ss_in_amount", "rmd_excess_handling", "rmd_excess_target_performance_account_id", "enable_irmaa_awareness", "gap_year_stop_saving", "irmaa_on_top_of_budget", "filing_status", "profile_id", "distribution_tax_rate_traditional", "distribution_tax_rate_roth", "distribution_tax_rate_brokerage") SELECT "id", "person_id", "annual_inflation", "post_retirement_inflation", "salary_cap", "tax_multiplier", "roth_bracket_target", "enable_roth_conversions", "roth_conversion_target", "withdrawal_strategy", "withdrawal_routing_mode", "withdrawal_order", "withdrawal_splits", "gk_upper_guardrail", "gk_lower_guardrail", "gk_increase_pct", "gk_decrease_pct", "gk_skip_inflation_after_loss", "sd_annual_decline_rate", "cp_withdrawal_percent", "cp_floor_percent", "en_withdrawal_percent", "en_rolling_years", "en_floor_percent", "vd_base_percent", "vd_ceiling_percent", "vd_floor_percent", "rmd_multiplier", "vpw_cap", "vpw_end_age", "ss_in_amount", "cp_ss_in_amount", "en_ss_in_amount", "vd_ss_in_amount", "rmd_ss_in_amount", "vpw_ss_in_amount", "rmd_excess_handling", "rmd_excess_target_performance_account_id", "enable_irmaa_awareness", "gap_year_stop_saving", "irmaa_on_top_of_budget", "filing_status", "profile_id", "distribution_tax_rate_traditional", "distribution_tax_rate_roth", "distribution_tax_rate_brokerage" FROM `retirement_settings`;--> statement-breakpoint
DROP TABLE `retirement_settings`;--> statement-breakpoint
ALTER TABLE `__new_retirement_settings` RENAME TO `retirement_settings`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `retirement_settings_person_id_idx` ON `retirement_settings` (`person_id`);--> statement-breakpoint
CREATE INDEX `retirement_settings_rmd_excess_target_idx` ON `retirement_settings` (`rmd_excess_target_performance_account_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `retirement_settings_profile_unq` ON `retirement_settings` (`profile_id`);