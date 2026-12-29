/** The performance reading: each year's return and flows for one category, and the lifetime
 *  totals of all accounts, as the Performance page shows them. */
import { z } from "zod/v4";
import {
  PERF_CATEGORY_DISPLAY_ORDER,
  PERF_CATEGORY_RETIREMENT,
  PERFORMANCE_TAB_LABEL,
  UNCOUNTED_ROW_HELP,
} from "@/lib/config/display-labels";
import { formatCurrency } from "@/lib/utils/format";
import {
  BALANCE_MISMATCH_LABEL,
  balanceMismatchSays,
  PERFORMANCE_CATEGORY_HELP,
  RETURN_CAPITAL_NOTES,
  retirementUnsplitSays,
} from "@/lib/config/display-labels/performance-tips";
import type { Missing } from "@/lib/pure/readings/reading-state";
import { defineReading } from "@/server/readings/define";
import {
  inDollarYear,
  type Answer,
  type EnvelopeParts,
  type FigureBuilder,
  type FigureSpec,
} from "@/server/readings/envelope";
import { ledgr, type LedgrText } from "@/server/readings/ledgr-text";
import {
  CURRENT_YEAR_SAYS,
  NO_PERFORMANCE_SAYS,
  NOT_HELD_SAYS,
  NOTHING_TYPED_SAYS,
  PERFORMANCE_MEANINGS as M,
} from "@/server/readings/meanings/performance";
import type { Meaning } from "@/server/tools/figures";
import type { QueryOutput } from "@/server/tools/registry";

const SHOWN_ON = { page: "Performance", card: "Lifetime Contributions" };
const ANNUAL = { page: "Performance", card: "Annual Performance" };

const lifetime = (meaning: Meaning): FigureSpec => ({
  meaning,
  basis: "recorded",
});
const annual = (meaning: Meaning): FigureSpec => ({
  meaning,
  basis: "recorded",
  shownOn: ANNUAL,
});
const SPECS = {
  portfolioValue: lifetime(M.portfolioValue),
  portfolioValueFromRecords: lifetime(M.portfolioValueFromRecords),
  mismatchPerformanceTotal: lifetime(M.mismatchPerformanceTotal),
  mismatchSnapshotTotal: lifetime(M.mismatchSnapshotTotal),
  lifetimeGains: lifetime(M.lifetimeGains),
  lifetimeContributions: lifetime(M.lifetimeContributions),
  lifetimeMatch: lifetime(M.lifetimeMatch),
  lifetimeFees: lifetime(M.lifetimeFees),
  year: annual(M.year),
  beginningBalance: annual(M.beginningBalance),
  totalContributions: annual(M.totalContributions),
  employerContributions: annual(M.employerContributions),
  distributions: annual(M.distributions),
  rollovers: annual(M.rollovers),
  fees: annual(M.fees),
  yearlyGainLoss: annual(M.yearlyGainLoss),
  endingBalance: annual(M.endingBalance),
  annualReturnPct: annual(M.annualReturnPct),
};
type F = FigureBuilder<keyof typeof SPECS>;
type Reading = QueryOutput<"projection.readings.getPerformance">;
type Year = Reading["years"][number];

const categoryName = (category: string) =>
  PERFORMANCE_TAB_LABEL[category] ?? category;

/** The summary cards' figures: all accounts together, whatever category was asked for. */
function lifetimeAnswer(r: Reading, f: F): Answer[] {
  const t = r.lifetimeTotals;
  if (!t) return [];
  const mismatch = r.balanceMismatch;
  const known = (name: keyof typeof SPECS, total: number | null) =>
    total === null ? [] : [f.money(name, total)];
  return [
    {
      basis: "recorded",
      leads: true,
      ...(mismatch && {
        verdict: ledgr(
          `${BALANCE_MISMATCH_LABEL} ${balanceMismatchSays(
            formatCurrency(mismatch.perfTotal),
            formatCurrency(mismatch.snapTotal),
            formatCurrency(Math.abs(mismatch.delta)),
          )}`,
        ),
      }),
      figures: [
        // The card's value is the snapshot's total, else the latest row's Ending.
        r.lastSnapshotDate
          ? f.money("portfolioValue", t.endingBalance, {
              dollars: { recordedOn: r.lastSnapshotDate },
            })
          : f.money("portfolioValueFromRecords", t.endingBalance, {
              period: "at the last Performance update",
            }),
        ...(mismatch
          ? f.during("on the day of the latest snapshot", () => [
              f.money("mismatchPerformanceTotal", mismatch.perfTotal),
              f.money("mismatchSnapshotTotal", mismatch.snapTotal),
            ])
          : []),
        ...f.during("over all recorded years", () => [
          ...known("lifetimeGains", t.gains),
          ...known("lifetimeContributions", t.contributions),
          ...known("lifetimeMatch", t.match),
          ...known("lifetimeFees", t.fees),
        ]),
      ],
    },
  ];
}

