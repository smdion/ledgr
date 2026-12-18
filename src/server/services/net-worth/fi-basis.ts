/** The FI basis: the FI target's spending and the FI rate it divides it by. */
import { asc } from "drizzle-orm";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import {
  getAnnualExpensesFromBudget,
  type BudgetTargeting,
} from "@/server/services/budget/annual-expenses";
import {
  activeFiRate,
  activeFiSpendingMode,
  type FiBasis,
} from "@/lib/pure/net-worth/fi-basis";
import { fiSpendingOf } from "./fi-spending";

/** `settings` is the caller's own read of app_settings. */
export async function loadFiBasis(
  db: Db,
  asOfDate: Date,
  settings: Parameters<typeof activeFiRate>[0],
  targeting?: BudgetTargeting,
): Promise<FiBasis> {
  const [retirementProfiles, expenses] = await Promise.all([
    db
      .select()
      .from(schema.retirementProfiles)
      .orderBy(asc(schema.retirementProfiles.id)),
    getAnnualExpensesFromBudget(db, asOfDate, targeting),
  ]);
  const mode = activeFiSpendingMode(settings, retirementProfiles);
  return {
    annualExpenses: expenses,
    ...activeFiRate(settings, retirementProfiles),
    spending: await fiSpendingOf(db, asOfDate, mode),
  };
}
