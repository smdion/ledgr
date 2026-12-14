/** The chat's year tool: the one year reading the Retirement page's chart words in its year box,
 *  for one calendar year of today's saved plan. It reads the last Simulation run and never
 *  starts one. */
import { z } from "zod/v4";
import { YEAR_READING_LABELS as L } from "@/lib/config/display-labels";
import type { YearReading } from "@/lib/pure/retirement/year-reading";
import type { YearDetailReading } from "@/lib/pure/retirement/year-detail-reading";
import { roundToCents } from "@/lib/utils/math";
import {
  notReady,
  RETIREMENT_MEANINGS as M,
} from "@/server/readings/meanings/retirement-projection";
import { SIMULATION_MEANINGS as S } from "@/server/readings/meanings/simulation";
import { figure, planYearFigure, RATES, type Meaning } from "./figures";
import { LABEL_LIMIT, untrusted } from "./privacy";
import { defineTool } from "./registry";

const SCOPE =
  "Retirement money only (Portfolio money left out), the same scope as the Retirement page's fixed-return plan and its Simulation.";
const DOLLARS =
  "`today` is in today's dollars, deflated as the Retirement page does; `nominal` is in that year's dollars.";

const money = (label: string, means: string, glossary?: string): Meaning => ({
  label,
  means: `${means} ${DOLLARS}`,
  ...(glossary && { glossary }),
  calculation: "ENG-45",
});

const Y = {
  year: { label: "Year", means: "The calendar year this reading is for." },
  firstYear: { label: "First year", means: "The plan's first year." },
  lastYear: { label: "Last year", means: "The plan's last year." },
  retired: {
    label: "Retired",
    means:
      "Yes in the plan's retirement years: withdrawals by plan have started. A working year can still draw from accounts to cover a paycheck gap (`gap`).",
  },
  fixedReturnPlan: money(
    L.fixedReturnPlan,
    `The year-end balance at the plan's fixed return rates (the Projection). ${SCOPE}`,
    "Fixed returns vs Simulation",
  ),
  median: money(
    L.simMedian,
    `The median year-end balance across the Simulation's runs. ${SCOPE}`,
    "Fixed returns vs Simulation",
  ),
  band: money(
    L.bands["p25-p75"],
    `The middle 50% of the Simulation's year-end balances: \`low\` is the 25th percentile, \`high\` the 75th. ${SCOPE}`,
    "Band",
  ),
  lostMoney: {
    label: "Runs that lost money",
    means:
      "The share of the Simulation's runs whose market return this year was below zero. One drawn return a year for every account, so it has no account scope. Null on an older cached run.",
    calculation: "ENG-45",
  },
  return: {
    label: L.rates.return,
    means: `${L.yourRate}: the Projection's yearly return this year, nominal, from the return-rate table by age. ${L.simMedian}: the median return the Simulation drew this year from the investment mix, so the two can differ.`,
    calculation: "ENG-45",
  },
  inflation: {
    ...M.inflation,
    means: `${L.yourRate}: ${M.inflation.means} ${L.simMedian}: the median inflation the Simulation drew this year.`,
  },
  salaryRaise: {
    ...M.salaryRaise,
    means: `${L.yourRate}: the household's yearly salary raise, or \`perPerson\` when people's raises differ. Not set: salary doesn't grow. The Simulation draws no salary raise.`,
  },
  spendingRaise: {
    ...M.spendingRaise,
    label: L.rates.spendingRaise,
    means: `${L.yourRate}: ${M.spendingRaise.means} ${L.simMedian}: the median raise across the Simulation's runs this year.`,
  },
  gap: money(
    "Paycheck gap",
    "A working year with a paycheck gone: `payIn` is the pay and Social Security that came in, `fromAccounts` the withdrawal from retirement accounts for spending and any RMD, before tax (a one-time expense's draw is not in it), `saved` what was still saved to retirement accounts, `spendingCut` the spending that couldn't be covered.",
  ),
  flows: money(
    "Retirement year flows",
    "`withdrawal` from retirement accounts (before tax); the rest are the household's: `socialSecurity`, `rmd` (required withdrawal), `qcd` (giving from an IRA), `rmdShortfall` (required withdrawal that couldn't be taken). `...Starts` is yes in the first year it begins. `unmetNeed.amount` is spending left unfunded this year. `nonRetirement` and `penaltyAvoided` are each a part of `amount` the routing left out: kept out because it is Portfolio money, or to avoid an early-withdrawal penalty. The two can overlap, so never add them; null when the engine gives none. `strategyAction` is the withdrawal strategy's guardrail or clamp step this year, as the engine names it.",
  ),
  exampleRuns: money(
    "Example runs",
    `Three real Simulation runs' year-end balances, the runs the Balance chart's Example runs switch draws: \`low\` is "${L.exampleRuns.low}", \`middle\` "${L.exampleRuns.middle}" and \`high\` "${L.exampleRuns.high}", picked once by end balance. Each is one possible path, not a forecast. Null on an older cached run or a run of under 10 trials. ${SCOPE}`,
  ),
} satisfies Record<string, Meaning>;

