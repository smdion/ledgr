PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_net_worth_annual` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year_end_date` text NOT NULL,
	`gross_income` text,
	`combined_agi` text DEFAULT '0' NOT NULL,
	`ssa_earnings` text,
	`effective_tax_rate` text,
	`taxes_paid` text,
	`cash` text DEFAULT '0' NOT NULL,
	`house_value` text DEFAULT '0' NOT NULL,
	`retirement_total` text DEFAULT '0' NOT NULL,
	`hsa` text DEFAULT '0' NOT NULL,
	`lt_brokerage` text DEFAULT '0' NOT NULL,
	`espp` text DEFAULT '0' NOT NULL,
	`r_brokerage` text DEFAULT '0' NOT NULL,
	`other_assets` text DEFAULT '0' NOT NULL,
	`mortgage_balance` text DEFAULT '0' NOT NULL,
	`other_liabilities` text DEFAULT '0' NOT NULL,
	`tax_free_total` text DEFAULT '0' NOT NULL,
	`tax_deferred_total` text DEFAULT '0' NOT NULL,
	`portfolio_total` text DEFAULT '0' NOT NULL,
	`property_taxes` text,
	`fi_target` text,
	`fi_spending` text,
	`portfolio_by_tax_location` text NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_net_worth_annual`("id", "year_end_date", "gross_income", "combined_agi", "ssa_earnings", "effective_tax_rate", "taxes_paid", "cash", "house_value", "retirement_total", "hsa", "lt_brokerage", "espp", "r_brokerage", "other_assets", "mortgage_balance", "other_liabilities", "tax_free_total", "tax_deferred_total", "portfolio_total", "property_taxes", "fi_target", "fi_spending", "portfolio_by_tax_location") SELECT "id", "year_end_date", "gross_income", "combined_agi", "ssa_earnings", "effective_tax_rate", "taxes_paid", "cash", "house_value", "retirement_total", "hsa", "lt_brokerage", "espp", "r_brokerage", "other_assets", "mortgage_balance", "other_liabilities", "tax_free_total", "tax_deferred_total", "portfolio_total", "property_taxes", "fi_target", "fi_spending", "portfolio_by_tax_location" FROM `net_worth_annual`;--> statement-breakpoint
DROP TABLE `net_worth_annual`;--> statement-breakpoint
ALTER TABLE `__new_net_worth_annual` RENAME TO `net_worth_annual`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `net_worth_annual_year_end_date_unique` ON `net_worth_annual` (`year_end_date`);