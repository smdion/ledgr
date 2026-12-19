-- v0.11.3 one growth model (tag 0035): each Retirement Profile holds a glide path key
-- (default = Moderate), a growth choice (table = the return % table) and its own Custom rows.
-- Schema only: every existing profile reads Moderate and the return table.
CREATE TABLE "retirement_profile_glide_paths" (
	"id" serial PRIMARY KEY NOT NULL,
	"profile_id" integer NOT NULL,
	"age" integer NOT NULL,
	"asset_class_id" integer NOT NULL,
	"allocation" numeric(12, 6) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retirement_profiles" ADD COLUMN "glide_path" varchar(20) DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE "retirement_profiles" ADD COLUMN "growth" varchar(10) DEFAULT 'table' NOT NULL;--> statement-breakpoint
ALTER TABLE "retirement_profile_glide_paths" ADD CONSTRAINT "retirement_profile_glide_paths_profile_id_retirement_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."retirement_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retirement_profile_glide_paths" ADD CONSTRAINT "retirement_profile_glide_paths_asset_class_id_asset_class_params_id_fk" FOREIGN KEY ("asset_class_id") REFERENCES "public"."asset_class_params"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retirement_profile_gp_idx" ON "retirement_profile_glide_paths" USING btree ("profile_id","age","asset_class_id");--> statement-breakpoint
CREATE INDEX "retirement_profile_gp_profile_idx" ON "retirement_profile_glide_paths" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "retirement_profile_gp_asset_class_idx" ON "retirement_profile_glide_paths" USING btree ("asset_class_id");