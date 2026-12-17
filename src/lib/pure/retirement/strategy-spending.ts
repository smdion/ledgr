import type {
  EngineAccumulationYear,
  EngineDecumulationYear,
} from "@/lib/pure/engine/types/index";

/**
 * What the strategy has the household spend in a retirement year, for every spending reader. A
 * withdrawal-sized year uses `spending` (withdrawal after tax plus Social Security); any other
 * uses `projectedExpenses`, since with gross-up off `spending` is short by the tax on purpose.
 */
export function strategySpending(y: {
  withdrawalSized: boolean;
  spending: number;
  projectedExpenses: number;
}): number {
  return y.withdrawalSized ? y.spending : y.projectedExpenses;
}

/**
 * Year 1 rate: the first retirement year's portfolio draw over the balance carried into it. The
 * draw is spending less Social Security, or a withdrawal-sized year's amount (Social Security on
 * top). Null while Social Security covers it all, or with no retirement year or balance.
 */
export function yearOneRate(
  years: readonly (
    | Pick<EngineAccumulationYear, "phase" | "retirementBalance">
    | Pick<
        EngineDecumulationYear,
        | "phase"
        | "retirementBalance"
        | "projectedExpenses"
        | "ssIncome"
        | "withdrawalSized"
      >
  )[],
): number | null {
  const i = years.findIndex((y) => y.phase === "decumulation");
  const first = years[i];
  if (i <= 0 || first?.phase !== "decumulation") return null;
  const carriedIn = years[i - 1]!.retirementBalance;
  const draw = first.withdrawalSized
    ? first.projectedExpenses
    : first.projectedExpenses - first.ssIncome;
  return carriedIn > 0 && draw > 0 ? draw / carriedIn : null;
}
