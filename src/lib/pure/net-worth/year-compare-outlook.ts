/** Two years' retirement outlook, from what is stored alone: each year's FI target and progress,
 *  the milestones dated between them, and the plan verdict a year's close recorded. */
import { z } from "zod/v4";
import {
  VERDICT_WORDS,
  YEAR_COMPARE_OUTLOOK_ROWS as ROWS,
  type ClosedVerdict,
} from "@/lib/config/display-labels/year-compare-outlook";
import { FALLS_SHORT_REASONS } from "@/lib/config/display-labels/strategy-comparison";
import {
  MILESTONE_BY_ID,
  type BuiltInMilestoneId,
} from "@/lib/config/milestone-definitions";
import type { FirstReached } from "@/lib/pure/advice/milestone-first-reached";
import {
  BALANCE_MILESTONES,
  yearEndMoney,
} from "@/lib/pure/advice/milestones/balance-milestones";
import type { CustomGoal } from "@/lib/pure/advice/milestones/milestones.types";
import { compareMoney, compareRate } from "./year-compare";
import type { YearEndRow } from "./year-end-rows";

export type OutlookYear = Pick<
  YearEndRow,
  "year" | "fiTarget" | "fiProgress" | "fiTargetNotRecorded"
> & { notClosed?: true };

type FiState = "known" | "covered" | "noBudget" | "notRecorded";

/** A past year's target that is today's, not its own, is not recorded. This year's is today's,
 *  closed or not. */
function fiState(row: OutlookYear, thisYear: number): FiState {
  if (row.fiTargetNotRecorded || row.notClosed) return "notRecorded";
  if (row.fiTarget === null) return "covered";
  if (row.fiTarget > 0) return "known";
  return row.year === thisYear ? "noBudget" : "notRecorded";
}

/** The FI target and progress rows, and why a year has none (null: the year has no record). */
export function fiRows(
  { earlier, later }: Record<"earlier" | "later", OutlookYear | null>,
  thisYear: number,
) {
  const states = {
    earlier: earlier && fiState(earlier, thisYear),
    later: later && fiState(later, thisYear),
  };
  const both = (figure: "fiTarget" | "fiProgress") => ({
    earlier: states.earlier === "known" ? earlier![figure] : null,
    later: states.later === "known" ? later![figure] : null,
  });
  const none = (state: FiState | null) =>
    state === "covered" || state === "noBudget";
  const noFigure = {
    earlier: none(states.earlier),
    later: none(states.later),
  };
  return {
    states,
    rows: [
      {
        ...compareMoney("fiTarget", ROWS.fiTarget, both("fiTarget")),
        noFigure,
      },
      {
        ...compareRate("fiProgress", ROWS.fiProgress, both("fiProgress")),
        noFigure,
      },
    ],
  };
}

/** Its recorded year can be late: a record from an older version counts the employer's money twice,
 *  and a recorded year never changes (mergeFirstReached). */
const LEFT_OUT: BuiltInMilestoneId = "investmentsSaveHarder";
/** Its past years can be judged on today's FI target, so only the day it was seen counts. */
const BY_DAY_ONLY: BuiltInMilestoneId = "fi";
const TITLES = new Map<string, string>(
  Object.values(MILESTONE_BY_ID).map((m) => [m.id, m.title]),
);

/** The milestones first reached after `earlier`, through `later`, two of `history`'s years (oldest
 *  first). `history` dates the ones its balances show, and the Milestones page's record the rest.
 *  One with no date, or whose goal is gone, is left out. */
export function milestonesReached(
  history: readonly ({ year: number } & Parameters<typeof yearEndMoney>[0])[],
  record: FirstReached | null,
  goals: readonly CustomGoal[],
  { earlier, later }: Record<"earlier" | "later", number>,
): { year: number; title: string }[] {
  const titles = new Map([
    ...TITLES,
    ...goals.map((g) => [`custom:${g.id}`, g.label] as const),
  ]);
  const balances = Object.entries(BALANCE_MILESTONES).map(
    ([id, { target, history: balance }]) => ({
      id,
      year: history.find((row) => balance(yearEndMoney(row)) >= target)?.year,
    }),
  );
  const recorded = Object.entries(record?.reached ?? {}).flatMap(
    ([id, date]) => {
      const isYear = date.length === 4;
      if (date === "" || id === LEFT_OUT || (isYear && id === BY_DAY_ONLY))
        return [];
      return Object.hasOwn(BALANCE_MILESTONES, id)
        ? []
        : [{ id, year: Number(date.slice(0, 4)) }];
    },
  );
  return [...balances, ...recorded].flatMap(({ id, year }) => {
    const title = titles.get(id);
    if (title === undefined || year === undefined) return [];
    return year > earlier && year <= later ? [{ year, title }] : [];
  });
}

const keysOf = <K extends string>(words: Record<K, string>) =>
  z.custom<K>((key) => typeof key === "string" && Object.hasOwn(words, key));

const zClosedVerdict = z.object({
  verdict: z.object({
    status: z.literal("recorded"),
    kind: keysOf(VERDICT_WORDS),
    projection: z.object({
      failure: z
        .object({ year: z.number(), reason: keysOf(FALLS_SHORT_REASONS) })
        .nullable(),
    }),
    simulation: z.union([
      z.object({ successRate: z.number(), bar: z.number() }),
      z.object({ absent: z.string() }),
    ]),
  }),
});

const zNoVerdict = z.object({
  verdict: z.object({ status: z.literal("notRecorded") }),
});

/** The verdict in a year's close record; null when the close recorded none. */
export function closedVerdict(
  record: unknown,
): ClosedVerdict | "unreadable" | null {
  const parsed = zClosedVerdict.safeParse(record);
  if (!parsed.success)
    return zNoVerdict.safeParse(record).success ? null : "unreadable";
  const { kind, projection, simulation } = parsed.data.verdict;
  return {
    kind,
    failure: projection.failure,
    simulation: "absent" in simulation ? null : simulation,
  };
}