const both = (today: number, nominal: number) => ({
  today: roundToCents(today),
  nominal: roundToCents(nominal),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** The two dollar views of one part, each amount as `{ today, nominal }`; a yes/no or a name
 *  is the same in both. */
function dollarsOf(today: unknown, nominal: unknown): unknown {
  if (typeof today === "number" && typeof nominal === "number")
    return both(today, nominal);
  if (isRecord(today) && isRecord(nominal))
    return Object.fromEntries(
      Object.entries(today).map(([key, v]) => [
        key,
        dollarsOf(v, nominal[key]),
      ]),
    );
  return today;
}

function ratesOf(rates: YearReading["rates"]) {
  return rates.map(({ key, yourRate, perPerson, simMedian }) =>
    figure(
      {
        yourRate:
          yourRate ?? (key === "spendingRaise" ? "follows inflation" : null),
        ...(perPerson && {
          perPerson: perPerson.map((p) => ({
            name: untrusted(p.name, LABEL_LIMIT),
            rate: p.rate,
          })),
        }),
        simMedian,
      },
      Y[key],
    ),
  );
}

function simulationOf(
  { simulated }: YearDetailReading,
  today: YearReading,
  nominal: YearReading,
) {
  if ("absent" in simulated) return simulated;
  const t = today.simulated;
  const n = nominal.simulated;
  // A run that ended before this year has no band for it.
  if (!t || !n) return { ranAt: figure(simulated.ranAt, S.ranAt) };
  return {
    median: figure(both(t.median, n.median), Y.median),
    band: figure(
      {
        low: both(t.band.low, n.band.low),
        high: both(t.band.high, n.band.high),
      },
      Y.band,
    ),
    lostMoneyShare: figure(t.lostMoneyShare, Y.lostMoney),
    exampleRuns:
      t.exampleRuns &&
      n.exampleRuns &&
      figure(dollarsOf(t.exampleRuns, n.exampleRuns), Y.exampleRuns),
    ranAt: figure(simulated.ranAt, S.ranAt),
  };
}

export const yearDetail = defineTool({
  name: "year_detail",
  description:
    "Call this for one calendar year of the retirement plan, as the Retirement page chart's year box shows it: the fixed-return plan's balance, the Simulation's median and middle-50% band, three example runs (shown while the chart's Example runs switch is on), the plan's rates beside the Simulation's median draws, the share of runs that lost money, and that year's money flows. Every balance is retirement money only, in today's and nominal dollars. Read `pageSays` when it is sent: the Simulation hasn't run. Each figure carries its meaning in `means`.",
  input: z.strictObject({
    year: z.number().int().describe("The calendar year, e.g. 2045."),
  }),
  procedure: "projection.readings.getYear",
  // The server builds the saved plan's input.
  args: ({ year }) => ({ year }),
  shape: (reading) => {
    if (reading.leads === "none") {
      const { baseline } = reading;
      if (baseline.absent === "outOfRange")
        return {
          ready: false as const,
          leads: reading.leads,
          why: "outOfRange" as const,
          firstYear: figure(baseline.first?.year ?? null, Y.firstYear),
          lastYear: figure(baseline.last?.year ?? null, Y.lastYear),
        };
      return { ...notReady(baseline.why), leads: reading.leads };
    }
    const { today, nominal } = reading.views;
    return {
      ready: true as const,
      rates: RATES,
      ...(reading.sentence && { pageSays: reading.sentence }),
      leads: reading.leads,
      ...planYearFigure(today, Y.year),
      retired: figure(today.retired, Y.retired),
      fixedReturnPlan: figure(
        both(today.fixedReturnPlan, nominal.fixedReturnPlan),
        Y.fixedReturnPlan,
      ),
      simulation: simulationOf(reading, today, nominal),
      planRates: ratesOf(today.rates),
      gap: today.gap && figure(dollarsOf(today.gap, nominal.gap), Y.gap),
      flows:
        today.flows && figure(dollarsOf(today.flows, nominal.flows), Y.flows),
    };
  },
});
