/** A year's amount as a rate a year (UD-01): a part year's (its `proRateFraction`, a retired
 *  year 0's share of its months) over its share; a whole year's as it is. Every yearly figure read
 *  off a part year goes through it. Its own module so a page can use it without the engine. */
import { safeDivide } from "../../utils/math";

export const yearlyRate = (amount: number, proRateFraction: number | null) =>
  safeDivide(amount, proRateFraction ?? 1, 0);

/** A year's draw as a rate a year, a one-time expense's withdrawal left out. A part year's is what
 *  it drew up to its target, over its share, or all it drew when that is larger: an RMD, whole by
 *  law, can force more than the target. */
export const yearlyDraw = (y: {
  totalWithdrawal: number;
  targetWithdrawal: number;
  proRateFraction: number | null;
  oneTimeExpense?: { withdrawal: number };
}) => {
  const drawn = y.oneTimeExpense
    ? y.totalWithdrawal - y.oneTimeExpense.withdrawal
    : y.totalWithdrawal;
  if (y.proRateFraction === null) return drawn;
  const asked = Math.min(drawn, y.targetWithdrawal);
  return Math.max(yearlyRate(asked, y.proRateFraction), drawn);
};
