/** The plan settings reading: the settings the fixed-return plan and the Simulation run on, and
 *  the three fixed-return figures they explain. Settings, so neither answer leads. */
import { z } from "zod/v4";
import type { PlanSettingsReading } from "@/lib/pure/retirement/plan-settings-reading";
import {
  PLAN_SETTINGS_MEANINGS as M,
  simulationCentreLabel,
  spendingRuleText,
} from "@/server/readings/meanings/plan-settings";
import { filingStatusLabel } from "@/lib/config/display-labels";
import { RAISE_WORDS } from "@/lib/config/display-labels/retirement-projection";
import { WORST_RUNS } from "@/lib/config/display-labels/simulation-runs";
import type {
  Answer,
  EnvelopeParts,
  FigureBuilder,
  FigureId,
  FigureSpec,
} from "@/server/readings/envelope";
import { defineReading } from "@/server/readings/define";
import { ledgr } from "@/server/readings/ledgr-text";
import {
  projectionMissing,
  simulationMissing,
} from "@/server/readings/envelopes/missing";
import { LABEL_LIMIT, untrusted } from "@/server/tools/privacy";

const SHOWN_ON = { page: "Retirement", card: "Simulation Assumptions" };
const PROJECTION = { page: "Retirement", card: "Retirement Projection" };
const RETURN_TABLE = { page: "Settings", card: "Growth rate" };
const RECOMMENDATIONS = { page: "Recommendations", card: "What to Do" };
/** The Retirement page card whose Run button runs the Simulation. */
const RUN_CARD = "Portfolio Survival";

const fixed = (
  meaning: FigureSpec["meaning"],
  extra: Partial<FigureSpec> = {},
): FigureSpec => ({
  meaning,
  basis: "fixedReturns",
  shownOn: PROJECTION,
  ...extra,
});
const simulated = (
  meaning: FigureSpec["meaning"],
  extra: Partial<FigureSpec> = {},
): FigureSpec => ({
  meaning,
  basis: "simulation",
  ...extra,
});

const SPECS = {
  withdrawalsStart: fixed(M.withdrawalsStart),
  retirementYear: fixed(M.retirementYear),
  salaryRaise: fixed(M.salaryRaise),
  inflation: fixed(M.inflation),
  spendingRaise: fixed(M.spendingRaise),
  returnNow: fixed(M.returnNow),
  returnInRetirement: fixed(M.returnAfterStart),
  returnTableRow: fixed(M.returnTableRow, { shownOn: RETURN_TABLE }),
  firstYearRate: fixed(M.firstYearRate, {
    shownOn: { page: "Retirement", card: "Projection Health" },
  }),
  strategy: fixed(M.strategy),
  spendingRule: fixed(M.spendingRule),
  strategyRate: fixed(M.strategyRate),
  strategyNumber: fixed(M.strategyNumber),
  strategySwitch: fixed(M.strategySwitch),
  filingStatus: fixed(M.filingStatus),
  filingStatusQss: fixed(M.filingStatusQss),
  runsOut: fixed(M.runsOutYear),
  accountEmptied: fixed(M.accountEmptied),
  budgetYearOne: fixed(M.retirementBudgetYear1, {
    dollars: { today: true },
    period: { every: "year", said: "a year at the start of retirement" },
  }),
  budgetYearOneNominal: fixed(M.retirementBudgetYear1Nominal, {
    period: { every: "year", said: "a year at the start of retirement" },
  }),
  glidePath: simulated(M.glidePath),
  simulationCentre: simulated(M.simulationCentre),
  mixWeight: simulated(M.mixWeight),
  blendedReturn: simulated(M.blendedReturn),
  blendedVolatility: simulated(M.blendedVolatility),
  simulationInflation: simulated(M.simulationInflation),
  inflationSpread: simulated(M.inflationSpread),
  budgetBuyingPower: simulated(M.budgetBuyingPower, {
    shownOn: RECOMMENDATIONS,
  }),
  budgetBuyingPowerYear: simulated(M.budgetBuyingPowerYear, {
    shownOn: RECOMMENDATIONS,
  }),
  deepestCut: simulated(M.deepestCut, { shownOn: RECOMMENDATIONS }),
} satisfies Record<string, FigureSpec>;

type F = FigureBuilder<keyof typeof SPECS>;
type Reading = PlanSettingsReading & { readAt: string };
type Fixed = NonNullable<Reading["fixed"]>;

/** The withdrawal strategy, its spending rule and each of its settings, named by its row. */
function strategyFigures(f: F, { strategy }: Fixed): FigureId[] {
  return [
    f.text("strategy", ledgr(strategy.label)),
    f.text("spendingRule", ledgr(spendingRuleText(strategy.rule))),
    ...strategy.params.map(({ label, type, whole, value }) => {
      const row = { row: ledgr(label) };
      if (typeof value === "boolean")
        return f.yesNo("strategySwitch", value, row);
      if (type === "percent") return f.rateTenths("strategyRate", value, row);
      return whole
        ? f.count("strategyNumber", value, row)
        : f.multiplier("strategyNumber", value, row);
    }),
  ];
}

/** The figures only the fixed-return plan's settings explain: when Retirement money runs out,
 *  each account emptied, the first retirement year's budget. */
