CREATE TABLE `year_close_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year` integer NOT NULL,
	`recorded_on` text NOT NULL,
	`record` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `year_close_records_year_unique` ON `year_close_records` (`year`);