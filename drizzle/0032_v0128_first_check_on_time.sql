-- v0.12.8: a job remembers that a January 1 check is paid on its day, the answer
-- first_check_early_year can't hold. Empty on every older database and backup: not answered.
ALTER TABLE "jobs" ADD COLUMN "first_check_on_time_year" integer;
