/** The plan verdict reading: the Projection's half and the Simulation's, side by side. */
import { z } from "zod/v4";
import type { RunState } from "@/lib/pure/readings/reading-state";
import type { PlanFailureReason } from "@/lib/pure/retirement/plan-outcome";
import type { PlanVerdictReading } from "@/lib/pure/retirement/plan-verdict-reading";
import {
  FAILURE_REASONS,
  RETIREMENT_MEANINGS as M,
} from "@/server/readings/meanings/retirement-projection";
import { SIMULATION_MEANINGS as S } from "@/server/readings/meanings/simulation";
import type {
  Answer,
  EnvelopeParts,
  FigureBuilder,
} from "@/server/readings/envelope";
import { defineReading } from "@/server/readings/define";
import { ledgr } from "@/server/readings/ledgr-text";
import {
  projectionMissing,
  simulationMissing,
} from "@/server/readings/envelopes/missing";

const SHOWN_ON = { page: "Retirement", card: "Portfolio Survival" };

const SPECS = {
  holds: { meaning: M.holds, basis: "fixedReturns" },
  fixedFailureYear: { meaning: M.failureYear, basis: "fixedReturns" },
  fixedFailureReason: { meaning: M.failureReason, basis: "fixedReturns" },
  successRate: { meaning: S.successRate, basis: "simulation" },
  meetsBar: { meaning: S.meetsBar, basis: "simulation" },
  bar: { meaning: S.bar, basis: "simulation" },
  simulatedFailureYear: { meaning: S.failureYear, basis: "simulation" },
  simulatedFailureReason: { meaning: S.failureReason, basis: "simulation" },
} as const;

type F = FigureBuilder<keyof typeof SPECS>;
const reasonText = (reason: PlanFailureReason) =>
  ledgr(FAILURE_REASONS[reason]);
type Reading = PlanVerdictReading & { run: RunState; readAt: string };

function fixedAnswer(f: F, r: Reading): Answer | null {
  const { baseline } = r;
  if ("absent" in baseline) return null;
  const { failure } = baseline;
  return {
    basis: "fixedReturns",
    leads: r.leads === "baseline",
    figures: [
      f.yesNo("holds", baseline.holds),
      ...(failure
        ? [
            f.year("fixedFailureYear", failure),
            f.text("fixedFailureReason", reasonText(failure.reason)),
          ]
        : []),
    ],
  };
}

function simulatedAnswer(f: F, r: Reading): Answer | null {
  const { simulated } = r;
  if ("absent" in simulated) return null;
  const { failure } = simulated;
  return {
    basis: "simulation",
    leads: r.leads === "simulated",
    figures: [
      f.success("successRate", simulated.successRate),
      f.yesNo("meetsBar", simulated.meetsBar),
      f.rate("bar", simulated.bar),
      ...(failure ? [f.year("simulatedFailureYear", failure)] : []),
      ...(failure?.reason
        ? [f.text("simulatedFailureReason", reasonText(failure.reason))]
        : []),
    ],
  };
}

/** The plan verdict reading's envelope parts. */
function planVerdictParts(r: Reading, f: F): EnvelopeParts {
  const answers = [fixedAnswer(f, r), simulatedAnswer(f, r)].filter(
    (a): a is Answer => a !== null,
  );
  answers.sort((a, b) => Number(b.leads) - Number(a.leads));
  const { baseline, simulated } = r;
  return {
    asOf: r.today,
    pageSays: { template: ledgr(r.sentence), figures: [] },
    answers,
    // With no Projection set up, there's no plan for the Simulation to run.
    missing:
      "absent" in baseline
        ? [projectionMissing(baseline.why)]
        : simulated.absent
          ? [simulationMissing(simulated, SHOWN_ON.card)]
          : [],
    notes: r.notes,
  };
}

export const planVerdict = defineReading({
  key: "planVerdict",
  procedure: "projection.readings.getPlanVerdict",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "retirement_verdict",
    answers:
      "Call this first for whether the retirement plan is on track: Ledgr's verdict for today's saved plan. The plan is on track only when the Projection holds and the Simulation clears Ledgr's bar; neither half alone makes it so.",
    notFor: "It doesn't give Coast FIRE: coast_fire does.",
    input: z.strictObject({}),
    // No input: the server builds the saved plan's.
    args: () => undefined,
  },
  read: (r) => ({ now: new Date(r.readAt), run: r.run }),
  envelope: planVerdictParts,
});
