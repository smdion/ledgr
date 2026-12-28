/** The year comparison reading: two recorded years side by side, as Compare Years shows them. */
import { z } from "zod/v4";
import {
  comparePairLabel,
  compareYearLabel,
  YEAR_COMPARE_WORDS,
} from "@/lib/config/display-labels/year-compare";
import type {
  ComparePair,
  CompareRow,
  CompareSection,
  CompareYear,
} from "@/lib/pure/net-worth/year-compare";
import type { Missing } from "@/lib/pure/readings/reading-state";
import { defineReading } from "@/server/readings/define";
import {
  inDollarYear,
  type EnvelopeParts,
  type FigureBuilder,
  type FigureId,
  type FigureSpec,
} from "@/server/readings/envelope";
import { ledgr, where, type LedgrText } from "@/server/readings/ledgr-text";
import { YEAR_COMPARE_MEANINGS as M } from "@/server/readings/meanings/year-compare";
import type { Meaning } from "@/server/tools/figures";
import { zYear } from "@/lib/utils/zod-fields";

const recorded = (meaning: Meaning): FigureSpec => ({
  meaning,
  basis: "recorded",
});
const SPECS = {
  netWorth: recorded(M.netWorth),
  yearChange: recorded(M.yearChange),
  saved: recorded(M.saved),
  gains: recorded(M.gains),
  debtPaidDown: recorded(M.debtPaidDown),
  homeValueChange: recorded(M.homeValueChange),
  everythingElse: recorded(M.everythingElse),
  mortgageBalance: recorded(M.mortgageBalance),
  mortgageInterest: recorded(M.mortgageInterest),
  start: recorded(M.start),
  moneyIn: recorded(M.moneyIn),
  growth: recorded(M.growth),
  takenOut: recorded(M.takenOut),
  moved: recorded(M.moved),
  accountFees: recorded(M.accountFees),
  end: recorded(M.end),
  yearReturn: recorded(M.yearReturn),
  ownMoney: recorded(M.ownMoney),
  employerMoney: recorded(M.employerMoney),
  takeHome: recorded(M.takeHome),
  grossIncome: recorded(M.grossIncome),
  agi: recorded(M.agi),
  taxesPaid: recorded(M.taxesPaid),
  effectiveRate: recorded(M.effectiveRate),
  preTax: recorded(M.preTax),
  taxFree: recorded(M.taxFree),
  hsa: recorded(M.hsa),
  afterTax: recorded(M.afterTax),
  otherTaxType: recorded(M.otherTaxType),
  savingsRate: recorded(M.savingsRate),
  fiTarget: recorded(M.fiTarget),
  fiProgress: recorded(M.fiProgress),
  change: recorded(M.change),
  changePoints: recorded(M.changePoints),
  changePercent: recorded(M.changePercent),
};
type F = FigureBuilder<keyof typeof SPECS>;
/** A row the chat sends: a figure in SPECS, with its change beside it. */
type RowName = Exclude<
  keyof typeof SPECS,
  "change" | "changePoints" | "changePercent"
>;
type Reading = {
  pair: ComparePair | null;
  sections: Record<
    | "netWorth"
    | "investments"
    | "contributions"
    | "pay"
    | "taxes"
    | "savingsRate"
    | "outlook",
    CompareSection<RowName>
  > | null;
};

/** The rows that state a balance on a day; every other amount is a year's. */
const BALANCE_ROWS: ReadonlySet<RowName> = new Set([
  "netWorth",
  "mortgageBalance",
  "end",
  "preTax",
  "taxFree",
  "hsa",
  "afterTax",
  "otherTaxType",
  "fiTarget",
]);

/** The time a year's amount is for. */
function periodOf(name: RowName, { year, state }: CompareYear): string {
  if (name === "start") return `at the start of ${year}`;
  const running = state === "soFar";
  if (BALANCE_ROWS.has(name))
    return running ? `as it stands in ${year}` : `at the end of ${year}`;
  // Gross income of a running year is the whole year's estimate.
  if (name === "grossIncome") return `for ${year}`;
  return running ? `in ${year} so far` : `in ${year}`;
}