/** What a year's state says: in progress, or why its return is missing or unreliable. */
function yearSays(y: Year): LedgrText | undefined {
  const parts = [
    ...(y.isFinalized ? [] : [CURRENT_YEAR_SAYS]),
    ...(y.flows ? [] : [NOTHING_TYPED_SAYS]),
    ...(y.returnState === "measured"
      ? []
      : [RETURN_CAPITAL_NOTES[y.returnState]]),
    ...(y.uncountedByAccounts ? [UNCOUNTED_ROW_HELP] : []),
  ];
  return parts.length ? ledgr(parts.join(" ")) : undefined;
}

/** One answer per year, newest first; the first leads only when there are no lifetime totals. */
function yearAnswers(r: Reading, f: F): Answer[] {
  return r.years.map((y, i) => {
    const own = { row: ledgr(String(y.year)), dollars: { yearOf: y.year } };
    const flow = y.isFinalized ? `in ${y.year}` : `in ${y.year} so far`;
    const money = (
      name: keyof typeof SPECS,
      value: number,
      period: string = flow,
    ) => f.money(name, value, { ...own, period: inDollarYear(period) });
    const verdict = yearSays(y);
    return {
      basis: "recorded",
      leads: i === 0 && !r.lifetimeTotals,
      ...(verdict && { verdict }),
      figures: [
        f.text("year", ledgr(String(y.year)), { row: own.row }),
        money(
          "beginningBalance",
          y.beginningBalance,
          `at the start of ${y.year}`,
        ),
        ...(y.flows
          ? [
              money("totalContributions", y.flows.totalContributions),
              money("employerContributions", y.flows.employerContributions),
              money("distributions", y.flows.distributions),
              money("rollovers", y.flows.rollovers),
              money("fees", y.flows.fees),
              money("yearlyGainLoss", y.flows.yearlyGainLoss),
            ]
          : []),
        money(
          "endingBalance",
          y.endingBalance,
          y.isFinalized
            ? `at the end of ${y.year}`
            : `at the last update in ${y.year}`,
        ),
        ...(y.annualReturnPct === null
          ? []
          : [f.rateTenths("annualReturnPct", y.annualReturnPct, own)]),
      ],
    };
  });
}

const ANNUAL_WHERE = { page: ledgr(ANNUAL.page), card: ledgr(ANNUAL.card) };

/** No records at all, a category the records don't hold, or the Retirement years the rollup
 *  can't split. */
function missingOf(r: Reading): Missing<LedgrText>[] {
  const name = categoryName(r.category);
  const unsplit = unsplitOf(r);
  // A Retirement rollup with every year unsplit is held, just not split.
  const none: Missing<LedgrText>[] =
    r.years.length > 0 || unsplit.length > 0
      ? []
      : [
          {
            key: "performance",
            label: ledgr(`Performance records for ${name}`),
            ...(r.categories.length === 0
              ? {
                  status: "notEntered" as const,
                  says: ledgr(NO_PERFORMANCE_SAYS),
                }
              : { status: "unavailable" as const, says: ledgr(NOT_HELD_SAYS) }),
            enterOn: ANNUAL_WHERE,
          },
        ];
  return [...none, ...unsplit];
}

/** The Retirement years the rollup can't split, as the Retirement tab's note names them. */
function unsplitOf(r: Reading): Missing<LedgrText>[] {
  if (
    r.category !== PERF_CATEGORY_RETIREMENT ||
    r.retirementUnsplitYears.length === 0
  )
    return [];
  return [
    {
      key: "retirementUnsplit",
      label: ledgr(`Retirement figures for some years`),
      status: "unavailable",
      says: ledgr(retirementUnsplitSays(r.retirementUnsplitYears)),
      enterOn: ANNUAL_WHERE,
    },
  ];
}

function performanceParts(r: Reading, f: F): EnvelopeParts {
  return {
    asOf: null,
    scope: ledgr(
      `The ${categoryName(r.category)} category (${PERFORMANCE_CATEGORY_HELP[r.category]}) for each year; the lifetime totals cover all accounts.`,
    ),
    answers: [...lifetimeAnswer(r, f), ...yearAnswers(r, f)],
    missing: missingOf(r),
    notes: r.notes,
  };
}

export const performance = defineReading({
  key: "performance",
  procedure: "projection.readings.getPerformance",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "investment_performance",
    answers:
      "Call this for how the investments did: each recorded year's return, gain or loss, contributions, employer match, distributions, fees and start and end balance, for all accounts or one category, and the lifetime gains, contributions, match and fees. Each year figure's `row` is its year; the current year is in progress.",
    notFor:
      "It doesn't give net worth: net_worth_history does. It doesn't give a balance per account.",
    input: z.strictObject({
      category: z
        .enum(PERF_CATEGORY_DISPLAY_ORDER)
        .optional()
        .describe(
          "The Performance page's category tab. Leave out for all accounts (Portfolio).",
        ),
    }),
    args: ({ category }) => (category === undefined ? {} : { category }),
  },
  // No Simulation figure here, so no run's age is counted from the instant.
  read: () => ({ now: new Date(0) }),
  envelope: performanceParts,
});
