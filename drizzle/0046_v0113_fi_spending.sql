-- v0.11.3 FI target spending (tag 0046): each Retirement Profile's "FI target
-- spending" choice, and a finalized year's FI target with the choice it covered.
-- No converter: every saved profile (and an older backup's) takes the default, Today's Budget,
-- the spending every earlier version's FI target covered, so nothing moves on upgrade. A year
-- finalized before this tag keeps both new columns null. Nothing is deleted.
ALTER TABLE "net_worth_annual" ADD COLUMN "fi_target" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "net_worth_annual" ADD COLUMN "fi_spending" text;--> statement-breakpoint
ALTER TABLE "retirement_profiles" ADD COLUMN "fi_spending" text DEFAULT 'todays_budget' NOT NULL;