/** The year that just ended, until it is closed: the figures the Close window has for it. Historical
 *  and Compare Years alone show them; every other page reads the years `buildYearEnd` gives. */
import type { Db } from "@/lib/db";
import { assembleNetWorthValues } from "@/lib/pure/investments/year-close";
import {
  computeHomeImpCumulative,
  resolveYearAssets,
} from "@/lib/pure/net-worth/historical";
import { yearEndWealthMetrics } from "@/lib/pure/net-worth/year-end-metrics";
import { storedYearEndRows } from "@/lib/pure/net-worth/year-end-rows";
import type { loadYearAssets } from "@/server/services/net-worth/year-assets";
import { loadYearCloseFigures } from "@/server/services/performance/year-close-figures";

type LoadedYears = Awaited<ReturnType<typeof loadYearAssets>>;

/** Null when the year has a row already, is closed, or has no account rows (so can't be closed).
 *  Its balances are its account rows', which its last snapshot sets (`refreshSnapshotYearDerivatives`). */
async function loadYearJustEnded(
  db: Db,
  asOf: Date,
  { yearEnd: { rows, inputs }, homeImprovements: items }: LoadedYears,
) {
  const year = asOf.getFullYear() - 1;
  const { stored, annualRows } = inputs;
  const portfolio = stored.perfPortfolioByYear.get(year);
  if (
    !portfolio ||
    rows.some((r) => r.year === year) ||
    annualRows.some((r) => r.year === year && r.isFinalized)
  )
    return null;

  const figures = await loadYearCloseFigures(db, asOf, year);
  const homeImprovements = computeHomeImpCumulative(items, year);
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
        // The account rows give the portfolio by type, and Historical shows no tax split.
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
    inputs.settings,
    inputs.people,
    inputs.mortgageLoans,
    inputs.fiBasis,
  );
  return {
    ...row,
    cashEntered: figures.cashEntered,
    notClosed: true as const,
  };
}

/** Historical's years: each year-end row, and the year that just ended while it isn't closed. */
export async function withYearJustEnded(
  db: Db,
  asOf: Date,
  loaded: LoadedYears,
) {
  const row = await loadYearJustEnded(db, asOf, loaded);
  if (!row) return loaded.years;
  const assets = resolveYearAssets(
    row,
    loaded.homeImprovements,
    loaded.otherAssets,
  );
  return [...loaded.years, { row, assets }].sort(
    (a, b) => a.row.year - b.row.year,
  );
}
