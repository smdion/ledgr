/** The year reading: one calendar year of the plan as the Retirement page chart's year box shows
 *  it, the fixed-return plan beside the Simulation, in today's and that year's dollars. */
import { z } from "zod/v4";
import {
  RAISE_RATE_NOT_SET,
  RAISE_WORDS,
} from "@/lib/config/display-labels/retirement-projection";
import type {
  Dollars,
  Missing,
  RunState,
} from "@/lib/pure/readings/reading-state";
import type { YearDetailReading } from "@/lib/pure/retirement/year-detail-reading";
import type { YearRate, YearReading } from "@/lib/pure/retirement/year-reading";
import { roundToCents } from "@/lib/utils/math";
import {
  BAND,
  NO_BAND,
  OUT_OF_RANGE,
  SALARY_BY_PERSON,
  YEAR_BOX_ONLY,
  YEAR_MEANINGS as Y,
} from "@/server/readings/meanings/year";
import type { Meaning } from "@/server/tools/figures";
import type {
  Answer,
  Basis,
  EnvelopeParts,
  FigureBuilder,
  FigureId,
  FigureSpec,
} from "@/server/readings/envelope";
import { defineReading } from "@/server/readings/define";
import { ledgr, type LedgrText } from "@/server/readings/ledgr-text";
import {
  RETIREMENT_PROFILE_CARD,
  projectionMissing,
  simulationMissing,
} from "@/server/readings/envelopes/missing";

const SHOWN_ON = { page: "Retirement", card: "Retirement Projection" };
/** The Retirement page card whose Run button runs the Simulation. */
const RUN_CARD = "Portfolio Survival";

const today = { today: true } as const;
const spec =
  (basis: Basis) =>
  (meaning: Meaning, dollars: Dollars = null): FigureSpec => ({
    meaning,
    basis,
    dollars,
  });
const [fixed, simulation] = [spec("fixedReturns"), spec("simulation")];

/** Each money figure goes out twice: in today's dollars, and as `<name>Nominal` in that
 *  year's (the builder names the year). */
const SPECS = {
  year: fixed(Y.year),
  firstYear: fixed(Y.firstYear),
  lastYear: fixed(Y.lastYear),
  retired: fixed(Y.retired),
  fixedReturnPlan: fixed(Y.fixedReturnPlan, today),
  fixedReturnPlanNominal: fixed(Y.fixedReturnPlan),
  returnRate: fixed(Y.returnRate),
  inflationRate: fixed(Y.inflationRate),
  salaryRaiseRate: fixed(Y.salaryRaiseRate),
  spendingRaiseRate: fixed(Y.spendingRaiseRate),
  gapPayIn: fixed(Y.gapPayIn, today),
  gapPayInNominal: fixed(Y.gapPayIn),
  gapFromAccounts: fixed(Y.gapFromAccounts, today),
  gapFromAccountsNominal: fixed(Y.gapFromAccounts),
  gapSaved: fixed(Y.gapSaved, today),
  gapSavedNominal: fixed(Y.gapSaved),
  gapSpendingCut: fixed(Y.gapSpendingCut, today),
  gapSpendingCutNominal: fixed(Y.gapSpendingCut),
  withdrawal: fixed(Y.withdrawal, today),
  withdrawalNominal: fixed(Y.withdrawal),
  socialSecurity: fixed(Y.socialSecurity, today),
  socialSecurityNominal: fixed(Y.socialSecurity),
  socialSecurityStarts: fixed(Y.socialSecurityStarts),
  rmd: fixed(Y.rmd, today),
  rmdNominal: fixed(Y.rmd),
  rmdStarts: fixed(Y.rmdStarts),
  rmdMet: fixed(Y.rmdMet, today),
  rmdMetNominal: fixed(Y.rmdMet),
  rmdShortfall: fixed(Y.rmdShortfall, today),
  rmdShortfallNominal: fixed(Y.rmdShortfall),
  qcd: fixed(Y.qcd, today),
  qcdNominal: fixed(Y.qcd),
  unmetNeed: fixed(Y.unmetNeed, today),
  unmetNeedNominal: fixed(Y.unmetNeed),
  unmetNeedBeforeTax: fixed(Y.unmetNeedBeforeTax, today),
  unmetNeedBeforeTaxNominal: fixed(Y.unmetNeedBeforeTax),
  unmetNonRetirement: fixed(Y.unmetNonRetirement, today),
  unmetNonRetirementNominal: fixed(Y.unmetNonRetirement),
  unmetPenaltyAvoided: fixed(Y.unmetPenaltyAvoided, today),
  unmetPenaltyAvoidedNominal: fixed(Y.unmetPenaltyAvoided),
  strategyAction: fixed(Y.strategyAction),
  median: simulation(Y.median, today),
  medianNominal: simulation(Y.median),
  bandLow: simulation(Y.bandLow, today),
  bandLowNominal: simulation(Y.bandLow),
  bandHigh: simulation(Y.bandHigh, today),
  bandHighNominal: simulation(Y.bandHigh),
  runLow: simulation(Y.runLow, today),
  runLowNominal: simulation(Y.runLow),
  runMiddle: simulation(Y.runMiddle, today),
  runMiddleNominal: simulation(Y.runMiddle),
  runHigh: simulation(Y.runHigh, today),
  runHighNominal: simulation(Y.runHigh),
  negativeReturnShare: simulation(Y.negativeReturnShare),
  returnDrawn: simulation(Y.returnDrawn),
  inflationDrawn: simulation(Y.inflationDrawn),
  spendingRaiseDrawn: simulation(Y.spendingRaiseDrawn),
};

