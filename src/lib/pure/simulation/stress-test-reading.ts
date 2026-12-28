/**
 * The stress test reading: Projection Health's table, one row per run. The plan's own row and
 * each stress row carry their growth rate range, first-year withdrawal rate and nest egg in
 * today's dollars, as the table shows them.
 */
import {
  STRESS_PLAN_ROW_LABEL,
  STRESS_TEST_NOTE,
} from "@/lib/config/display-labels/retirement-projection";
import type { ProjectionNotConfigured } from "./not-configured";
import { returnTableRange, shiftedRange } from "./stress-test";
import type { runStressTestScenarios } from "./stress-test-run";

type Runs = ReturnType<typeof runStressTestScenarios>;
type Run = Runs["plan"];

export type StressRow = {
  key: "plan" | Runs["scenarios"][number]["key"];
  label: string;
  /** The row's lowest and highest growth rate; null with no rate table. */
  growth: { low: number; high: number } | null;
  firstYearRate: number | null;
  nestEggToday: number | null;
};

export type StressTestReading = {
  topic: "stressTest";
  when: null;
  /** The setup notes of the input every row runs. */
  notes: string[];
} & (
  | {
      leads: "none";
      verdict: { kind: "notSetUp"; why: ProjectionNotConfigured | null };
      sentence: null;
    }
  | {
      leads: "baseline";
      verdict: { kind: "run" };
      sentence: string;
      /** The table's rows in its order: the plan's own (when it has a rate table), then each
       *  stress row. */
      rows: StressRow[];
    }
);

const rowOf = (
  key: StressRow["key"],
  label: string,
  range: ReturnType<typeof returnTableRange>,
  shift: number,
  run: Run,
): StressRow => {
  return {
    key,
    label,
    growth: range && shiftedRange(range, shift),
    firstYearRate: run.firstYearRate,
    nestEggToday: run.nestEggToday,
  };
};

/** The reading over the page's own stress test query and the schedule its table reads. */
export function stressTestReadingOf(input: {
  runs: (Runs & { notes: string[] }) | null;
  notConfigured: ProjectionNotConfigured | null;
  schedule: readonly { age: number; rate: number }[] | null;
}): StressTestReading {
  const base = { topic: "stressTest", when: null } as const;
  const { runs } = input;
  if (!runs)
    return {
      ...base,
      leads: "none",
      verdict: { kind: "notSetUp", why: input.notConfigured },
      sentence: null,
      notes: [],
    };
  const range = input.schedule && returnTableRange(input.schedule);
  return {
    ...base,
    leads: "baseline",
    verdict: { kind: "run" },
    sentence: STRESS_TEST_NOTE.says,
    // The table shows the plan's own row only beside its rate table.
    rows: [
      ...(range
        ? [rowOf("plan", STRESS_PLAN_ROW_LABEL, range, 0, runs.plan)]
        : []),
      ...runs.scenarios.map((s) =>
        rowOf(s.key, s.label, range, s.growthShift, s),
      ),
    ],
    notes: runs.notes,
  };
}
