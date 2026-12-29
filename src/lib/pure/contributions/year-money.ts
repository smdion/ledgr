/** Each row's money over the checks the cap pass counts, after the pass's cut. */
import {
  computeGroupedEmployerMatch,
  matchDeferralRoom,
} from "./employer-match";
import type { CapPassed } from "./contribution-caps";
import type { ContributionRow } from "./contribution-rows";
import { matchDollarsRow } from "./groupable-match-row";
import {
  type RowChecks,
  rowAmountsOverChecks,
  withoutExtraCheck,
} from "./this-year-amounts";
import type { AccountMoney } from "./account-money-shares";

type RowAmounts = {
  annualById: ReadonlyMap<number, number>;
  salaryById: ReadonlyMap<number, number>;
};

/** What the match's IRS room reads off a row after the cap pass (matchDeferralRoom). */
type CapRoomFields = { id: number } & Pick<
  CapPassed,
  "cap" | "room" | "payThisYear"
>;

const capRoomFields = (c: CapRoomFields | undefined) => ({
  cap: c?.cap,
  room: c?.room,
  payThisYear: c?.payThisYear,
});

/** The grouped match on the given money and pay, each row's money times `factorOf(id)`. `roomOf`
 *  bounds the match available (matchDeferralRoom); `() => null` where only matchAnnual is read. */
function matchWithCuts(
  rows: readonly ContributionRow[],
  { annualById, salaryById }: RowAmounts,
  limits: Readonly<Record<string, number>>,
  roomOf: (row: ContributionRow) => number | null,
) {
  const terms = rows.map((c) => matchDollarsRow(c, 0, 0, roomOf(c)));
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
  /** The part an extra payday adds; absent for a row it adds nothing to. */
  extraPayday?: AccountMoney;
};

/** A row's year once some of its money is in: that money, and the shares of its year's plan still to
 *  come, of the regular checks' money by side and of the bonus check's. */
export type RowSoFar = {
  moneyIn: AccountMoney;
  left: AccountMoney;
  bonusLeft: number;
  /** Its value is the whole year's amount, so a change of it is all still to come. */
  onceAYear: boolean;
};

/** Of a row's money on a year of its plan, what is still to come. */
export const toComeOf = (
  { left, bonusLeft }: RowSoFar,
  m: Pick<RowYearMoney, "employee" | "bonus" | "match" | "matchOnBonus">,
): AccountMoney => ({
  contributions:
    (m.employee - m.bonus) * left.contributions + m.bonus * bonusLeft,
  employerMatch:
    (m.match - m.matchOnBonus) * left.employerMatch +
    m.matchOnBonus * bonusLeft,
});

/** A row's money this year: what is in (`employeeIn`, once held to the limits), and of its plan at
 *  the rate from now on what is still to come. */
export function yearWithMoneyIn(
  soFar: RowSoFar,
  employeeIn: number,
  plan: RowYearMoney,
): RowYearMoney {
  const toCome = toComeOf(soFar, plan);
  const available = toComeOf(soFar, { ...plan, match: plan.matchAvailable });
  const employee = employeeIn + toCome.contributions;
  const match = soFar.moneyIn.employerMatch + toCome.employerMatch;
  return {
    employee,
    bonus: Math.min(plan.bonus, employee),
    match,
    matchOnBonus: Math.min(plan.matchOnBonus, match),
    matchAvailable: soFar.moneyIn.employerMatch + available.employerMatch,
  };
}

/** Each row's money over the pass's checks (`all`, rowAmountsOverChecks), cut by `factorOf`:
 *  the bonus-check part is the money less the same checks' money with no bonus. The match
 *  available stops at each match group's IRS room, read from the pass's rows (`capped`; none
 *  before the pass: no bound). */
export function rowYearMoney(
  rows: readonly ContributionRow[],
  all: RowAmounts,
  ctx: RowChecks & { limits: Readonly<Record<string, number>> },
  factorOf: (id: number) => number,
  capped: readonly CapRoomFields[],
): Map<number, RowYearMoney> {
  const noBonus = {
    ...ctx,
    jobSalaries: ctx.jobSalaries.map((js) => ({ ...js, bonusGross: 0 })),
  };
  const regular = rowAmountsOverChecks(rows, noBonus);
  const capsById = new Map(capped.map((c) => [c.id, c]));
  const roomOf = matchDeferralRoom(
    rows.map((r) => ({ ...r, ...capRoomFields(capsById.get(r.id)) })),
  );
  const match = matchWithCuts(rows, all, ctx.limits, roomOf)(factorOf);
  // The bonus-check part reads matchAnnual only.
  const regularMatch = matchWithCuts(
    rows,
    regular,
    ctx.limits,
    () => null,
  )(factorOf);
  // An extra payday's part: the regular checks' money less the same rows' without that check.
  const fewer = withoutExtraCheck(rows, noBonus);
  const fewerAmounts = fewer && rowAmountsOverChecks(rows, fewer);
  const fewerMatch =
    fewerAmounts &&
    matchWithCuts(rows, fewerAmounts, ctx.limits, () => null)(factorOf);
  const extraPaydayOf = (id: number, factor: number) => {
    if (!fewerAmounts || !fewerMatch) return {};
    const own = regular.annualById.get(id)! - fewerAmounts.annualById.get(id)!;
    const contributions = own * factor;
    const employerMatch =
      regularMatch.get(id)!.matchAnnual - fewerMatch.get(id)!.matchAnnual;
    return contributions === 0 && employerMatch === 0
      ? {}
      : { extraPayday: { contributions, employerMatch } };
  };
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
          ...extraPaydayOf(r.id, factor),
        },
      ];
    }),
  );
}
