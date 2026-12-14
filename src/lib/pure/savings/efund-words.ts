/** The Financial Checkup's emergency fund row in words. Each number goes through `say`, so a
 *  surface can write it as text or cite it as a figure; the page says it as text. */
import { EMERGENCY_FUND_MONTHS } from "@/lib/config/milestones";
import { formatCurrency, formatNumber } from "@/lib/utils/format";

export type EfundSay = {
  /** The months the fund covers. */
  months: (amount: number) => string;
  /** The Checkup's target months. */
  target: (amount: number) => string;
  /** What to add to reach the target. */
  shortfall: (amount: number) => string;
  /** Essential spending a month. */
  essentials: (amount: number) => string;
};

/** The words as the page writes its numbers. */
export const EFUND_TEXT: EfundSay = {
  months: (amount) => formatNumber(amount, 1),
  target: String,
  shortfall: formatCurrency,
  essentials: formatCurrency,
};

/** What to add to reach the target months at `essentialMonthly` a month. */
export const efundShortfall = (months: number, essentialMonthly: number) =>
  (EMERGENCY_FUND_MONTHS.min - months) * essentialMonthly;

/** The row's headline, and its next step when the target is not met. */
export function efundWords(
  months: number,
  essentialMonthly: number | null | undefined,
  say: EfundSay,
) {
  const headline = `Emergency fund covers ${say.months(months)} months of essential expenses`;
  if (months >= EMERGENCY_FUND_MONTHS.min) return { headline, nextStep: null };
  const target = `${say.target(EMERGENCY_FUND_MONTHS.min)} months of essential expenses`;
  return {
    headline,
    nextStep: essentialMonthly
      ? `Add about ${say.shortfall(efundShortfall(months, essentialMonthly))} to your emergency fund to reach ${target} (${say.essentials(essentialMonthly)} a month)`
      : `Build your emergency fund to ${target}`,
  };
}
