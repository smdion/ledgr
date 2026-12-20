/** The paycheck summary (paycheck.computeSummary), built once per request for each input and
 *  day: a page's summary and the budget's monthly take-home share it. */
import type { z } from "zod/v4";
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import type { zPaycheckSummaryInput } from "./paycheck-setup";
import { computePaycheckSummary } from "./summary";

export function sharedPaycheckSummary(
  ctx: { db: Db; scope: RequestScope },
  input: z.output<typeof zPaycheckSummaryInput>,
) {
  const build = () => computePaycheckSummary(ctx, input);
  if (ctx.db !== ctx.scope.db) return build();
  // The first call's asOf builds the shared summary: it reads only its day.
  const key = JSON.stringify([ctx.scope.today, input ?? {}]);
  return ctx.scope.share(`paycheck-summary:${key}`, build);
}
