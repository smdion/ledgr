/** The comparison's Retirement Outlook section: each year's FI target and progress as Net Worth
 *  has them, the milestones reached between the two, and each close's recorded plan verdict. */
import {
  closedVerdictSays,
  closingRecordsSays,
  milestonesSay,
  MORE_MILESTONES,
  noFiTargetSays,
  noVerdictSays,
  targetIsTodaysSays,
  targetsDifferSays,
  unreadableVerdictSays,
  verdictNowSays,
} from "@/lib/config/display-labels/year-compare-outlook";
import {
  SK_MILESTONE_CUSTOM_GOALS,
  SK_MILESTONE_FIRST_REACHED,
} from "@/lib/constants/settings-keys";
import type { DbOrTx } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { parseFirstReached } from "@/lib/pure/advice/milestone-first-reached";
import { parseMilestoneSettings } from "@/lib/pure/advice/milestones/milestones";
import type { CompareSection } from "@/lib/pure/net-worth/year-compare";
import {
  closedVerdict,
  fiRows,
  milestonesReached,
} from "@/lib/pure/net-worth/year-compare-outlook";
import type { buildYearEnd } from "@/server/services/net-worth/year-end-history";
import type { HistoricalRow } from "./net-worth";

/** What each year's close recorded, for those that did. */
export const listYearCloseRecords = async (db: DbOrTx) =>
  (await db.select().from(schema.yearCloseRecords)).flatMap(
    ({ year, recordedOn, record }) =>
      recordedOn === null || record === null
        ? []
        : [{ year, recordedOn, record }],
  );
type Closes = Awaited<ReturnType<typeof listYearCloseRecords>>;
type Inputs = Awaited<ReturnType<typeof buildYearEnd>>["inputs"];
type Years = Record<"earlier" | "later", HistoricalRow | null>;

/** Each year's verdict line; a past verdict no close recorded is named, never worked out. */
function verdictLines(
  shown: readonly HistoricalRow[],
  closes: Closes,
): string[] {
  const missing: number[] = [];
  const lines = shown.flatMap(({ year, isCurrent, notClosed }) => {
    if (isCurrent) return [verdictNowSays(year)];
    if (notClosed) return [closingRecordsSays(year)];
    const close = closes.find((c) => c.year === year);
    const verdict = close && closedVerdict(close.record);
    if (verdict === "unreadable") return [unreadableVerdictSays(year)];
    if (verdict) return [closedVerdictSays(year, close.recordedOn, verdict)];
    missing.push(year);
    return [];
  });
  return missing.length > 0 ? [noVerdictSays(missing), ...lines] : lines;
}

function milestoneLines(
  { earlier, later }: Years,
  history: readonly HistoricalRow[],
  settings: Inputs["settings"],
): string[] {
  if (!earlier || !later) return [];
  const setting = (key: string) => settings.find((s) => s.key === key)?.value;
  const { customGoals } = parseMilestoneSettings({
    customGoals: setting(SK_MILESTONE_CUSTOM_GOALS),
    checklist: null,
  });
  const reached = milestonesReached(
    history,
    parseFirstReached(setting(SK_MILESTONE_FIRST_REACHED)),
    customGoals,
    { earlier: earlier.year, later: later.year },
  );
  if (reached.length === 0) return [];
  const byYear = [...Map.groupBy(reached, (m) => m.year)];
  return [
    ...byYear
      .sort(([a], [b]) => a - b)
      .map(([year, of]) =>
        milestonesSay(
          year,
          of.map((m) => m.title),
        ),
      ),
    MORE_MILESTONES,
  ];
}

/** `history` is every year Historical shows, oldest first, built from `inputs`. */
export function outlookSection(
  years: Years,
  history: readonly HistoricalRow[],
  { settings, fiBasis, fiCovers }: Inputs,
  closes: Closes,
  thisYear: number,
): CompareSection<"fiTarget" | "fiProgress"> {
  const { rows, states } = fiRows(years, thisYear);
  const read = (["earlier", "later"] as const).flatMap((side) => {
    const row = years[side];
    return row ? [{ ...row, state: states[side] }] : [];
  });
  // A target no year recorded is today's.
  const targets = read.flatMap(({ year, state }) =>
    state === "known"
      ? [{ year, covers: fiCovers.get(year) ?? fiBasis.spending.mode }]
      : [],
  );
  const [first, second] = targets;
  return {
    title: "Retirement Outlook",
    rows,
    notes: [],
    about: [
      ...read.flatMap(({ year, state, isCurrent }) => {
        if (state === "covered" || state === "noBudget")
          return [noFiTargetSays(year, state)];
        return state === "known" && year === thisYear && !isCurrent
          ? [targetIsTodaysSays(year)]
          : [];
      }),
      ...(first && second && first.covers !== second.covers
        ? [targetsDifferSays(first, second)]
        : []),
      ...milestoneLines(years, history, settings),
      ...verdictLines(read, closes),
    ],
  };
}
