CREATE TABLE "homes" (
	"id" serial PRIMARY KEY NOT NULL,
	"purchase_price" numeric(14, 2) NOT NULL,
	"estimated_value" numeric(14, 2)
);
--> statement-breakpoint
CREATE TABLE "loan_home_values_before_bridge" (
	"id" serial PRIMARY KEY NOT NULL,
	"loan_id" integer NOT NULL,
	"property_value_purchase" numeric(14, 2) NOT NULL,
	"property_value_estimated" numeric(14, 2),
	"use_purchase_or_estimated" text NOT NULL
);
