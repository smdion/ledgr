/** Each row's money over the checks the cap pass counts, after the pass's cut. */
import {
  type GroupableMatchRow,
  computeGroupedEmployerMatch,
  matchDeferralRoom,
  storedMatchRate,
} from "./employer-match";
import type { CapPassed } from "./contribution-caps";
import type { ContributionRow, JobRef } from "./contribution-rows";
import { type CapJobPay, rowAmountsOverChecks } from "./this-year-amounts";
import { toNumber } from "@/lib/utils/numbers";

type RowAmounts = {
  annualById: ReadonlyMap<number, number>;
  salaryById: ReadonlyMap<number, number>;
};

/** What the match's IRS room reads off a row after the cap pass (matchDeferralRoom). */
type CapRoomFields = { id: number } & Pick<
  CapPassed,
  "cap" | "othersInGroup" | "payThisYear"
>;

/** The grouped match on the given money and pay, each row's money times `factorOf(id)`. `roomOf`
 *  bounds the match available (matchDeferralRoom); `() => null` where only matchAnnual is read. */
export function matchWithCuts(
  rows: readonly ContributionRow[],
  { annualById, salaryById }: RowAmounts,
  limits: Readonly<Record<string, number>>,
  roomOf: (row: ContributionRow) => number | null,
) {
  const terms = rows.map((c): Omit<GroupableMatchRow, "annual" | "salary"> => ({
    id: c.id,
    jobId: c.jobId,
    personId: c.personId,
    performanceAccountId: c.performanceAccountId,
    accountType: c.accountType,
    parentCategory: c.parentCategory,
    contributionMethod: c.contributionMethod,
    employerMatchType: c.employerMatchType,
    employerMatchValue: toNumber(c.employerMatchValue),
    employerMatchRate: storedMatchRate(c.employerMatchRate),
    employerMaxMatchPct: toNumber(c.employerMaxMatchPct),
    employerMatchTaxTreatment: "pre_tax",
    deferralRoomShare: roomOf(c),
  }));
  return (factorOf: (id: number) => number) =>
    computeGroupedEmployerMatch(
      terms.map((t) => ({
        ...t,
        annual: annualById.get(t.id)! * factorOf(t.id),
        salary: salaryById.get(t.id)!,
      })),
      limits,
    );
}

/** A row's money in the pass's year: `employee` holds its bonus-check money (`bonus`), and
 *  `match` the match on it (`matchOnBonus`); `matchAvailable` is the full match. */
export type RowYearMoney = {
  employee: number;
  bonus: number;
  match: number;
  matchOnBonus: number;
  matchAvailable: number;
};

/** Each row's money over the pass's checks (`all`, rowAmountsOverChecks), cut by `factorOf`:
 *  the bonus-check part is the money less the same checks' money with no bonus. The match
 *  available stops at each match group's IRS room, read from the pass's rows (`capped`). */
export function rowYearMoney(
  rows: readonly ContributionRow[],
  all: RowAmounts,
  ctx: {
    activeJobs: readonly JobRef[];
    jobSalaries: readonly CapJobPay[];
    limits: Readonly<Record<string, number>>;
  },
  factorOf: (id: number) => number,
  capped: readonly CapRoomFields[],
): Map<number, RowYearMoney> {
  const regular = rowAmountsOverChecks(
    rows,
    ctx.activeJobs,
    ctx.jobSalaries.map((js) => ({ ...js, bonusGross: 0 })),
  );
  const capsById = new Map(capped.map((c) => [c.id, c]));
  const roomOf = matchDeferralRoom(
    rows.map((r) => {
      const { cap, othersInGroup, payThisYear } = capsById.get(r.id)!;
      return { ...r, cap, othersInGroup, payThisYear };
    }),
  );
  const match = matchWithCuts(rows, all, ctx.limits, roomOf)(factorOf);
  // The bonus-check part reads matchAnnual only.
  const regularMatch = matchWithCuts(
    rows,
    regular,
    ctx.limits,
    () => null,
  )(factorOf);
  return new Map(
    rows.map((r) => {
      const factor = factorOf(r.id);
      const money = all.annualById.get(r.id)!;
      const { matchAnnual, matchAvailableAnnual } = match.get(r.id)!;
      return [
        r.id,
        {
          employee: money * factor,
          bonus: (money - regular.annualById.get(r.id)!) * factor,
          match: matchAnnual,
          matchOnBonus: matchAnnual - regularMatch.get(r.id)!.matchAnnual,
          matchAvailable: matchAvailableAnnual,
        },
      ];
    }),
  );
}
