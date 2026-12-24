import type { Deflate } from "@/lib/pure/simulation/dollars";
import type { BrokerageGoalYear } from "@/lib/pure/savings/brokerage-goals";

/** A projected year in the dollars the view shows, its cells and hovers alike: the year's flows
 *  at its prices, its balances at its close. */
export function yearInDollars(
  row: BrokerageGoalYear,
  deflate: Deflate,
): BrokerageGoalYear {
  const flow = (amount: number) => deflate(amount, row.year);
  const close = (balance: number) => deflate(balance, row.year, "end");
  const draw = <T extends BrokerageGoalYear["plannedWithdrawals"][number]>(
    d: T,
  ): T => ({
    ...d,
    amount: flow(d.amount),
    basisPortion: flow(d.basisPortion),
    gainsPortion: flow(d.gainsPortion),
    taxCost: flow(d.taxCost),
  });
  return {
    ...row,
    contribution: flow(row.contribution),
    employerMatch: flow(row.employerMatch),
    overflow: flow(row.overflow),
    ramp: flow(row.ramp),
    growth: flow(row.growth),
    goalWithdrawals: row.goalWithdrawals.map(draw),
    plannedWithdrawals: row.plannedWithdrawals.map(draw),
    totalWithdrawal: flow(row.totalWithdrawal),
    totalTaxCost: flow(row.totalTaxCost),
    endBalance: close(row.endBalance),
    endBasis: close(row.endBasis),
    unrealizedGain: close(row.unrealizedGain),
    individualAccounts: row.individualAccounts.map((ia) => ({
      ...ia,
      balance: close(ia.balance),
      contribution: flow(ia.contribution),
      employerMatch: flow(ia.employerMatch),
      growth: flow(ia.growth),
      intentionalContribution:
        ia.intentionalContribution && flow(ia.intentionalContribution),
      overflowContribution:
        ia.overflowContribution && flow(ia.overflowContribution),
    })),
  };
}
