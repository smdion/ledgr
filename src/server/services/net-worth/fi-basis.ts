/** The FI basis: the FI target's spending and the FI rate it divides it by. */
import type { Db } from "@/lib/db";
import { listRetirementProfiles } from "@/server/data/active-retirement-profile";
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
 *  of the profiles. */
export async function loadFiChoice(
  db: Db,
  asOfDate: Date,
): Promise<Omit<FiBasis, "annualExpenses">> {
  const retirementProfiles = await listRetirementProfiles(db);
  const mode = activeFiSpendingMode(retirementProfiles);
  return {
    ...activeFiRate(retirementProfiles),
    spending: await fiSpendingOf(db, asOfDate, mode),
  };
}

/** The choice, with the Budget's yearly expenses. */
export async function loadFiBasis(
  db: Db,
  asOfDate: Date,
  targeting?: BudgetTargeting,
): Promise<FiBasis> {
  const [choice, annualExpenses] = await Promise.all([
    loadFiChoice(db, asOfDate),
    getAnnualExpensesFromBudget(db, asOfDate, targeting),
  ]);
  return { annualExpenses, ...choice };
}
