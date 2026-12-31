/** Investment returns, linked returns and account rows added up. Pure. */
import { toNumber } from "../../utils/numbers";
import { safeDivide } from "../../utils/math";
import { returnCapital } from "./return-capital";

/** Simple Dietz return: gain ÷ returnCapital; null when that capital is zero. */
export function computeReturn(
  beginBalance: number,
  contribs: number,
  gainLoss: number,
  distributions: number,
  fees: number = 0,
  rollovers: number = 0,
): number | null {
  const capital = returnCapital({
    beginningBalance: beginBalance,
    totalContributions: contribs,
    distributions,
    fees,
    rollovers,
  });
  return safeDivide(gainLoss, capital, null);
}

export type ChainedReturn = {
  /** Cumulative total return across all included years: ∏(1+rᵢ) - 1 */
  cumulativeReturn: number | null;
  /** Annualized/CAGR: ∏(1+rᵢ)^(1/n) - 1, using n = number of included years */
  annualizedReturn: number | null;
  /** Count of years actually included in the chain (nulls excluded) */
  yearsIncluded: number;
};

/**
 * Chain-links per-year returns (∏(1+rᵢ)) into a cumulative and annualized
 * (CAGR) return. Null years (capital not above zero: linkableReturn) are
 * skipped, not 0%. Compounds Simple Dietz's approximation, no new error.
 */
export function chainReturns(yearlyReturns: (number | null)[]): ChainedReturn {
  const usable = yearlyReturns.filter((r): r is number => r !== null);
  if (usable.length === 0) {
    return { cumulativeReturn: null, annualizedReturn: null, yearsIncluded: 0 };
  }
  const growth = usable.reduce((acc, r) => acc * (1 + r), 1);
  const cumulativeReturn = growth - 1;
  // A year worse than −100% can make growth negative; Math.pow of a negative
  // base with a fractional exponent is NaN, so CAGR is null (cumulative holds).
  const annualizedReturn =
    growth < 0
      ? null
      : usable.length === 1
        ? usable[0]!
        : Math.pow(growth, 1 / usable.length) - 1;
  return { cumulativeReturn, annualizedReturn, yearsIncluded: usable.length };
}

export type AccountLike = {
  beginningBalance: string | null;
  totalContributions: string | null;
  yearlyGainLoss: string | null;
  endingBalance: string | null;
  employerContributions: string | null;
  distributions: string | null;
  fees: string | null;
  rollovers: string | null;
};

/** Sum a set of rows, as stored or already read, into a rollup. */
export function sumAccounts(
  accounts: readonly Record<keyof AccountLike, string | number | null>[],
) {
  let beginBal = 0,
    contribs = 0,
    gainLoss = 0,
    endBal = 0,
    employer = 0,
    distributions = 0,
    fees = 0,
    rollovers = 0;
  for (const a of accounts) {
    beginBal += toNumber(a.beginningBalance);
    contribs += toNumber(a.totalContributions);
    gainLoss += toNumber(a.yearlyGainLoss);
    endBal += toNumber(a.endingBalance);
    employer += toNumber(a.employerContributions);
    distributions += toNumber(a.distributions);
    fees += toNumber(a.fees);
    rollovers += toNumber(a.rollovers);
  }
  return {
    beginBal,
    contribs,
    gainLoss,
    endBal,
    employer,
    distributions,
    fees,
    rollovers,
  };
}

export type AccountRowLike = AccountLike & {
  performanceAccountId: number | null;
  year: number;
};

/**
 * Sums the selected accounts' rows per year in an inclusive range (sumAccounts +
 * computeReturn). Years with no matching rows are omitted, not zero.
 */
export function aggregateAccountsByYear(
  rows: AccountRowLike[],
  selectedAccountIds: Set<number>,
  yearRange: { start: number; end: number },
): Array<
  { year: number } & ReturnType<typeof sumAccounts> & {
      returnPct: number | null;
    }
> {
  const matches = (r: AccountRowLike) =>
    r.performanceAccountId != null &&
    selectedAccountIds.has(r.performanceAccountId) &&
    r.year >= yearRange.start &&
    r.year <= yearRange.end;

  const years = Array.from(
    new Set(rows.filter(matches).map((r) => r.year)),
  ).sort((a, b) => a - b);

  return years.map((year) => {
    const yearRows = rows.filter((r) => r.year === year && matches(r));
    const sums = sumAccounts(yearRows);
    const returnPct = computeReturn(
      sums.beginBal,
      sums.contribs,
      sums.gainLoss,
      sums.distributions,
      sums.fees,
      sums.rollovers,
    );
    return { year, ...sums, returnPct };
  });
}

/**
 * gainLoss = ending − beginning − contributions + distributions − rollovers + fees.
 * Rollovers are principal, subtracted on both sides (the sign gives direction); a
 * tracked-account transfer goes in `rollovers` only, never also contributions.
 */
export function computeGainLoss(input: {
  endingBalance: number;
  beginningBalance: number;
  /** Employee + employer contributions combined. */
  totalContributions: number;
  distributions: number;
  rollovers: number;
  fees: number;
}): number {
  return (
    input.endingBalance -
    input.beginningBalance -
    input.totalContributions +
    input.distributions -
    input.rollovers +
    input.fees
  );
}
