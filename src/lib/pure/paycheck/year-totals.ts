/** A run of the year's checks summed from the year schedule: the one reader of year totals. */
import type {
  BonusEstimate,
  PaycheckResult,
  PeriodBreakdown,
} from "./paycheck.types";
import { roundToCents, sumBy } from "../../utils/math";

export type YearTotals = {
  /** Regular pay on the checks in the range. */
  gross: number;
  preTax: number;
  federal: number;
  ficaSS: number;
  ficaMedicare: number;
  /** Social Security + Medicare on the regular pay. */
  fica: number;
  postTax: number;
  /** Take-home from the regular pay. */
  net: number;
  /** The bonus paid on a check in the range, with its own withholding. */
  bonusGross: number;
  bonusFederal: number;
  bonusFica: number;
};

/**
 * The year schedule's checks `first` through `last` (calendar check numbers, 1-indexed,
 * inclusive) summed line by line, each to the cent. Rows before a job's start are zeros.
 */
export function yearTotals(
  schedule: readonly PeriodBreakdown[],
  first: number,
  last: number,
): YearTotals {
  const rows = schedule.slice(Math.max(0, first - 1), Math.max(0, last));
  const total = (pick: (p: PeriodBreakdown) => number) =>
    roundToCents(sumBy(rows, pick));
  return {
    gross: total((p) => p.gross),
    preTax: total((p) => p.preTaxDeductions),
    federal: total((p) => p.federalWithholding),
    ficaSS: total((p) => p.ficaSS),
    ficaMedicare: total((p) => p.ficaMedicare),
    fica: total((p) => p.ficaSS + p.ficaMedicare),
    postTax: total((p) => p.postTaxDeductions),
    net: total((p) => p.netPay),
    bonusGross: total((p) => p.bonusGross),
    bonusFederal: total((p) => p.bonusWithholding),
    bonusFica: total((p) => p.bonusFica),
  };
}

/** A regular check's take-home: its gross less each line it shows, every line to the cent,
 *  so it foots like a pay stub. The per-check figure and each year-schedule row read it. */
export function checkNet(c: {
  gross: number;
  preTax: number;
  federal: number;
  ficaSS: number;
  ficaMedicare: number;
  postTax: number;
}): number {
  const lines = [c.preTax, c.federal, c.ficaSS, c.ficaMedicare, c.postTax];
  return roundToCents(
    roundToCents(c.gross) - sumBy(lines, (line) => roundToCents(line)),
  );
}

/** A bonus check's take-home: its gross less its withholding, its FICA and what it takes. */
export function bonusCheckNet(c: {
  gross: number;
  federal: number;
  fica: number;
  contributions: number;
}): number {
  return roundToCents(c.gross - c.federal - c.fica - c.contributions);
}

/** The bonus take-home in a run of the year's checks (`yearTotals`): $0 when none of them pays it. */
export const bonusNetIn = (
  paid: Pick<YearTotals, "bonusGross" | "bonusFederal" | "bonusFica">,
  { bonusContributions }: Pick<BonusEstimate, "bonusContributions">,
): number =>
  paid.bonusGross > 0
    ? bonusCheckNet({
        gross: paid.bonusGross,
        federal: paid.bonusFederal,
        fica: paid.bonusFica,
        contributions: bonusContributions,
      })
    : 0;

/** The bonus as the year schedule pays it: on its payday, with the Social Security and
 *  Medicare due that far into the year. Null when no check this year pays one. */
export function paidBonus(
  paycheck: Pick<PaycheckResult, "yearSchedule" | "bonusEstimate">,
): { gross: number; federal: number; fica: number; net: number } | null {
  const row = paycheck.yearSchedule.find((r) => r.bonusGross > 0);
  if (!row) return null;
  const check = {
    gross: row.bonusGross,
    federal: row.bonusWithholding,
    fica: row.bonusFica,
  };
  return {
    ...check,
    net: bonusCheckNet({
      ...check,
      contributions: paycheck.bonusEstimate.bonusContributions,
    }),
  };
}
