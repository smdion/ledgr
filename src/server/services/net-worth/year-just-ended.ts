/** The year that just ended, until it is closed: the figures the Close window has for it. Historical,
 *  Compare Years and Milestones read it; every other page reads the years `buildYearEnd` gives. */
import type { Db } from "@/lib/db";
import { assembleNetWorthValues } from "@/lib/pure/investments/year-close";
import {
  computeHomeImpCumulative,
  resolveYearAssets,
} from "@/lib/pure/net-worth/historical";
import { yearEndWealthMetrics } from "@/lib/pure/net-worth/year-end-metrics";
import {
  storedYearEndRows,
  type YearEndRow,
} from "@/lib/pure/net-worth/year-end-rows";
import type { loadYearAssets } from "@/server/services/net-worth/year-assets";
import type { buildYearEnd } from "@/server/services/net-worth/year-end-history";
import { loadYearCloseFigures } from "@/server/services/performance/year-close-figures";

type YearEnd = Awaited<ReturnType<typeof buildYearEnd>>;
type LoadedYears = Awaited<ReturnType<typeof loadYearAssets>>;

/** Null when the year has a row already, is closed, or has no account rows (so can't be closed).
 *  Its balances are its account rows', which its last snapshot sets (`refreshSnapshotYearDerivatives`). */
async function loadYearJustEnded(
  db: Db,
  asOf: Date,
  { rows, inputs }: YearEnd,
) {
  const year = asOf.getFullYear() - 1;
  const { stored, closedYears } = inputs;
  const portfolio = stored.perfPortfolioByYear.get(year);
  if (!portfolio || rows.some((r) => r.year === year) || closedYears.has(year))
    return null;

  const figures = await loadYearCloseFigures(db, asOf, year);
  const homeImprovements = computeHomeImpCumulative(
    inputs.homeImprovements,
    year,
  );
  const { history } = storedYearEndRows({
    ...stored,
    mortgageBalanceByYear: new Map([[year, figures.mortgageBalance]]),
    homeImprovementsCumulativeByYear: new Map([[year, homeImprovements]]),
    nwRows: [
      {
        ...assembleNetWorthValues({
          ...figures,
          yearEndDate: `${year}-12-31`,
          grossIncome: figures.income.estimate,
          portfolioTotal: portfolio.portfolioTotal,
          homeImprovements,
          // The row reads the year's property tax from its own list (`propTaxByYear`).
          propertyTaxes: 0,
        }),
        // The account rows give the portfolio by type, and no reader shows this year's tax split.
        retirementTotal: null,
        hsa: null,
        ltBrokerage: null,
        espp: null,
        rBrokerage: null,
        portfolioByTaxLocation: null,
        // Typed on Historical once the year is closed.
        combinedAgi: null,
        ssaEarnings: null,
        effectiveTaxRate: null,
        taxesPaid: null,
      },
    ],
  });
  const row = history[0]!;
  // On copies: the shared build's own rows keep their figures.
  yearEndWealthMetrics(
    [...rows.filter((r) => r.year < year).map((r) => ({ ...r })), row],
    inputs.planPeople,
    inputs.home,
    inputs.fiBasis,
  );
  return {
    ...row,
    cashEntered: figures.cashEntered,
    notClosed: true as const,
  };
}

/** Each year-end row, and the year that just ended while it isn't closed. */
export async function rowsWithYearJustEnded(
  db: Db,
  asOf: Date,
  yearEnd: YearEnd,
): Promise<(YearEndRow & { notClosed?: true })[]> {
  const row = await loadYearJustEnded(db, asOf, yearEnd);
  if (!row) return yearEnd.rows;
  return [...yearEnd.rows, row].sort((a, b) => a.year - b.year);
}

/** Historical's years: `rowsWithYearJustEnded`, each with its line-item assets. */
export async function withYearJustEnded(
  db: Db,
  asOf: Date,
  { yearEnd, homeImprovements, otherAssets }: LoadedYears,
) {
  const rows = await rowsWithYearJustEnded(db, asOf, yearEnd);
  return rows.map((row) => ({
    row,
    assets: resolveYearAssets(row, homeImprovements, otherAssets),
  }));
}
