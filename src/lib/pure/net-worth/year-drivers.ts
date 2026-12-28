/** What moved net worth during one year. The parts add up to the change. */
import { roundToCents } from "@/lib/utils/math";
import { netWorthChangeBetween } from "./year-end-change";

type YearEnd = {
  netWorth: number;
  houseValue: number;
  mortgageBalance: number;
  otherLiabilities: number;
};
/** The year's own saving (the employer's money included) and gains, null when not recorded. */
type YearFlows = {
  perfContributions: number | null;
  perfGainLoss: number | null;
};

const debtOf = (y: YearEnd) => y.mortgageBalance + y.otherLiabilities;
const cents = (value: number | null) =>
  value === null ? null : roundToCents(value);

/** `year` against `before`, the year end just before it. With no such record, every change is
 *  null. `everythingElse` is what the other parts leave: it also holds saving and gains when
 *  the year has neither. */
export function yearDrivers(year: YearEnd & YearFlows, before: YearEnd | null) {
  const saved = cents(year.perfContributions);
  const gains = cents(year.perfGainLoss);
  if (!before)
    return {
      yearChange: null,
      saved,
      gains,
      debtPaidDown: null,
      homeValueChange: null,
      everythingElse: null,
    };
  const yearChange = netWorthChangeBetween(
    before.netWorth,
    year.netWorth,
  ).change;
  const debtPaidDown = roundToCents(debtOf(before) - debtOf(year));
  const homeValueChange = roundToCents(year.houseValue - before.houseValue);
  const known = [saved, gains, debtPaidDown, homeValueChange];
  return {
    yearChange,
    saved,
    gains,
    debtPaidDown,
    homeValueChange,
    everythingElse: roundToCents(
      known.reduce<number>(
        (left, part) => (part === null ? left : left - part),
        yearChange,
      ),
    ),
  };
}