/** One row's figures: each year's, and the change between them. */
function rowFigures(
  row: CompareRow<RowName>,
  pair: ComparePair,
  f: F,
): FigureId[] {
  const { name, label, unit, earlier, later, change, changePercent } = row;
  const inYear = (y: CompareYear, value: number | null) => {
    if (value === null) return [];
    const own = { row: ledgr(compareYearLabel(y)) };
    return unit === "rate"
      ? [f.rateTenths(name, value, own)]
      : [
          f.money(name, value, {
            ...own,
            dollars: { yearOf: y.year },
            period: inDollarYear(periodOf(name, y)),
          }),
        ];
  };
  const both = { row: ledgr(`${label}: ${comparePairLabel(pair)}`) };
  const changeFigure = (value: number) =>
    unit === "rate"
      ? f.points("changePoints", value, both)
      : f.money("change", value, {
          ...both,
          period: `from ${pair.earlier.year} to ${pair.later.year}`,
        });
  return [
    ...inYear(pair.earlier, earlier),
    ...inYear(pair.later, later),
    ...(change === null ? [] : [changeFigure(change)]),
    ...(changePercent === null
      ? []
      : [f.change("changePercent", changePercent, both)]),
  ];
}

/** No year at all, or each year asked for that has no record. */
function missingOf({ pair }: Reading): Missing<LedgrText>[] {
  if (!pair)
    return [
      {
        key: "years",
        label: ledgr("Recorded years"),
        status: "notEntered",
        says: ledgr(YEAR_COMPARE_WORDS.noYears),
        enterOn: where("Portfolio", "Portfolio Snapshots"),
      },
    ];
  return [pair.earlier, pair.later]
    .filter((y) => y.state === "noRecord")
    .map(({ year }) => ({
      key: "year",
      label: ledgr(String(year)),
      status: "unavailable",
      says: ledgr(`${year} has no record to compare.`),
      enterOn: where("Historical", "Year-End History"),
    }));
}

function yearCompareParts(r: Reading, f: F): EnvelopeParts {
  const { pair, sections } = r;
  const shown = sections ? Object.values(sections) : [];
  const figures = pair
    ? shown.flatMap((s) => s.rows.flatMap((row) => rowFigures(row, pair, f)))
    : [];
  return {
    asOf: null,
    answers:
      figures.length === 0 ? [] : [{ basis: "recorded", leads: true, figures }],
    missing: missingOf(r),
    notes: shown.flatMap((s) => [
      ...s.notes,
      ...s.about,
      ...(s.see ? [s.see.says] : []),
    ]),
    leavesOut: [
      ledgr("Each account's own figures: Compare Years shows them by account."),
      ledgr("Each person's salary and bonus: Compare Years shows them."),
      ledgr("Each person's IRS limits and room: Compare Years shows them."),
      ledgr(
        "Next year's IRS limits against this year's: Compare Years shows them.",
      ),
    ],
  };
}

export const yearCompare = defineReading({
  key: "yearCompare",
  procedure: "projection.readings.getYearCompare",
  shownOn: { page: "Historical", card: "Compare Years" },
  figures: SPECS,
  tool: {
    name: "compare_years",
    answers:
      "Call this to compare two years the user names, or for the Compare Years page: each year's net worth, what moved it that year (saving, gains, debt, home value, the rest), the mortgage balance and scheduled interest, all investment accounts' start, money in, growth, fees, end and return, what the household and its employers added, the take-home pay estimated when a year was closed, gross income, AGI, taxes paid, effective tax rate and the Roth, Traditional, HSA and after-tax balances, each year's savings rate, FI target and FI progress, the milestones reached between them, the plan's verdict when each year was closed, and the change from the earlier to the later. With no years given it compares the latest closed year with the closed one before it. The year in progress is marked so far.",
    notFor:
      "It doesn't give every year's net worth, or its parts: net_worth_history does. It doesn't give spending: compare_spending_years does.",
    input: z.strictObject({
      years: z
        .strictObject({ yearA: zYear, yearB: zYear })
        .optional()
        .describe("The two years, in either order. They must differ."),
    }),
    args: ({ years }) => years,
  },
  read: () => ({ now: new Date(0) }),
  envelope: yearCompareParts,
});
