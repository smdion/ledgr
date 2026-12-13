/**
 * The savings rate reading's inputs: the contribution summary, the saved match and Portfolio
 * switches, and the high-income line. `savingsRateReadingOf` builds the reading.
 */
import { inArray } from "drizzle-orm";
import { z } from "zod/v4";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import {
  SK_HIGH_INCOME_THRESHOLD,
  SK_SAVINGS_RATE_INCLUDE_PORTFOLIO,
  SK_SAVINGS_RATE_MATCH,
} from "@/lib/constants/settings-keys";
import { savingsRateReadingOf } from "@/lib/pure/contributions/savings-rate-reading";
import { effectiveHighIncomeLine } from "@/lib/pure/paycheck/high-income-line";
import { zId } from "@/lib/utils/zod-fields";
import type { RequestScope } from "@/server/data/request-scope";
import {
  computeContributionSummary,
  zContributionSummaryInput,
} from "@/server/services/contributions/summary";
import { householdHighIncomeLine } from "@/server/services/paycheck/high-income-line";

/** The contribution summary's input and the reading's choices (`SavingsRateChoices`). */
export const zSavingsRateInput = zContributionSummaryInput
  .unwrap()
  .extend({
    viewMode: z.enum(["projected", "blended", "ytd"]).optional(),
    people: z
      .union([
        z.enum(["withPay", "withJob"]),
        z.strictObject({ personId: zId }),
      ])
      .optional(),
    match: z.enum(["include", "exclude"]).optional(),
    includePortfolio: z.boolean().optional(),
  })
  .optional();

/** The reading for `sent`; with none, the saved switches over the projected year. */
export async function savingsRateReading(
  ctx: { db: Db; scope: RequestScope },
  sent?: z.output<typeof zSavingsRateInput>,
) {
  const {
    viewMode = "projected",
    people = "withPay",
    match,
    includePortfolio,
    ...summaryInput
  } = sent ?? {};
  const [summary, rows, line] = await Promise.all([
    computeContributionSummary(ctx, summaryInput),
    ctx.db
      .select()
      .from(schema.appSettings)
      .where(
        inArray(schema.appSettings.key, [
          SK_HIGH_INCOME_THRESHOLD,
          SK_SAVINGS_RATE_MATCH,
          SK_SAVINGS_RATE_INCLUDE_PORTFOLIO,
        ]),
      ),
    householdHighIncomeLine(ctx.db, ctx.scope.asOf),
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
      },
      { viewMode, people, match, includePortfolio },
    ),
  };
}
