/**
 * The decumulation override and saved routing schemas: one source for the
 * projection procedures' input and the engine's `DecumulationOverride`.
 */
import { z } from "zod/v4";
import {
  accountCategoryEnum,
  buildCategoryRecord,
  parentCategoryFor,
  PARENT_CATEGORY_VALUES,
  type AccountCategory,
} from "@/lib/config/account-types";
import { WITHDRAWAL_ROUTING_MODES } from "@/lib/config/withdrawal-routing";

/** A household's lump sums: a projection reads every one it is sent, and every saved one, here. */
export const lumpSumSchema = z
  .array(
    z
      .object({
        amount: z.number().positive(),
        targetAccount: z.enum(accountCategoryEnum()),
        taxType: z.enum(["traditional", "roth"]).optional(),
        targetAccountName: z.string().max(200).optional(),
        // Disambiguates two household members' identically-named accounts
        // (LumpSum.targetOwnerName). Optional so older saved lump sums parse.
        targetOwnerName: z.string().max(200).optional(),
        // The named account's id (null: no single account matched) and owner
        // (null: joint) (LumpSum.targetPerformanceAccountId). A named one's
        // save needs the id key (projectionOverrides.save); a read never does.
        targetPerformanceAccountId: z.number().int().nullable().optional(),
        targetOwnerPersonId: z.number().int().nullable().optional(),
        // Whose money a lump sum with no named account is (the Brokerage
        // page's are Portfolio savings): LumpSum.targetParentCategory.
        targetParentCategory: z.enum(PARENT_CATEGORY_VALUES).optional(),
        label: z.string().max(100).optional(),
      })
      // Only a brokerage's can be Portfolio money, as for the account itself. One that
      // names no parent is left so: it is Retirement money already (`moneyParent`).
      .transform((lumpSum) => {
        const { targetAccount, targetParentCategory: given } = lumpSum;
        if (!given) return lumpSum;
        const targetParentCategory = parentCategoryFor(targetAccount, given);
        return { ...lumpSum, targetParentCategory };
      }),
  )
  .optional();

/** "Changes by year" while someone works (AccumulationOverride). */
export const accumulationOverrideArraySchema = z.array(
  z.object({
    year: z.number().int(),
    contributionRate: z.number().min(0).max(1).optional(),
    // Sets only some categories (the engine's Partial).
    taxSplits: z
      .partialRecord(z.enum(accountCategoryEnum()), z.number().min(0).max(1))
      .optional(),
    lumpSums: lumpSumSchema,
    reset: z.boolean().optional(),
    notes: z.string().optional(),
  }),
);

/** The Roth-or-Traditional preference per account category. A key that
 *  names no category is dropped, never refused: the engine reads categories only. */
const withdrawalTaxPreferenceSchema = z
  .record(z.string(), z.enum(["traditional", "roth"]))
  .transform((preference) => {
    const kept: Partial<Record<AccountCategory, "traditional" | "roth">> = {};
    for (const category of accountCategoryEnum()) {
      const value = preference[category];
      if (value !== undefined) kept[category] = value;
    }
    return kept;
  });

/** Splits with every category, a category left out at 0%. */
function fillSplits(
  splits: Partial<Record<AccountCategory, number>>,
): Record<AccountCategory, number> {
  const filled = buildCategoryRecord(() => 0);
  for (const category of accountCategoryEnum()) {
    const value = splits[category];
    if (value !== undefined) filled[category] = value;
  }
  return filled;
}

/** "Changes by year" for the decumulation phase (DecumulationOverride). No
 *  per-year `withdrawalRate`: no spending strategy reads one. */
export const decumulationOverrideArraySchema = z.array(
  z.object({
    year: z.number().int(),
    withdrawalRoutingMode: z.enum(WITHDRAWAL_ROUTING_MODES).optional(),
    withdrawalOrder: z.array(z.enum(accountCategoryEnum())).optional(),
    // Per-category fields set only some categories (the engine's Partial).
    withdrawalSplits: z
      .partialRecord(z.enum(accountCategoryEnum()), z.number())
      .optional(),
    withdrawalTaxPreference: withdrawalTaxPreferenceSchema.optional(),
    // Dollar cap per account per year; excess need moves to the next account.
    withdrawalAccountCaps: z
      .partialRecord(z.enum(accountCategoryEnum()), z.number())
      .optional(),
    // Cross-account dollar cap per tax type (e.g. Traditional ≤ $80k/year).
    withdrawalTaxTypeCaps: z
      .object({
        traditional: z.number().optional(),
        roth: z.number().optional(),
      })
      .optional(),
    // Roth conversion target from this year on; 0 turns conversions off.
    rothConversionTarget: z.number().min(0).max(1).optional(),
    // bracket_filling's target rate from this year on.
    rothBracketTarget: z.number().min(0).max(1).optional(),
    // One-time withdrawals for this year only (not sticky-forward).
    lumpSums: lumpSumSchema,
    // Every decumulation field reverts to DecumulationDefaults.
    reset: z.boolean().optional(),
    notes: z.string().optional(),
  }),
);

/** The household's saved withdrawal order: categories, no repeats. A
 *  partial list is allowed; the engine backfills the rest
 *  (`ensureCompleteWithdrawalOrder`). */
export const storedWithdrawalOrderSchema = z
  .array(z.enum(accountCategoryEnum()))
  .refine((arr) => new Set(arr).size === arr.length, {
    message: "withdrawalOrder must not repeat an account category",
  });

/** The saved percentage-mode splits, as fractions, a category left out at 0%.
 *  The sum check is loose on purpose: a one-field edit pushes it off 100%
 *  for a moment; the router reads each split as its part of the sum. */
export const storedWithdrawalSplitsSchema = z
  .partialRecord(z.enum(accountCategoryEnum()), z.number().min(0).max(1))
  .refine(
    (rec) => {
      const sum = Object.values(rec).reduce((s, v) => s + v, 0);
      return sum > 0.5 && sum < 1.5;
    },
    {
      message: "withdrawalSplits values must be in the neighbourhood of 100%",
    },
  )
  .transform(fillSplits);
