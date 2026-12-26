/** Which contribution rows count on a day, given the tracked accounts that are closed
 *  (CALCULATIONS ENG-34): the one rule every reader of the rows applies. */
import { hasJobEnded } from "@/lib/pure/household/profiles";
import { matchGroupKey } from "@/lib/pure/contributions/employer-match";
import type { EmployerMatchType } from "@/lib/config/enum-values";

/** A row's stored employer-match terms, with its id. */
export type StoredMatchTerms = {
  id: number;
  employerMatchType: EmployerMatchType;
  employerMatchValue: string | null;
  employerMatchRate: string | null;
  employerMaxMatchPct: string | null;
};

/** A counting row that reads its match from a closed sibling (`withGroupMatchTerms`). */
export type TakesClosedSiblingMatch = { matchTermsFrom?: StoredMatchTerms };

type MatchTermsRow = Parameters<typeof matchGroupKey>[0] & StoredMatchTerms;

type JobEnd = { id: number; endDate: string | null };

/** Whether `row` pays into a closed tracked account. */
function paysIntoClosed(
  row: { performanceAccountId: number | null },
  closedIds: ReadonlySet<number>,
): boolean {
  return (
    row.performanceAccountId !== null && closedIds.has(row.performanceAccountId)
  );
}

const carriesMatch = (r: MatchTermsRow) => r.employerMatchType !== "none";

/** In a match group whose counting rows store no match, the first counting row reads its match
 *  from the group's closed row (the one storing terms, else the lowest id), so an open sibling
 *  keeps the match (`computeGroupedEmployerMatch`, `entryWithMatch`). */
function withGroupMatchTerms<R extends MatchTermsRow>(
  counting: readonly R[],
  closed: readonly R[],
): (R & TakesClosedSiblingMatch)[] {
  const terms = new Map<string, R>();
  const byId = [...closed].sort((a, b) => a.id - b.id);
  for (const r of [...byId.filter(carriesMatch), ...byId])
    if (!terms.has(matchGroupKey(r))) terms.set(matchGroupKey(r), r);
  for (const r of counting) if (carriesMatch(r)) terms.delete(matchGroupKey(r));
  return counting.map((r) => {
    const from = terms.get(matchGroupKey(r));
    if (!from) return r;
    terms.delete(matchGroupKey(r));
    const { id, employerMatchType, employerMatchValue } = from;
    const { employerMatchRate, employerMaxMatchPct } = from;
    return {
      ...r,
      matchTermsFrom: {
        id,
        employerMatchType,
        employerMatchValue,
        employerMatchRate,
        employerMaxMatchPct,
      },
    };
  });
}

/** `rows` split into those that count on `asOf` and those left out (`closed`): a row into a
 *  closed account, from today, unless its job ended before `asOf`. An ended job's money is
 *  already in, and that year's taxes and the person's limits read it. */
export function byAccountOpen<R extends MatchTermsRow>(
  rows: readonly R[],
  closedIds: ReadonlySet<number>,
  jobs: readonly JobEnd[],
  asOf: Date,
): { counting: (R & TakesClosedSiblingMatch)[]; closed: R[] } {
  const jobById = new Map(jobs.map((j) => [j.id, j]));
  const leftOut = (r: R) => {
    if (!paysIntoClosed(r, closedIds)) return false;
    const job = r.jobId === null ? undefined : jobById.get(r.jobId);
    return !(job && hasJobEnded(job, asOf));
  };
  const closed = rows.filter(leftOut);
  const open = rows.filter((r) => !leftOut(r));
  return { counting: withGroupMatchTerms(open, closed), closed };
}
