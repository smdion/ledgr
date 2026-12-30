/** A Retirement Profile's own fields: its name, tax-law year, Retirement budget, FI rate and FI
 *  target spending. */
import { eq } from "drizzle-orm";
import type { FiSpendingMode } from "@/lib/config/fi-spending";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { lockPickedProfile } from "@/server/data/lock-row";
import { writtenRow } from "@/server/data/written-row";

export type RetirementProfileUpdate = {
  id: number;
  name?: string;
  description?: string | null;
  taxParamsYear?: number | null;
  retirementBudgetProfileId?: number | null;
  retirementBudgetColumn?: number | null;
  /** Whole dollars and cents a year; null clears it. */
  retirementBudgetAmount?: number | null;
  /** The FI rate as a fraction (0.04 for 4%). */
  fiRate?: string;
  /** The FI target spending: the yearly spending the FI target covers. */
  fiSpending?: FiSpendingMode;
};

/** Writes the fields given; a Budget Profile id that names no profile is refused.
 *  A column indexes its own Budget Profile, so a profile given without one clears it. */
export function updateRetirementProfile(
  db: DbOrTx,
  { id, retirementBudgetAmount, ...fields }: RetirementProfileUpdate,
) {
  const clearsColumn =
    fields.retirementBudgetProfileId !== undefined &&
    fields.retirementBudgetColumn === undefined;
  const budgetProfileId = fields.retirementBudgetProfileId;
  return db.transaction(async (tx) => {
    if (budgetProfileId != null)
      await lockPickedProfile(tx, schema.budgetProfiles, budgetProfileId);
    return tx
      .update(schema.retirementProfiles)
      .set({
        ...fields,
        ...(clearsColumn && { retirementBudgetColumn: null }),
        ...(retirementBudgetAmount !== undefined && {
          retirementBudgetAmount:
            retirementBudgetAmount === null
              ? null
              : retirementBudgetAmount.toFixed(2),
        }),
      })
      .where(eq(schema.retirementProfiles.id, id))
      .returning()
      .then(writtenRow("Retirement Profile"));
  });
}
