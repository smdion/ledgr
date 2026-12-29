/** The what-if reading's envelope: the saved plan and the what-if, figure by figure, at fixed
 *  returns; the saved plan's Simulation beside them; what a what-if leaves out. */
import {
  WHAT_IF_KEEPS_CHANGES_BY_YEAR,
  WHAT_IF_NO_SIMULATION,
  WHAT_IF_NOT_YOUR_PLAN,
  WHAT_IF_REFUSALS,
  WHAT_IF_SHOWN_ON,
  WHAT_IF_SIDES,
  WHAT_IF_SIZED_FROM_BALANCE,
  WHAT_IF_TYPED_SPENDING,
  retireYearsChange,
  retirementSpendingChange,
} from "@/lib/config/display-labels/what-if";
import type { WhatIfReading } from "@/lib/pure/retirement/what-if";
import type { WhatIf } from "@/lib/pure/retirement/what-if.schema";
import type { RunState } from "@/lib/pure/readings/reading-state";
import type { WhatIfRefusal } from "@/lib/config/what-if-levers";
import { WHAT_IF_MEANINGS as M } from "@/server/readings/meanings/what-if";
import { SIMULATION_MEANINGS as S } from "@/server/readings/meanings/simulation";
import {
  envelopeOf,
  type Answer,
  type FigureBuilder,
  type FigureSpec,
} from "@/server/readings/envelope";
import { ledgr } from "@/server/readings/ledgr-text";
import {
  RETIREMENT_PROFILE_CARD,
  simulationMissing,
} from "@/server/readings/envelopes/missing";

const SAVED_CARD = { page: "Retirement", card: "Investment Survival" };
const NEST_EGG_CARD = { page: "Retirement", card: "Nest Egg at Retirement" };
const END_CARD = { page: "Retirement", card: "End Balance" };
const today = { today: true } as const;
const fixed = { basis: "fixedReturns" } as const;

/** One side's five figures: its scope, and its cards (the what-if's: the chat's answer). */
const sideSpecs = (scope: string, own?: typeof WHAT_IF_SHOWN_ON) => {
  const on = (card: typeof SAVED_CARD) => ({ shownOn: own ?? card });
  return {
    holds: { meaning: M.holds, ...fixed, scope, ...on(SAVED_CARD) },
    failureYear: { meaning: M.failureYear, ...fixed, scope, ...on(SAVED_CARD) },
    retirementYear: {
      meaning: M.retirementYear,
      basis: "setting",
      scope,
      ...on(NEST_EGG_CARD),
    },
    nestEgg: {
      meaning: M.nestEgg,
      ...fixed,
      dollars: today,
      period: "at retirement",
      scope,
      ...on(NEST_EGG_CARD),
    },
    endBalance: {
      meaning: M.endBalance,
      ...fixed,
      dollars: today,
      period: "at the plan's end",
      scope,
      ...on(END_CARD),
    },
  } satisfies Record<string, FigureSpec>;
};

const savedSpecs = sideSpecs(WHAT_IF_SIDES.saved);
const scenarioSpecs = sideSpecs(WHAT_IF_SIDES.scenario, WHAT_IF_SHOWN_ON);
const saved = { scope: WHAT_IF_SIDES.saved };
const SPECS = {
  change: { meaning: M.change, basis: "general", shownOn: WHAT_IF_SHOWN_ON },
  savedHolds: savedSpecs.holds,
  savedFailureYear: savedSpecs.failureYear,
  savedRetirementYear: savedSpecs.retirementYear,
  savedNestEgg: savedSpecs.nestEgg,
  savedEndBalance: savedSpecs.endBalance,
  whatIfHolds: scenarioSpecs.holds,
  whatIfFailureYear: scenarioSpecs.failureYear,
  whatIfRetirementYear: scenarioSpecs.retirementYear,
  whatIfNestEgg: scenarioSpecs.nestEgg,
  whatIfEndBalance: scenarioSpecs.endBalance,
  savedSuccessRate: { meaning: S.successRate, basis: "simulation", ...saved },
} satisfies Record<string, FigureSpec>;

type F = FigureBuilder<keyof typeof SPECS>;
type Side = WhatIfReading["saved"];
type Served = { readAt: string; run: RunState };
type Refused = { whatIf: WhatIf; refused: WhatIfRefusal } & Served;
type Ran = WhatIfReading & { refused: null } & Served;

