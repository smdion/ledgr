import { getActiveMortgageLoan } from "@/lib/pure/debts/mortgage-balance";
import { toNumber } from "@/lib/utils/numbers";

type HomeLoan = {
  isActive: boolean;
  propertyValuePurchase: string | null;
  propertyValueEstimated: string | null;
};

/** One loan's home market value: its estimated value, else its purchase price. */
export const loanMarketValue = (loan: Omit<HomeLoan, "isActive">) =>
  toNumber(loan.propertyValueEstimated ?? loan.propertyValuePurchase);

/** Today's home market value: the active loan's (loanMarketValue); $0 with no loan. */
export function homeMarketValue(mortgageLoans: HomeLoan[]): number {
  const loan = getActiveMortgageLoan(mortgageLoans);
  return loan ? loanMarketValue(loan) : 0;
}

/**
 * The home at cost basis: the active loan's purchase price plus the improvements to date, or $0
 * when the home's market value is $0 or less. With no loan the purchase price reads as $0.
 */
export function homeValueAtCostBasis(
  mortgageLoans: Omit<HomeLoan, "propertyValueEstimated">[],
  marketValue: number,
  improvementsToDate: number,
): number {
  if (marketValue <= 0) return 0;
  const loan = getActiveMortgageLoan(mortgageLoans);
  return (loan ? toNumber(loan.propertyValuePurchase) : 0) + improvementsToDate;
}
