DROP TABLE "annual_performance" CASCADE;--> statement-breakpoint
ALTER TABLE "account_basis" DROP COLUMN "latest_conversion_year";--> statement-breakpoint
ALTER TABLE "account_basis" DROP COLUMN "is_finalized";--> statement-breakpoint
ALTER TABLE "account_performance" DROP COLUMN "annual_return_pct";--> statement-breakpoint
ALTER TABLE "account_performance" DROP COLUMN "is_finalized";--> statement-breakpoint
ALTER TABLE "net_worth_annual" DROP COLUMN "tax_free_total";--> statement-breakpoint
ALTER TABLE "net_worth_annual" DROP COLUMN "tax_deferred_total";