/** The lever's change in words. */
const changeOf = (whatIf: WhatIf) =>
  ledgr(
    whatIf.lever === "retireYears"
      ? retireYearsChange(whatIf.years)
      : retirementSpendingChange(whatIf.monthly),
  );

/** Each side's figure names. */
const NAMES = {
  saved: {
    holds: "savedHolds",
    failureYear: "savedFailureYear",
    retirementYear: "savedRetirementYear",
    nestEgg: "savedNestEgg",
    endBalance: "savedEndBalance",
  },
  scenario: {
    holds: "whatIfHolds",
    failureYear: "whatIfFailureYear",
    retirementYear: "whatIfRetirementYear",
    nestEgg: "whatIfNestEgg",
    endBalance: "whatIfEndBalance",
  },
} as const satisfies Record<string, Record<string, keyof typeof SPECS>>;

/** One side's figures at fixed returns, named for that side. */
function sideFigures(
  f: F,
  side: Side,
  names: (typeof NAMES)[keyof typeof NAMES],
) {
  if (!side) return [];
  const { failure, atRetirement, atEnd } = side;
  return [
    f.yesNo(names.holds, side.holds),
    ...(failure ? [f.year(names.failureYear, failure)] : []),
    f.year(names.retirementYear, atRetirement.when),
    ...(atRetirement.fixed
      ? [f.money(names.nestEgg, atRetirement.fixed.today)]
      : []),
    ...(atEnd.fixed ? [f.money(names.endBalance, atEnd.fixed.today)] : []),
  ];
}

/** The saved plan's Simulation answer, beside the fixed-return comparison. */
function savedSimulation(f: F, r: Ran): Answer[] {
  const run = r.savedSimulation;
  if (run.absent !== undefined) return [];
  return [
    {
      basis: "simulation",
      leads: false,
      figures: [f.success("savedSuccessRate", run.successRate)],
    },
  ];
}

function ranParts(r: Ran, f: F) {
  const change = f.text("change", changeOf(r.whatIf));
  const spending = r.whatIf.lever === "retirementSpending";
  const { sizedFromBalance, typedSpending } = r.spendingReach;
  const reachNotes = [
    ...(sizedFromBalance ? [ledgr(WHAT_IF_SIZED_FROM_BALANCE)] : []),
    ...(typedSpending ? [ledgr(WHAT_IF_TYPED_SPENDING)] : []),
  ];
  const savedRun = r.savedSimulation;
  return {
    asOf: r.today,
    answers: [
      {
        basis: "fixedReturns" as const,
        leads: true,
        figures: [
          change,
          ...sideFigures(f, r.saved, NAMES.saved),
          ...sideFigures(f, r.scenario, NAMES.scenario),
        ],
      },
      ...savedSimulation(f, r),
    ],
    missing: [
      {
        key: "whatIfSimulation",
        label: ledgr(S.successRate.label),
        status: "unavailable" as const,
        says: ledgr(WHAT_IF_NO_SIMULATION),
        enterOn: RETIREMENT_PROFILE_CARD,
      },
      ...(savedRun.absent === undefined
        ? []
        : [simulationMissing(savedRun, SAVED_CARD.card)]),
    ],
    notes: r.notes,
    leavesOut: [
      ledgr(WHAT_IF_NOT_YOUR_PLAN),
      ...(spending ? reachNotes : [ledgr(WHAT_IF_KEEPS_CHANGES_BY_YEAR)]),
    ],
  };
}

function refusedParts(r: Refused, f: F) {
  const change = f.text("change", changeOf(r.whatIf));
  return {
    asOf: null,
    answers: [{ basis: "general" as const, leads: true, figures: [change] }],
    missing: [
      {
        key: "whatIf",
        label: ledgr(M.change.label),
        status: "unavailable" as const,
        says: ledgr(WHAT_IF_REFUSALS[r.refused]),
        enterOn: RETIREMENT_PROFILE_CARD,
      },
    ],
    leavesOut: [ledgr(WHAT_IF_NOT_YOUR_PLAN)],
  };
}

/** The what-if reading's envelope, or the refusal's. */
export function whatIfEnvelope(r: Ran | Refused) {
  return envelopeOf(
    "whatIf",
    SPECS,
    { shownOn: SAVED_CARD, now: new Date(r.readAt), run: r.run },
    (f) => (r.refused === null ? ranParts(r, f) : refusedParts(r, f)),
  );
}
