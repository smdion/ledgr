/** The extra-paycheck routing list's jobs. The jobs held on a day are filterActiveJobs'. */
import { and, eq, isNull } from "drizzle-orm";
import * as schema from "@/lib/db/schema";

/** The where clause for a real job with no last day entered, one that hasn't started included. */
export function isCurrentJob() {
  return and(isNull(schema.jobs.endDate), eq(schema.jobs.isSpeculative, false));
}
