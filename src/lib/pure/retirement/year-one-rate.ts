import type { ProjectionResult } from "@/lib/pure/engine/types/index";
import { firstSpendingYear } from "./spending-years";
import { yearlyRate } from "./yearly-rate";

/**
 * First-year rate: the first retirement year's portfolio draw a year (yearlyRate) over the balance
 * carried in: the year before's end, or the plan's opening money when it starts retired. The draw
 * is spending less Social Security, or a withdrawal-sized year's amount (Social Security on top).
 * Null while Social Security covers it, or with no such year or balance.
 */
export function yearOneRate(
  run: Pick<ProjectionResult, "projectionByYear" | "openingRetirementBalance">,
): number | null {
  const years = run.projectionByYear;
  const first = firstSpendingYear(years);
  if (!first) return null;
  const before = years[years.indexOf(first) - 1];
  const carriedIn = before
    ? before.retirementBalance
    : run.openingRetirementBalance;
  const draw = first.withdrawalSized
    ? first.projectedExpenses
    : first.projectedExpenses - first.ssIncome;
  return carriedIn > 0 && draw > 0
    ? yearlyRate(draw, first.proRateFraction) / carriedIn
    : null;
}
