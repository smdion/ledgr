CREATE TABLE `homes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`purchase_price` text NOT NULL,
	`estimated_value` text
);
--> statement-breakpoint
CREATE TABLE `loan_home_values_before_bridge` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`loan_id` integer NOT NULL,
	`property_value_purchase` text NOT NULL,
	`property_value_estimated` text,
	`use_purchase_or_estimated` text NOT NULL
);
