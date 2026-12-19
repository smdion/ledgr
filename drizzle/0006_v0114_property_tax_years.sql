ALTER TABLE "property_taxes" DROP CONSTRAINT "property_taxes_loan_id_mortgage_loans_id_fk";
--> statement-breakpoint
DROP INDEX "property_taxes_loan_year_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "property_taxes_year_idx" ON "property_taxes" USING btree ("year");--> statement-breakpoint
ALTER TABLE "property_taxes" DROP COLUMN "loan_id";