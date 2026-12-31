/** One Projection year as the chat's `plan_years` table lists it. */
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import { rowTotal } from "./row-total";
import { spendingAgainstBudget } from "./strategy-spending";

/** `row`'s flows through `flow` and its balances through `end`, which put the year's prices and
 *  its end's into today's dollars. What applies only to a retired year, or only to a working
 *  one, is null in the other. */
export function planYearRow(
  row: EngineYearProjection,
  flow: (value: number) => number,
  end: (value: number) => number,
) {
  const retired = row.phase === "decumulation" ? row : null;
  const working = row.phase === "decumulation" ? null : row;
  const only = (value: number | undefined) =>
    retired && value !== undefined ? flow(value) : null;
  const buckets = row.balanceByTaxType;
  return {
    year: row.year,
    phase: retired ? "retired" : "working",
    pay: working
      ? flow(working.projectedSalary)
      : only(retired?.workPay?.total),
    spending: flow(
      retired ? spendingAgainstBudget(retired).spending : row.projectedExpenses,
    ),
    own_contributions: working ? flow(working.totalEmployee) : null,
    employer_contributions: working ? flow(working.totalEmployer) : null,
    withdrawals: only(retired?.totalWithdrawal),
    traditional_withdrawals: only(retired?.totalTraditionalWithdrawal),
    roth_withdrawals: only(retired?.totalRothWithdrawal),
    social_security: only(retired?.ssIncome),
    required_withdrawal: only(retired?.rmdAmount),
    income_tax: only(retired?.taxCost),
    roth_conversion: only(retired?.rothConversionAmount),
    roth_conversion_tax: only(retired?.rothConversionTaxCost),
    medicare_surcharge: only(retired?.irmaaCost),
    early_withdrawal_penalty: only(retired?.penaltyCost),
    shortfall: only(retired?.unmetNeedMaterial ? retired.unmetNeed : 0),
    balance_end: end(rowTotal(row)),
    traditional_balance: end(buckets.preTax),
    roth_balance: end(buckets.taxFree),
    hsa_balance: end(buckets.hsa),
    brokerage_balance: end(buckets.afterTax),
    growth_rate: row.annualizedReturnRate,
  };
}
