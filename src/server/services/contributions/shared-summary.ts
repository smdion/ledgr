/** The contribution summary (contribution.computeSummary), built once per request for each
 *  input and day: a page's summary, the savings rate and contributions readings and the
 *  milestones share it. */
import type { z } from "zod/v4";
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import {
  computeContributionSummary,
  type zContributionSummaryInput,
} from "./summary";

export function sharedContributionSummary(
  ctx: { db: Db; scope: RequestScope },
  input: z.output<typeof zContributionSummaryInput>,
) {
  const build = () => computeContributionSummary(ctx, input);
  if (ctx.db !== ctx.scope.db) return build();
  // The first call's asOf builds the shared summary: it reads only its day.
  const key = JSON.stringify([ctx.scope.today, input ?? {}]);
  return ctx.scope.share(`contribution-summary:${key}`, build);
}
