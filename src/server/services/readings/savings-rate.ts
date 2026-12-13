/**
 * The savings rate reading's inputs: the contribution summary, the saved match and Portfolio
 * switches, and the high-income line. `savingsRateReadingOf` builds the reading.
 */
import { z } from "zod/v4";
import type { Db } from "@/lib/db";
import {
  SK_HIGH_INCOME_THRESHOLD,
  SK_SAVINGS_RATE_INCLUDE_PORTFOLIO,
  SK_SAVINGS_RATE_MATCH,
  SK_SAVINGS_RATE_THRESHOLDS,
} from "@/lib/constants/settings-keys";
import { savingsRateReadingOf } from "@/lib/pure/contributions/savings-rate-reading";
import { effectiveHighIncomeLine } from "@/lib/pure/paycheck/high-income-line";
import { zId } from "@/lib/utils/zod-fields";
import type { RequestScope } from "@/server/data/request-scope";
import { zContributionSummaryInput } from "@/server/services/contributions/summary";
import { sharedContributionSummary } from "@/server/services/contributions/shared-summary";
import {
  householdHighIncomeLine,
  requestAppSettings,
} from "@/server/services/paycheck/high-income-line";

/** The contribution summary's input and the reading's choices (`SavingsRateChoices`). */
export const zSavingsRateInput = zContributionSummaryInput
  .unwrap()
  .extend({
    viewMode: z.enum(["projected", "blended", "ytd"]).optional(),
    people: z
      .union([z.literal("withJob"), z.strictObject({ personId: zId })])
      .optional(),
    match: z.enum(["auto", "include", "exclude"]).optional(),
    includePortfolio: z.boolean().optional(),
  })
  .optional();

/** The reading for `sent`; with none, the saved switches over the projected year. Its
 *  reads are the request's shared ones, so a page's summary and line pay for them. */
export async function savingsRateReading(
  ctx: { db: Db; scope: RequestScope },
  sent?: z.output<typeof zSavingsRateInput>,
) {
  const {
    viewMode = "projected",
    people,
    match,
    includePortfolio,
    ...summaryInput
  } = sent ?? {};
  const [summary, rows, line] = await Promise.all([
    sharedContributionSummary(ctx, summaryInput),
    requestAppSettings(ctx),
    householdHighIncomeLine(ctx),
  ]);
  const saved = (key: string) => rows.find((r) => r.key === key)?.value ?? null;
  return {
    topic: "savingsRate" as const,
    year: ctx.scope.asOf.getFullYear(),
    ...savingsRateReadingOf(
      summary,
      {
        match: saved(SK_SAVINGS_RATE_MATCH),
        includePortfolio: saved(SK_SAVINGS_RATE_INCLUDE_PORTFOLIO),
        highIncomeLine: effectiveHighIncomeLine(
          saved(SK_HIGH_INCOME_THRESHOLD),
          line.threshold,
        ),
        bars: saved(SK_SAVINGS_RATE_THRESHOLDS),
      },
      { viewMode, people, match, includePortfolio },
    ),
  };
}
