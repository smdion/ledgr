PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_property_taxes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year` integer NOT NULL,
	`assessed_value` text,
	`tax_amount` text NOT NULL,
	`note` text
);
--> statement-breakpoint
INSERT INTO `__new_property_taxes`("id", "year", "assessed_value", "tax_amount", "note") SELECT "id", "year", "assessed_value", "tax_amount", "note" FROM `property_taxes`;--> statement-breakpoint
DROP TABLE `property_taxes`;--> statement-breakpoint
ALTER TABLE `__new_property_taxes` RENAME TO `property_taxes`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `property_taxes_year_idx` ON `property_taxes` (`year`);