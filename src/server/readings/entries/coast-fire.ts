/** The Coast FIRE reading: both answers side by side, and the page's sentence. */
import { z } from "zod/v4";
import {
  RETIRED_PLAN_FAILS,
  RETIRED_PLAN_HOLDS,
} from "@/lib/config/display-labels/retirement-projection";
import { COAST_FIRE_SENTENCES } from "@/lib/config/display-labels/coast-fire-sentences";
import type { Dollars, RunState } from "@/lib/pure/readings/reading-state";
import type { CoastFireReading } from "@/lib/pure/retirement/coast-fire-reading";
import type { PlanYear } from "@/lib/utils/plan-year";
import { COAST_MEANINGS as C } from "@/server/readings/meanings/coast-fire";
import { SIMULATION_MEANINGS as S } from "@/server/readings/meanings/simulation";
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
import { ledgr } from "@/server/readings/ledgr-text";
import type { Missing } from "@/lib/pure/readings/reading-state";
import type { LedgrText } from "@/server/readings/ledgr-text";
import {
  noSpendingYearMissing,
  projectionMissing,
  simulationMissing,
} from "@/server/readings/envelopes/missing";

const SHOWN_ON = { page: "Retirement", card: "Coast FIRE" };

const today = { today: true } as const;
const spec =
  (basis: Basis) =>
  (meaning: Meaning, dollars: Dollars = null, period?: string): FigureSpec => ({
    meaning,
    basis,
    dollars,
    period,
  });
const [fixed, simulation] = [spec("fixedReturns"), spec("simulation")];
const SPECS = {
  fixedStopYear: fixed(C.stopYear),
  fixedToday: fixed(C.todayYear),
  sustainableWithdrawal: fixed(
    C.sustainableWithdrawal,
    today,
    "in the first retirement year",
  ),
  spendingAtRetirement: fixed(
    C.spending,
    today,
    "in the first retirement year",
  ),
  retirementBalanceAtEnd: fixed(C.balanceAtEnd, today, "at the plan's end"),
  simulatedStopYear: simulation(C.stopYear),
  simulatedToday: simulation(C.todayYear),
  successRate: simulation(C.successRate),
  stopNowSuccessRate: simulation(C.stopNowSuccessRate),
  bar: simulation(S.bar),
  stopTodayShortRate: simulation(C.stopTodayShortRate),
  stopTodayShortfall: simulation(
    C.stopTodayShortfall,
    today,
    "in total before age 59½",
  ),
};

type F = FigureBuilder<keyof typeof SPECS>;
type Reading = CoastFireReading & { run: RunState; readAt: string };
type OwnAnswer = CoastFireReading["baselineAnswer"];

/** The card's words for an answer with no year to stop in. */
const NO_YEAR = {
  retiredPlanHolds: RETIRED_PLAN_HOLDS,
  retiredPlanFails: RETIRED_PLAN_FAILS,
  unreachable: COAST_FIRE_SENTENCES.needsContributions,
};

/** One run's own answer: its year figure (today: the plan's first year), or the card's words. */
function ownAnswer(
  f: F,
  own: OwnAnswer,
  plan: PlanYear | null,
  run: "fixed" | "simulated",
): { figures: FigureId[]; verdict?: string } {
  if (own === null) return { figures: [] };
  if (own === "today")
    return { figures: plan ? [f.year(`${run}Today`, plan)] : [] };
  if (typeof own === "string") return { figures: [], verdict: NO_YEAR[own] };
  return { figures: [f.year(`${run}StopYear`, own)] };
}

function answer(
  basis: Basis,
  leads: boolean,
  own: { figures: FigureId[]; verdict?: string },
  rest: FigureId[],
): Answer {
  return {
    basis,
    leads,
    ...(own.verdict !== undefined && { verdict: ledgr(own.verdict) }),
    figures: [...own.figures, ...rest],
  };
}

function fixedAnswer(f: F, r: Reading): Answer | null {
  const { baseline } = r;
  if ("absent" in baseline) return null;
  const own = ownAnswer(f, r.baselineAnswer, r.today, "fixed");
  // Not reachable: no run stops contributions, so there are no figures to give. With no
  // year of withdrawals, the withdrawal and spending are Missing, never a reference figure.
  const figures =
    baseline.status === "unreachable" && !baseline.retired
      ? []
      : [
          ...(baseline.spendingYear
            ? [
                f.money(
                  "sustainableWithdrawal",
                  baseline.sustainableWithdrawalToday,
                ),
                f.money(
                  "spendingAtRetirement",
                  baseline.projectedExpensesAtRetirementToday,
                ),
              ]
            : []),
          f.money("retirementBalanceAtEnd", baseline.endRetirementBalanceToday),
        ];
  return answer("fixedReturns", r.leads === "baseline", own, figures);
}

