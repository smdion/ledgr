CREATE TABLE "year_close_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"year" integer NOT NULL,
	"recorded_on" date NOT NULL,
	"record" jsonb NOT NULL,
	CONSTRAINT "year_close_records_year_unique" UNIQUE("year")
);
