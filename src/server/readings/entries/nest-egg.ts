/** The nest egg reading: the nest egg at retirement and the end balance, the Simulation's median
 *  and middle half leading once a run has them, the fixed-return plan's figure beside them. */
import { z } from "zod/v4";
import type { RunState } from "@/lib/pure/readings/reading-state";
import type { NestEggReading } from "@/lib/pure/retirement/nest-egg-reading";
import { NEST_EGG_MEANINGS as N } from "@/server/readings/meanings/nest-egg";
import type {
  Answer,
  EnvelopeParts,
  FigureBuilder,
  FigureSpec,
} from "@/server/readings/envelope";
import { defineReading } from "@/server/readings/define";
import {
  projectionMissing,
  simulationMissing,
} from "@/server/readings/envelopes/missing";

const SHOWN_ON = { page: "Retirement", card: "Nest Egg at Retirement" };
const END_CARD = { page: "Retirement", card: "End Balance" };
const PEAK_CARD = { page: "Retirement", card: "Peak Balance" };
/** The Retirement page card whose Run button runs the Simulation. */
const RUN_CARD = "Investment Survival";

const today = { today: true } as const;
const fixed = { basis: "fixedReturns" } as const;
/** A point's year comes from the retirement or end age: every answer is at it. */
const setting = { basis: "setting" } as const;
const simulated = { basis: "simulation", dollars: today } as const;
/** One point's five money figures; the End Balance's name their own card. */
const pointSpecs = (
  m: typeof N.nestEgg,
  period: string,
  shownOn?: { page: string; card: string },
) => {
  const at = { period, ...(shownOn && { shownOn }) };
  return {
    fixed: { meaning: m.fixed, ...fixed, dollars: today, ...at },
    fixedNominal: { meaning: m.fixedNominal, ...fixed, ...at },
    median: { meaning: m.median, ...simulated, ...at },
    low: { meaning: m.low, ...simulated, ...at },
    high: { meaning: m.high, ...simulated, ...at },
  };
};
const [egg, end] = [
  pointSpecs(N.nestEgg, "at retirement"),
  pointSpecs(N.endBalance, "at the plan's end", END_CARD),
];
const SPECS = {
  nestEggYear: { meaning: N.nestEggYear, ...setting },
  nestEgg: egg.fixed,
  nestEggNominal: egg.fixedNominal,
  nestEggMedian: egg.median,
  nestEggLow: egg.low,
  nestEggHigh: egg.high,
  endYear: { meaning: N.endYear, ...setting, shownOn: END_CARD },
  endBalance: end.fixed,
  endBalanceNominal: end.fixedNominal,
  endBalanceMedian: end.median,
  endBalanceLow: end.low,
  endBalanceHigh: end.high,
  peakYear: { meaning: N.peakYear, ...setting, shownOn: PEAK_CARD },
  peakBalance: {
    meaning: N.peak,
    ...fixed,
    dollars: today,
    period: "at its peak",
    shownOn: PEAK_CARD,
  },
  peakBalanceNominal: {
    meaning: N.peakNominal,
    ...fixed,
    period: "at its peak",
    shownOn: PEAK_CARD,
  },
} satisfies Record<string, FigureSpec>;

type F = FigureBuilder<keyof typeof SPECS>;
type Reading = NestEggReading & { run: RunState; readAt: string };
type Point = NonNullable<Reading["atRetirement"]>;

/** Each point's figure names. */
const NAMES = {
  nestEgg: {
    year: "nestEggYear",
    today: "nestEgg",
    nominal: "nestEggNominal",
    median: "nestEggMedian",
    low: "nestEggLow",
    high: "nestEggHigh",
  },
  endBalance: {
    year: "endYear",
    today: "endBalance",
    nominal: "endBalanceNominal",
    median: "endBalanceMedian",
    low: "endBalanceLow",
    high: "endBalanceHigh",
  },
} as const satisfies Record<string, Record<string, keyof typeof SPECS>>;
type Names = (typeof NAMES)[keyof typeof NAMES];

/** The point's year, sent outside both answers since both are at it, then its fixed figures. */
function fixedFigures(f: F, point: Point, names: Names) {
  const { baseline } = point;
  f.year(names.year, point.when);
  return [
    ...(baseline
      ? [
          f.money(names.today, baseline.today),
          f.moneyIn(names.nominal, baseline.nominal, point.year),
        ]
      : []),
  ];
}

/** The Peak Balance at fixed returns: today's year sent with it, the nominal one in its dollars. */
function peakFigures(f: F, peak: NonNullable<Reading["peak"]>) {
  f.year("peakYear", peak.today.when);
  return [
    f.money("peakBalance", peak.today.balance),
    f.moneyIn("peakBalanceNominal", peak.nominal.balance, peak.nominal.year),
  ];
}

function simulatedFigures(f: F, point: Point, names: Names) {
  const range = point.simulated?.today;
  if (!range) return [];
  return [
    f.money(names.median, range.median),
    f.money(names.low, range.low),
    f.money(names.high, range.high),
  ];
}

/** The nest egg reading's envelope parts, the reading's lead first. */
function nestEggParts(r: Reading, f: F): EnvelopeParts {
  if (!r.atRetirement)
    return {
      asOf: r.today,
      answers: [],
      missing: [projectionMissing(r.baseline.why)],
      notes: r.notes,
    };
  const { atRetirement, atEnd, simulated: run } = r;
  const leads = r.leads === "simulated";
  const answers: Answer[] = [
    {
      basis: "fixedReturns",
      leads: !leads,
      figures: [
        ...fixedFigures(f, atRetirement, NAMES.nestEgg),
        ...fixedFigures(f, atEnd, NAMES.endBalance),
        ...peakFigures(f, r.peak),
      ],
    },
  ];
  const ranges = [
    ...simulatedFigures(f, atRetirement, NAMES.nestEgg),
    ...simulatedFigures(f, atEnd, NAMES.endBalance),
  ];
  if (ranges.length > 0)
    answers.unshift({ basis: "simulation", leads, figures: ranges });
  return {
    asOf: r.today,
    answers,
    missing: run.absent ? [simulationMissing(run, RUN_CARD)] : [],
    notes: r.notes,
  };
}

export const nestEgg = defineReading({
  key: "nestEgg",
  procedure: "projection.readings.getNestEgg",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "nest_egg",
    answers:
      "Call this for the nest egg at retirement, the end balance or the peak balance of today's saved plan, as the Retirement page shows them; the Dashboard shows the nest egg at retirement too. Once the Simulation has run, its median and middle-half range lead for the first two; the fixed-return plan's figure follows. The peak balance is the fixed-return plan's alone. Name each by its label and never merge them.",
    notFor:
      "None of the three says whether the plan is on track: retirement_verdict does.",
    input: z.strictObject({}),
    // No input: the server builds the saved plan's.
    args: () => undefined,
  },
  read: (r) => ({ now: new Date(r.readAt), run: r.run }),
  envelope: nestEggParts,
});
