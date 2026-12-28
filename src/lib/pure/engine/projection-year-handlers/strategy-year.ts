/** What a spending strategy reads of a retirement year, for the year itself and for a year ahead. */
import { ageInYear } from "../../../utils/date";
import { socialSecurityForYear } from "../social-security-income";
import { applySpendingStrategy } from "../spending-strategy";
import type {
  SpendingStrategyInput,
  SpendingStrategyResult,
} from "../types/spending-strategy";
import { rmdOwnersOf } from "./rmd-owners";
import type { ProjectionContext, ProjectionLoopState } from "./types";

/** What the caller knows of the year: its amount, its inflation and the rule's state. */
type OwnFields = Pick<
  SpendingStrategyInput,
  | "projectedExpenses"
  | "effectiveInflation"
  | "cpiInflation"
  | "cpiGrowthSinceStart"
  | "hasBudgetOverride"
  | "loanPayments"
  | "crossYearState"
>;

/** The year, its retirement money, and its price level against the input's year. */
type YearAt = { year: number; balance: number; prices: number };

/** A strategy's input for a year, the balance split by what each part holds in `state`. Its RMD
 *  owners and Social Security are worked out when a strategy reads them: most don't, and RMD
 *  smoothing asks for many years ahead. */
export function strategyYearOf(
  ctx: ProjectionContext,
  state: Pick<ProjectionLoopState, "indBalance">,
  { year, balance, prices }: YearAt,
  own: OwnFields,
): SpendingStrategyInput {
  const { input } = ctx;
  const yearIndex = year - input.asOfDate.getFullYear();
  const age = input.currentAge + yearIndex;
  let paid: ReturnType<typeof socialSecurityForYear> | undefined;
  // A whole year's rate: year 0 counts in full; a claim year, its months owed.
  const socialSecurity = () =>
    (paid ??= socialSecurityForYear(input, year, prices, {
      spendingShare: 1,
      planShare: 1,
    }));
  return {
    ...own,
    portfolioBalance: balance,
    yearIndex,
    yearsToProjectionEnd: input.projectionEndYear - year,
    age,
    // A couple's VPW uses the younger spouse's age.
    youngestAge:
      input.perPersonBirthYears && input.perPersonBirthYears.length > 0
        ? ageInYear(Math.max(...input.perPersonBirthYears), year)
        : undefined,
    stockShare: input.stockShareByAge?.[Math.round(age)],
    rmdOwners: () => rmdOwnersOf(ctx, state.indBalance, year, balance)(),
    get ssIncome() {
      return socialSecurity().ssIncome;
    },
    get ssIncomeToday() {
      return socialSecurity().ssIncomeToday;
    },
    get ssGrowthFactor() {
      return socialSecurity().ssGrowthFactor;
    },
  };
}

/** The plan's spending strategy run on that year. It changes no state: the caller merges its
 *  updates. */
export function sizeStrategyYear(
  ctx: ProjectionContext,
  state: Pick<ProjectionLoopState, "indBalance">,
  at: YearAt,
  own: OwnFields,
): SpendingStrategyResult {
  return applySpendingStrategy(
    ctx.activeStrategy,
    ctx.activeStrategyParams,
    strategyYearOf(ctx, state, at, own),
  );
}

/** What the year spends, given the strategy's amount: an amount sized from the balance pays the
 *  loans out of itself; any other is the growing part, and the loan payments come on top. */
export function strategyYearSpending(
  {
    projectedExpenses,
    amountKind,
  }: Pick<SpendingStrategyResult, "projectedExpenses" | "amountKind">,
  loanPayments: number,
): number {
  return amountKind === "portfolio_withdrawal"
    ? projectedExpenses
    : projectedExpenses + loanPayments;
}
