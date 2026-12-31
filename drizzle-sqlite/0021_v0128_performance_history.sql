CREATE TABLE `annual_performance_before_bridge` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year` integer NOT NULL,
	`category` text NOT NULL,
	`beginning_balance` text NOT NULL,
	`total_contributions` text NOT NULL,
	`yearly_gain_loss` text NOT NULL,
	`ending_balance` text NOT NULL,
	`annual_return_pct` text,
	`employer_contributions` text NOT NULL,
	`distributions` text NOT NULL,
	`fees` text NOT NULL,
	`rollovers` text NOT NULL,
	`lifetime_gains` text NOT NULL,
	`lifetime_contributions` text NOT NULL,
	`lifetime_match` text NOT NULL,
	`is_current_year` integer NOT NULL,
	`is_finalized` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `performance_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year` integer NOT NULL,
	`category` text NOT NULL,
	`beginning_balance` text NOT NULL,
	`total_contributions` text NOT NULL,
	`yearly_gain_loss` text NOT NULL,
	`ending_balance` text NOT NULL,
	`employer_contributions` text NOT NULL,
	`distributions` text NOT NULL,
	`fees` text NOT NULL,
	`rollovers` text NOT NULL,
	`annual_return_pct` text,
	`lifetime_gains` text NOT NULL,
	`lifetime_contributions` text NOT NULL,
	`lifetime_match` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `performance_history_year_category_idx` ON `performance_history` (`year`,`category`);