type Name = keyof typeof SPECS;
type F = FigureBuilder<Name>;
type BaseOf<N> = N extends `${infer M}Nominal` ? M : never;
/** A money figure's today's-dollar name. */
type MoneyName = BaseOf<Name> & Name;
type Reading = YearDetailReading & { run: RunState; readAt: string };
type Views = { today: YearReading; nominal: YearReading };

/** One amount in both dollars: today's, then that year's. */
const pairOf =
  (f: F, year: number) =>
  (name: MoneyName, today: number, nominal: number): FigureId[] => [
    f.money(name, roundToCents(today)),
    f.moneyIn(`${name}Nominal`, roundToCents(nominal), year),
  ];
/** Only when it applies, as the year box shows it. */
const when = (applies: boolean, ids: () => FigureId[]) =>
  applies ? ids() : [];

const DRAWN = {
  return: "returnDrawn",
  inflation: "inflationDrawn",
  spendingRaise: "spendingRaiseDrawn",
} as const;

/** The plan's rate, in the year box's words when it has none; people's own salary raises are
 *  left out (`leavesOut` says where they are). */
function planRate(f: F, rate: YearRate): FigureId[] {
  const name = `${rate.key}Rate` as const;
  if (rate.perPerson) return [];
  if (rate.yourRate !== null) return [f.rateTenths(name, rate.yourRate)];
  const words =
    rate.key === "salaryRaise"
      ? RAISE_RATE_NOT_SET
      : RAISE_WORDS.followInflation;
  return [f.text(name, ledgr(words))];
}

function gapOf(f: F, { today: t, nominal: n }: Views): FigureId[] {
  if (!t.gap || !n.gap) return [];
  const [g, ng] = [t.gap, n.gap];
  const pair = pairOf(f, t.year);
  return [
    ...pair("gapPayIn", g.payIn, ng.payIn),
    ...when(g.fromAccounts > 0, () =>
      pair("gapFromAccounts", g.fromAccounts, ng.fromAccounts),
    ),
    ...when(g.saved > 0, () => pair("gapSaved", g.saved, ng.saved)),
    ...when(g.spendingCut > 0, () =>
      pair("gapSpendingCut", g.spendingCut, ng.spendingCut),
    ),
  ];
}

function flowsOf(f: F, { today: t, nominal: n }: Views): FigureId[] {
  if (!t.flows || !n.flows) return [];
  const [w, nw] = [t.flows, n.flows];
  const pair = pairOf(f, t.year);
  const unmet = w.unmetNeed;
  const part = (
    key: "nonRetirement" | "penaltyAvoided",
    name: "unmetNonRetirement" | "unmetPenaltyAvoided",
  ) => {
    const amount = unmet?.[key];
    const nominal = nw.unmetNeed?.[key];
    return amount != null && nominal != null && amount > 0
      ? pair(name, amount, nominal)
      : [];
  };
  return [
    ...when(w.withdrawal > 0, () =>
      pair("withdrawal", w.withdrawal, nw.withdrawal),
    ),
    ...(unmet && nw.unmetNeed
      ? [
          ...pair(
            unmet.basis === "before_tax" ? "unmetNeedBeforeTax" : "unmetNeed",
            unmet.amount,
            nw.unmetNeed.amount,
          ),
          ...part("nonRetirement", "unmetNonRetirement"),
          ...part("penaltyAvoided", "unmetPenaltyAvoided"),
        ]
      : []),
    ...when(w.socialSecurity > 0, () => [
      ...pair("socialSecurity", w.socialSecurity, nw.socialSecurity),
      f.yesNo("socialSecurityStarts", w.socialSecurityStarts),
    ]),
    ...when(w.rmd > 0, () => [
      ...pair("rmd", w.rmd, nw.rmd),
      f.yesNo("rmdStarts", w.rmdStarts),
    ]),
    ...when(w.rmdShortfall > 0, () => [
      ...pair("rmdMet", w.rmd - w.rmdShortfall, nw.rmd - nw.rmdShortfall),
      ...pair("rmdShortfall", w.rmdShortfall, nw.rmdShortfall),
    ]),
    ...when(w.qcd > 0, () => pair("qcd", w.qcd, nw.qcd)),
    ...(w.strategyAction === null
      ? []
      : [f.text("strategyAction", ledgr(w.strategyAction))]),
  ];
}