function outcomeFigures(f: F, x: Fixed): FigureId[] {
  const budget = x.budgetYearOne;
  return [
    ...(x.runsOut ? [f.year("runsOut", x.runsOut)] : []),
    ...x.accountsEmptied.map((a) =>
      f.year("accountEmptied", a.when, ledgr(a.account)),
    ),
    ...(budget
      ? [
          f.money("budgetYearOne", budget.today),
          f.moneyIn("budgetYearOneNominal", budget.nominal, budget.year),
        ]
      : []),
  ];
}

function fixedAnswer(f: F, x: Fixed): Answer {
  const status = x.filingStatus;
  const raise = x.spendingRaise;
  return {
    basis: "fixedReturns",
    leads: false,
    figures: [
      f.year("withdrawalsStart", x.withdrawalsStart),
      ...x.people.flatMap((p) =>
        f.within("person", untrusted(p.name, LABEL_LIMIT), () => [
          f.year("retirementYear", p.retires),
          p.salaryRaise === null
            ? f.text("salaryRaise", ledgr(RAISE_WORDS.followsInflation))
            : f.rateTenths("salaryRaise", p.salaryRaise),
        ]),
      ),
      f.rateTenths("inflation", x.inflation),
      raise === "inflation"
        ? f.text("spendingRaise", ledgr(RAISE_WORDS.followsInflation))
        : f.rateTenths("spendingRaise", raise),
      ...(x.returnNow === null ? [] : [f.rateTenths("returnNow", x.returnNow)]),
      ...(x.returnInRetirement === null
        ? []
        : [f.rateTenths("returnInRetirement", x.returnInRetirement)]),
      ...x.returnTable.map((r) =>
        f.rateHundredths("returnTableRow", r.rate, {
          row: ledgr(`Age ${r.age}`),
        }),
      ),
      ...(x.firstYearRate === null
        ? []
        : [f.rateTenths("firstYearRate", x.firstYearRate)]),
      ...strategyFigures(f, x),
      ...(status
        ? [
            f.text(
              status === "QSS" ? "filingStatusQss" : "filingStatus",
              ledgr(filingStatusLabel(status)),
            ),
          ]
        : []),
      ...outcomeFigures(f, x),
    ],
  };
}

/** The budget's buying power in the plan's last year and, under a raise strategy, the deepest
 *  cut once the Simulation has run and a run spends. */
function budgetFigures(f: F, s: NonNullable<Reading["simulation"]>) {
  const power = s.budgetBuyingPower;
  const cut = s.cuts && s.cuts !== "notRun" ? s.cuts.deepest : null;
  return [
    ...(power
      ? [
          f.rate("budgetBuyingPower", power.share),
          f.year("budgetBuyingPowerYear", power.to),
        ]
      : []),
    ...(cut === null ? [] : [f.rate("deepestCut", cut)]),
  ];
}

function simulationAnswer(f: F, s: NonNullable<Reading["simulation"]>): Answer {
  return {
    basis: "simulation",
    leads: false,
    figures: [
      f.text("glidePath", ledgr(s.glidePathLabel)),
      f.text("simulationCentre", ledgr(simulationCentreLabel(s))),
      ...s.mix.map((c) =>
        f.rate("mixWeight", c.weight, { row: untrusted(c.name, LABEL_LIMIT) }),
      ),
      f.rateTenths("blendedReturn", s.blendedReturn),
      f.rateTenths("blendedVolatility", s.blendedVolatility),
      f.rateTenths("simulationInflation", s.inflation),
      f.rateTenths("inflationSpread", s.inflationSpread),
      ...budgetFigures(f, s),
    ],
  };
}

/** The plan settings reading's envelope parts: the fixed-return plan's answer, then the
 *  Simulation's. */
function planSettingsParts(r: Reading, f: F): EnvelopeParts {
  const answers = [
    ...(r.fixed ? [fixedAnswer(f, r.fixed)] : []),
    ...(r.simulation ? [simulationAnswer(f, r.simulation)] : []),
  ];
  return {
    asOf: r.today,
    answers,
    missing: [
      ...(r.fixed ? [] : [projectionMissing(r.why)]),
      ...(r.simulationAbsent
        ? [simulationMissing(r.simulationAbsent, RUN_CARD)]
        : []),
      ...(r.simulation?.cuts === "notRun"
        ? [
            {
              ...simulationMissing({ absent: "notRun" }, RUN_CARD),
              key: "deepestCut",
              label: ledgr(M.deepestCut.label),
            },
          ]
        : []),
    ],
    notes: r.notes,
  };
}

export const planSettings = defineReading({
  key: "planSettings",
  procedure: "projection.readings.getPlanSettings",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "plan_settings",
    answers: `Call this for the settings today's saved plan runs on: when withdrawals start and each person retires, salary raises, inflation, the spending raise, the return rates and growth rate table, the withdrawal strategy and its settings, the filing status, and the Simulation's preset, what its returns centre on, mix, blended return, volatility and inflation spread. It has what the Retirement budget buys in the plan's last year. Under a strategy that raises spending each year, it also has how far spending fell below the budget in ${WORST_RUNS}. It also has the year Retirement money runs out at fixed returns, each account emptied, and the first retirement year's Retirement budget. Its notes are the warnings the Retirement page shows for the plan.`,
    notFor:
      "It says nothing about whether the plan is on track (retirement_verdict does) or the nest egg (nest_egg does).",
    input: z.strictObject({}),
    // No input: the server builds the saved plan's.
    args: () => undefined,
  },
  read: (r) => ({ now: new Date(r.readAt) }),
  envelope: planSettingsParts,
});
