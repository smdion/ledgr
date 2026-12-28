/** The stress test reading: Projection Health's table of the plan's own run and each stress
 *  row's, at fixed returns. */
import { z } from "zod/v4";
import type { StressTestReading } from "@/lib/pure/simulation/stress-test-reading";
import { defineReading } from "@/server/readings/define";
import type {
  EnvelopeParts,
  FigureBuilder,
  FigureId,
  FigureSpec,
} from "@/server/readings/envelope";
import { projectionMissing } from "@/server/readings/envelopes/missing";
import { ledgr } from "@/server/readings/ledgr-text";
import { STRESS_TEST_MEANINGS as M } from "@/server/readings/meanings/stress-test";

const fixed = { basis: "fixedReturns" } as const;
const SPECS = {
  growthLow: { meaning: M.growthLow, ...fixed },
  growthHigh: { meaning: M.growthHigh, ...fixed },
  firstYearRate: { meaning: M.firstYearRate, ...fixed },
  nestEgg: {
    meaning: M.nestEgg,
    ...fixed,
    dollars: { today: true },
    period: "at retirement",
  },
} satisfies Record<string, FigureSpec>;
type F = FigureBuilder<keyof typeof SPECS>;
type Run = Extract<StressTestReading, { leads: "baseline" }>;

/** Each row's figures, in the table's order; a figure the run doesn't have is left out. */
function figuresOf(r: Run, f: F): FigureId[] {
  return r.rows.flatMap((row) => {
    const extra = { row: ledgr(row.label) };
    return [
      ...(row.growth
        ? [
            f.rateTenths("growthLow", row.growth.low, extra),
            f.rateTenths("growthHigh", row.growth.high, extra),
          ]
        : []),
      ...(row.firstYearRate === null
        ? []
        : [f.rateTenths("firstYearRate", row.firstYearRate, extra)]),
      ...(row.nestEggToday === null
        ? []
        : [f.money("nestEgg", row.nestEggToday, extra)]),
    ];
  });
}

function stressTestParts(r: StressTestReading, f: F): EnvelopeParts {
  const leavesOut = [
    ledgr(
      "Each run's year-by-year balances and its Simulation: only each row's growth rate range, first-year rate and nest egg are sent.",
    ),
  ];
  if (r.leads === "none")
    return {
      asOf: null,
      answers: [],
      missing: [projectionMissing(r.verdict.why)],
      notes: r.notes,
      leavesOut,
    };
  return {
    asOf: null,
    // The note quotes no name or amount: it is Ledgr's own.
    pageSays: { template: ledgr(r.sentence), figures: [] },
    answers: [{ basis: "fixedReturns", leads: true, figures: figuresOf(r, f) }],
    // The envelope sends each note as untrusted: a setup note can quote an account type.
    notes: r.notes,
    leavesOut,
  };
}

export const stressTest = defineReading({
  key: "stressTest",
  procedure: "projection.readings.getStressTest",
  shownOn: { page: "Retirement", card: "Projection Health" },
  figures: SPECS,
  tool: {
    name: "stress_test",
    answers:
      "Call this for Projection Health's stress test: the plan's nest egg at retirement in today's dollars and its first-year rate as the plan runs, and again with every growth rate moved down (Weak markets) and up (Strong markets), with each row's lowest and highest growth rate. Each figure's `row` names its run.",
    notFor:
      "It doesn't judge the plan or run the Simulation: retirement_verdict does. The plan's own nest egg with its year is nest_egg's.",
    input: z.strictObject({}),
    // No input: the server reads the active profiles.
    args: () => undefined,
  },
  read: () => ({ now: new Date(0) }),
  envelope: stressTestParts,
});