function simulatedAnswer(f: F, r: Reading): Answer | null {
  const { simulated } = r;
  if ("absent" in simulated) return null;
  const own = ownAnswer(f, r.simulatedAnswer, r.today, "simulated");
  const { retired, status } = simulated;
  const gap = r.stopTodayGap;
  // A stop year's rate exists only when the run found one; retired, nothing is left to stop.
  const figures = [
    ...(!retired && status !== "unreachable"
      ? [f.success("successRate", simulated.successRate)]
      : []),
    ...(retired
      ? []
      : [f.success("stopNowSuccessRate", simulated.stopNowSuccessRate)]),
    f.rate("bar", simulated.confidenceThreshold),
    ...(gap && !retired
      ? [
          f.rate("stopTodayShortRate", gap.rate),
          f.money("stopTodayShortfall", gap.shortfallToday),
        ]
      : []),
  ];
  return answer("simulation", r.leads === "simulated", own, figures);
}

/** The page's sentence citing the leading answer's year figure (added when it has none). */
function pageSays(r: Reading, lead: Answer | undefined, f: F) {
  const cited: FigureId[] = [];
  const yearId = (when: PlanYear): FigureId => {
    const found = lead?.figures.find(
      (id) =>
        f.figures.find((x) => x.id === id && x.kind === "year")?.value ===
        when.year,
    );
    if (found) return found;
    const simulated = lead?.basis === "simulation";
    const id = f.year(simulated ? "simulatedStopYear" : "fixedStopYear", when);
    lead?.figures.push(id);
    return id;
  };
  const { when, sentence } = r;
  if (!sentence) return undefined;
  // The sentence writes a stop year as its label, from the same plan year as `when`.
  if (when === null || when === "today")
    return { template: ledgr(sentence), figures: cited };
  // The label holds typed names: a sentence without it exactly once never goes out as Ledgr's.
  const parts = sentence.split(when.label);
  if (parts.length !== 2) throw new Error("Coast FIRE sentence lacks its year");
  const id = yearId(when);
  cited.push(id);
  return { template: ledgr(parts.join(`{${id}}`)), figures: cited };
}

/** What the reading can't give: the Projection, else the withdrawal with no year of
 *  withdrawals; and the Simulation's run, once there is a plan for it to run. */
function missingOf(r: Reading): Missing<LedgrText>[] {
  const { baseline, simulated } = r;
  // With no Projection set up, there's no plan for the Simulation to run.
  if ("absent" in baseline) return [projectionMissing(baseline.why)];
  const noYear =
    !baseline.spendingYear &&
    (baseline.status !== "unreachable" || baseline.retired);
  return [
    ...(noYear ? [noSpendingYearMissing()] : []),
    ...(simulated.absent ? [simulationMissing(simulated, SHOWN_ON.card)] : []),
  ];
}

/** The Coast FIRE reading's envelope parts. */
function coastFireParts(r: Reading, f: F): EnvelopeParts {
  const answers = [fixedAnswer(f, r), simulatedAnswer(f, r)].filter(
    (a): a is Answer => a !== null,
  );
  answers.sort((a, b) => Number(b.leads) - Number(a.leads));
  const lead = answers.find((a) => a.leads);
  return {
    asOf: r.today,
    pageSays: pageSays(r, lead, f),
    answers,
    missing: missingOf(r),
    notes: r.notes,
  };
}

export const coastFire = defineReading({
  key: "coastFire",
  procedure: "projection.readings.getCoastFire",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "coast_fire",
    answers:
      "Call this for Coast FIRE: the Retirement page's Coast FIRE answer for today's saved plan, the year everyone's contributions could stop (or today).",
    notFor:
      "It doesn't say whether the whole plan is on track: retirement_verdict does.",
    input: z.strictObject({}),
    // No input: the server builds the saved plan's.
    args: () => undefined,
  },
  read: (r) => ({ now: new Date(r.readAt), run: r.run }),
  envelope: coastFireParts,
});
