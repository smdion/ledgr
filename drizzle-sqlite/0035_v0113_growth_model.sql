-- v0.11.3 one growth model (tag 0035): each Retirement Profile holds a glide path key
-- (default = Moderate), a growth choice (table = the return % table) and its own Custom rows.
-- Schema only: every existing profile reads Moderate and the return table.
CREATE TABLE `retirement_profile_glide_paths` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`age` integer NOT NULL,
	`asset_class_id` integer NOT NULL,
	`allocation` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `retirement_profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`asset_class_id`) REFERENCES `asset_class_params`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `retirement_profile_gp_idx` ON `retirement_profile_glide_paths` (`profile_id`,`age`,`asset_class_id`);--> statement-breakpoint
CREATE INDEX `retirement_profile_gp_profile_idx` ON `retirement_profile_glide_paths` (`profile_id`);--> statement-breakpoint
CREATE INDEX `retirement_profile_gp_asset_class_idx` ON `retirement_profile_glide_paths` (`asset_class_id`);--> statement-breakpoint
ALTER TABLE `retirement_profiles` ADD `glide_path` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE `retirement_profiles` ADD `growth` text DEFAULT 'table' NOT NULL;