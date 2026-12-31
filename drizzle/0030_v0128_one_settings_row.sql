ALTER TABLE "retirement_settings" DROP CONSTRAINT "retirement_settings_person_id_people_id_fk";
--> statement-breakpoint
DROP INDEX "retirement_settings_profile_id_idx";--> statement-breakpoint
DROP INDEX "retirement_settings_profile_person_unq";--> statement-breakpoint
ALTER TABLE "retirement_settings" ALTER COLUMN "person_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "retirement_settings" ADD CONSTRAINT "retirement_settings_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retirement_settings_profile_unq" ON "retirement_settings" USING btree ("profile_id");