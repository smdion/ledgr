/** The FI basis: today's Budget and the withdrawal rate the FI target divides it by. */
import { asc } from "drizzle-orm";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { getAllPeople } from "@/server/data/people";
import {
  getAnnualExpensesFromBudget,
  type BudgetTargeting,
} from "@/server/services/budget/annual-expenses";
import { fiWithdrawalRate, type FiBasis } from "@/lib/pure/net-worth/fi-basis";

export async function loadFiBasis(
  db: Db,
  asOfDate: Date,
  targeting?: BudgetTargeting,
): Promise<FiBasis> {
  const [settings, people, retirementSettings, retirementProfiles, expenses] =
    await Promise.all([
      db.select().from(schema.appSettings),
      getAllPeople(db),
      db.select().from(schema.retirementSettings),
      db
        .select()
        .from(schema.retirementProfiles)
        .orderBy(asc(schema.retirementProfiles.id)),
      getAnnualExpensesFromBudget(db, asOfDate, targeting),
    ]);
  return {
    annualExpenses: expenses,
    ...fiWithdrawalRate(
      settings,
      people,
      retirementSettings,
      retirementProfiles,
    ),
  };
}
