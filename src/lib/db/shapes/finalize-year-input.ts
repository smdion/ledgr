/** finalizeYear's input: the year, and the figures its review showed. The server derives every
 *  account, category and rollup figure from the year's account rows. */
import { z } from "zod/v4";
import { zMoneyDecimal, zYear } from "@/lib/utils/zod-fields";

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
});
