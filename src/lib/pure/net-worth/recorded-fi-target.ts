/**
 * A finalized year's FI target (HH-26) as it stood when the year closed:
 * finalize records the target with the FI target spending it covered, and the
 * year-end history reads the pair back in place of today's target.
 */
import type { FiSpendingMode } from "@/lib/config/fi-spending";
import { calendarYear } from "@/lib/utils/date";
import { toNumber } from "@/lib/utils/numbers";
import { fiProgressAgainst } from "./fi-target";
import { fiFigures, type FiBasis } from "./fi-basis";
import type { YearEndRow } from "./year-end-rows";

type StoredFiTarget = {
  fiTarget: string | null;
  fiSpending: FiSpendingMode | null;
};

/** The pair a finalized year records: a target Social Security covers (null)
 *  is stored as no target beside its spending choice. */
export function fiTargetToStore(
  target: number | null,
  fiSpending: FiSpendingMode,
): StoredFiTarget {
  return { fiTarget: target === null ? null : target.toFixed(2), fiSpending };
}

/** What finalize records: today's target from the FI basis Net Worth reads,
 *  with the mode it covers (Today's Budget where no projection runs). */
export function fiRecordOf(basis: FiBasis): StoredFiTarget {
  return fiTargetToStore(fiFigures(basis).fiTarget, basis.spending.mode);
}

/** The stored pair, or null (not recorded). No target beside Retirement budget
 *  is a recorded fact: Social Security covered it. Any other missing half, as in
 *  a year finalized before the pair was recorded, reads as not recorded. */
export function recordedFiTarget(row: StoredFiTarget) {
  if (row.fiSpending === null) return null;
  if (row.fiTarget !== null)
    return { fiTarget: toNumber(row.fiTarget), fiSpending: row.fiSpending };
  return row.fiSpending === "retirement_budget"
    ? { fiTarget: null, fiSpending: row.fiSpending }
    : null;
}

/** Each year finalized before the as-of year reads its recorded target and progress; one with none
 *  keeps today's target, marked not recorded. The as-of year shows today's figures, finalized or
 *  not. Returns the spending each recorded target it read covers, by year. */
export function applyRecordedFiTargets(
  history: YearEndRow[],
  finalized: ({ yearEndDate: string } & StoredFiTarget)[],
  asOfYear: number,
): Map<number, FiSpendingMode> {
  const covers = new Map<number, FiSpendingMode>();
  const byYear = new Map(
    finalized.map((r) => [calendarYear(r.yearEndDate), recordedFiTarget(r)]),
  );
  for (const row of history) {
    if (row.isCurrent || row.year >= asOfYear) continue;
    const recorded = byYear.get(row.year) ?? null;
    row.fiTargetNotRecorded = recorded === null;
    if (recorded === null) continue;
    covers.set(row.year, recorded.fiSpending);
    row.fiTarget = recorded.fiTarget;
    row.fiProgress = fiProgressAgainst(
      recorded.fiTarget,
      row.portfolioTotal + row.cash,
    );
  }
  return covers;
}