function fixedAnswer(f: F, r: Reading, views: Views): Answer {
  const { today: t, nominal: n } = views;
  return {
    basis: "fixedReturns",
    leads: r.leads === "baseline",
    figures: [
      f.year("year", t),
      f.yesNo("retired", t.retired),
      ...f.during(`at the end of ${t.year}`, () =>
        pairOf(f, t.year)(
          "fixedReturnPlan",
          t.fixedReturnPlan,
          n.fixedReturnPlan,
        ),
      ),
      ...t.rates.flatMap((rate) => planRate(f, rate)),
      ...f.during(`in ${t.year}`, () => [
        ...gapOf(f, views),
        ...flowsOf(f, views),
      ]),
    ],
  };
}

/** The Simulation's figures for this year; null when its run has none for it. */
function simulatedAnswer(f: F, r: Reading, views: Views): Answer | null {
  const { today: t, nominal: n } = views;
  if (!t.simulated || !n.simulated) return null;
  const [s, ns] = [t.simulated, n.simulated];
  const pair = pairOf(f, t.year);
  const runs = s.exampleRuns;
  const nominalRuns = ns.exampleRuns;
  return {
    basis: "simulation",
    leads: r.leads === "simulated",
    figures: [
      ...f.during(`at the end of ${t.year}`, () => [
        ...pair("median", s.median, ns.median),
        ...pair("bandLow", s.band.low, ns.band.low),
        ...pair("bandHigh", s.band.high, ns.band.high),
        ...(runs && nominalRuns
          ? [
              ...pair("runLow", runs.low, nominalRuns.low),
              ...pair("runMiddle", runs.middle, nominalRuns.middle),
              ...pair("runHigh", runs.high, nominalRuns.high),
            ]
          : []),
      ]),
      ...(s.lostMoneyShare === null
        ? []
        : [f.rate("negativeReturnShare", s.lostMoneyShare)]),
      ...t.rates.flatMap((rate) =>
        rate.simMedian === null || rate.key === "salaryRaise"
          ? []
          : [f.rateTenths(DRAWN[rate.key], rate.simMedian)],
      ),
    ],
  };
}

const where = (page: string, card: string, field?: string) => ({
  page: ledgr(page),
  card: ledgr(card),
  ...(field !== undefined && { field: ledgr(field) }),
});

/** A run that ends before this year has no figures for it. */
const noBand: Missing<LedgrText> = {
  key: "simulationYear",
  label: ledgr("Simulation"),
  status: "unavailable",
  says: ledgr(NO_BAND),
  enterOn: where(SHOWN_ON.page, SHOWN_ON.card),
};

const outOfRange: Missing<LedgrText> = {
  key: "year",
  label: ledgr(Y.year.label),
  status: "unavailable",
  says: ledgr(OUT_OF_RANGE),
  enterOn: RETIREMENT_PROFILE_CARD,
};

/** A year outside the plan, or a plan not set up: no answer, and why. */
function noneParts(r: Reading, f: F): EnvelopeParts {
  const { baseline } = r;
  if ("absent" in baseline && baseline.absent === "outOfRange") {
    if (baseline.first) f.year("firstYear", baseline.first);
    if (baseline.last) f.year("lastYear", baseline.last);
    return { asOf: r.asOf, answers: [], missing: [outOfRange], notes: r.notes };
  }
  const why = "why" in baseline ? baseline.why : null;
  return {
    asOf: null,
    answers: [],
    missing: [projectionMissing(why)],
    notes: r.notes,
  };
}

/** The year reading's envelope parts. */
function yearParts(r: Reading, f: F): EnvelopeParts {
  if (r.views === null) return noneParts(r, f);
  const answers = [
    fixedAnswer(f, r, r.views),
    simulatedAnswer(f, r, r.views),
  ].filter((a): a is Answer => a !== null);
  answers.sort((a, b) => Number(b.leads) - Number(a.leads));
  const { simulated } = r;
  const salaryByPerson = r.views.today.rates.some((rate) => rate.perPerson);
  return {
    asOf: r.asOf,
    ...(r.sentence && {
      pageSays: { template: ledgr(r.sentence), figures: [] },
    }),
    answers,
    missing: simulated.absent
      ? [simulationMissing(simulated, RUN_CARD)]
      : answers.length === 1
        ? [noBand]
        : [],
    notes: r.notes,
    leavesOut: [
      ...(salaryByPerson ? [ledgr(SALARY_BY_PERSON)] : []),
      ledgr(YEAR_BOX_ONLY),
    ],
  };
}

export const year = defineReading({
  key: "year",
  procedure: "projection.readings.getYear",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "year_detail",
    answers: `Call this for one calendar year of the retirement plan, as the Retirement page chart's year box shows it: the fixed-return plan's balance, the Simulation's median and its band "${BAND.name}", three example runs (shown while the chart's Example runs switch is on), the plan's rates beside the Simulation's median draws, the share of runs with a negative return, and that year's money flows. Every balance is retirement money only, in today's dollars and in that year's.`,
    notFor:
      "It doesn't say whether the plan is on track (retirement_verdict does) or give the plan's settings (plan_settings does).",
    input: z.strictObject({
      year: z.number().int().describe("The calendar year, e.g. 2045."),
    }),
    // The server builds the saved plan's input.
    args: ({ year }) => ({ year }),
  },
  read: (r) => ({ now: new Date(r.readAt), run: r.run }),
  envelope: yearParts,
});
