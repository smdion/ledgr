CREATE TABLE "annual_performance_before_bridge" (
	"id" serial PRIMARY KEY NOT NULL,
	"year" integer NOT NULL,
	"category" text NOT NULL,
	"beginning_balance" numeric(14, 2) NOT NULL,
	"total_contributions" numeric(14, 2) NOT NULL,
	"yearly_gain_loss" numeric(14, 2) NOT NULL,
	"ending_balance" numeric(14, 2) NOT NULL,
	"annual_return_pct" numeric(8, 6),
	"employer_contributions" numeric(14, 2) NOT NULL,
	"distributions" numeric(14, 2) NOT NULL,
	"fees" numeric(14, 2) NOT NULL,
	"rollovers" numeric(14, 2) NOT NULL,
	"lifetime_gains" numeric(14, 2) NOT NULL,
	"lifetime_contributions" numeric(14, 2) NOT NULL,
	"lifetime_match" numeric(14, 2) NOT NULL,
	"is_current_year" boolean NOT NULL,
	"is_finalized" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "performance_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"year" integer NOT NULL,
	"category" text NOT NULL,
	"beginning_balance" numeric(14, 2) NOT NULL,
	"total_contributions" numeric(14, 2) NOT NULL,
	"yearly_gain_loss" numeric(14, 2) NOT NULL,
	"ending_balance" numeric(14, 2) NOT NULL,
	"employer_contributions" numeric(14, 2) NOT NULL,
	"distributions" numeric(14, 2) NOT NULL,
	"fees" numeric(14, 2) NOT NULL,
	"rollovers" numeric(14, 2) NOT NULL,
	"annual_return_pct" numeric(8, 6),
	"lifetime_gains" numeric(14, 2) NOT NULL,
	"lifetime_contributions" numeric(14, 2) NOT NULL,
	"lifetime_match" numeric(14, 2) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "year_close_records" ALTER COLUMN "recorded_on" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "year_close_records" ALTER COLUMN "record" DROP NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "performance_history_year_category_idx" ON "performance_history" USING btree ("year","category");