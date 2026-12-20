/** finalizeYear's input: each account-type category's reviewed figures, and the
 *  other figures the review showed. The server derives a rollup (Portfolio,
 *  Retirement), so a sent one is refused. */
import { z } from "zod/v4";
import { zMoneyDecimal, zYear } from "@/lib/utils/zod-fields";
import {
  isRollupCategory,
  PERF_CATEGORY_DISPLAY_ORDER,
} from "@/lib/config/display-labels";

export const ROLLUP_SENT =
  "A rollup (Portfolio, Retirement) adds up the account categories, so it can't be sent: send each category's figures.";

export const finalizeYearInput = z.object({
  year: zYear,
  /** Stored as sent. Left out: what Ledgr has now (`loadYearCloseFigures`). */
  figures: z
    .object({
      cash: zMoneyDecimal,
      houseValue: zMoneyDecimal,
      otherLiabilities: zMoneyDecimal,
      /** Null: not known. */
      grossIncome: zMoneyDecimal.nullable(),
    })
    .optional(),
  overrides: z
    .array(
      z.object({
        category: z
          .enum(PERF_CATEGORY_DISPLAY_ORDER)
          .refine((c) => !isRollupCategory(c), {
            message: ROLLUP_SENT,
          }),
        beginningBalance: zMoneyDecimal,
        totalContributions: zMoneyDecimal,
        yearlyGainLoss: zMoneyDecimal,
        endingBalance: zMoneyDecimal,
        employerContributions: zMoneyDecimal,
        distributions: zMoneyDecimal,
        fees: zMoneyDecimal,
        rollovers: zMoneyDecimal.default("0"),
        lifetimeGains: zMoneyDecimal,
        lifetimeContributions: zMoneyDecimal,
        lifetimeMatch: zMoneyDecimal,
      }),
    )
    .optional(),
});
