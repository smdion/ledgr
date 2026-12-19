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

/** The active Retirement Profile's FI rate and FI target spending, from one read
 *  of the profiles. `settings` is the caller's own read of app_settings. */
export async function loadFiChoice(
  db: Db,
  asOfDate: Date,
  settings: Parameters<typeof activeFiRate>[0],
): Promise<Omit<FiBasis, "annualExpenses">> {
  const retirementProfiles = await db
    .select()
    .from(schema.retirementProfiles)
    .orderBy(asc(schema.retirementProfiles.id));
  const mode = activeFiSpendingMode(settings, retirementProfiles);
  return {
    ...activeFiRate(settings, retirementProfiles),
    spending: await fiSpendingOf(db, asOfDate, mode),
  };
}

/** The choice, with the Budget's yearly expenses. */
export async function loadFiBasis(
  db: Db,
  asOfDate: Date,
  settings: Parameters<typeof activeFiRate>[0],
  targeting?: BudgetTargeting,
): Promise<FiBasis> {
  const [choice, annualExpenses] = await Promise.all([
    loadFiChoice(db, asOfDate, settings),
    getAnnualExpensesFromBudget(db, asOfDate, targeting),
  ]);
  return { annualExpenses, ...choice };
}
