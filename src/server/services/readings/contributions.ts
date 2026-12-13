/**
 * The contributions reading: each person's contributions per account, through payroll and
 * outside it, from the request's one contribution summary, which the Contributions page and
 * the savings rate reading also read.
 */
import type { z } from "zod/v4";
import type { Db } from "@/lib/db";
import { contributionsReadingOf } from "@/lib/pure/contributions/contributions-reading";
import type { RequestScope } from "@/server/data/request-scope";
import { sharedContributionSummary } from "@/server/services/contributions/shared-summary";
import type { zContributionSummaryInput } from "@/server/services/contributions/summary";

/** The reading for the active profiles, or the ones `input` names. */
export async function contributionsReading(
  ctx: { db: Db; scope: RequestScope },
  input?: z.output<typeof zContributionSummaryInput>,
) {
  return {
    topic: "contributions" as const,
    year: ctx.scope.asOf.getFullYear(),
    ...contributionsReadingOf(await sharedContributionSummary(ctx, input)),
  };
}
