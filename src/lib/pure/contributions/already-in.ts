/**
 * The one rule for the room in a limit: the limit, less the money in so far, less the money planned
 * on the paychecks left. Also an HSA limit held to the months it covers.
 */
import { safeDivide, sumBy } from "@/lib/utils/math";
import type { CapContext, CapPerson, CapRow } from "./contribution-caps.types";

/** Every month of the year, as a covered-months mask. */
export const WHOLE_YEAR = 0xfff;

/** The share of a year's limit for the months in `mask` (bit 0 = January). */
export function monthShare(mask: number): number {
  let months = 0;
  for (let m = 0; m < 12; m++) if (mask & (1 << m)) months++;
  return months / 12;
}

/** The months of `taxYear` a person can put money in an HSA, as a mask: those it covers, less every
 *  month on Medicare (IRC 223(b)(7)). `medicareStart`: only when Medicare takes some of them. */
export function hsaMonths(
  {
    coveredMonths = WHOLE_YEAR,
    medicareStart,
  }: Pick<CapPerson, "coveredMonths" | "medicareStart">,
  taxYear: number,
): { months: number } & Pick<CapPerson, "medicareStart"> {
  if (!medicareStart || medicareStart.year > taxYear)
    return { months: coveredMonths };
  const before =
    medicareStart.year < taxYear ? 0 : (1 << (medicareStart.month - 1)) - 1;
  const months = coveredMonths & before;
  return months === coveredMonths ? { months } : { months, medicareStart };
}

/** A person's limit: its base and the catch-up on top. */
export type LimitSize = { base: number; catchup: number };

/** A limit held to the months an HSA covers (IRC 223(b)(2); `hsaMonths`): the catch-up at the
 *  person's own months; the base at theirs, or for a spouse on a shared family limit (223(b)(5)) at
 *  the months any spouse with HSA rows is covered (both when neither has rows). No coverage variant:
 *  as is. */
export function monthsFor(
  coverage: {
    matters: boolean;
    sharedFamily: boolean;
    pooled: (personId: number) => boolean;
  },
  { people, taxYear }: Pick<CapContext, "people" | "taxYear">,
  byPerson: ReadonlyMap<number, unknown>,
) {
  const { matters: coverageMatters, sharedFamily, pooled } = coverage;
  const spouses = people.map((p) => p.id).filter(pooled);
  const withRows = spouses.filter((id) => byPerson.has(id));
  const family = withRows.length > 0 ? withRows : spouses;
  const mask = (id: number) =>
    hsaMonths(people.find((p) => p.id === id) ?? {}, taxYear).months;
  return <Unsized extends string>(
    size: LimitSize | Unsized,
    pid: number,
  ): LimitSize | Unsized => {
    if (typeof size === "string" || !coverageMatters) return size;
    const base = sharedFamily && pooled(pid) ? family : [pid];
    return {
      base: size.base * monthShare(base.reduce((m, id) => m | mask(id), 0)),
      catchup: size.catchup * monthShare(mask(pid)),
    };
  };
}

/** Each row's employee money as held so far, by its index: the part already in, and the part still
 *  to come. */
export type HeldMoney = { moneyIn: number[]; toCome: number[] };

export const heldMoneyOf = (rows: readonly CapRow[]): HeldMoney => ({
  moneyIn: rows.map((r) => (r.moneyIn ? Math.max(0, r.moneyIn.employee) : 0)),
  toCome: rows.map((r) => Math.max(0, r.employeeAnnual)),
});

/** A row's year: what is in and what is to come. */
export const heldYear = (kept: HeldMoney, i: number) =>
  kept.moneyIn[i]! + kept.toCome[i]!;

/** Holds the rows' employee money to `room`, in place: the money to come gives way first. True
 *  when it cut any. */
export function holdWithin(
  kept: HeldMoney,
  index: readonly number[],
  room: number,
): boolean {
  let isCut = false;
  const cutTo = (part: number[], most: number) => {
    const total = sumBy(index, (i) => part[i]!);
    if (total <= most) return;
    for (const i of index) part[i] = part[i]! * safeDivide(most, total, 0);
    isCut = true;
  };
  cutTo(kept.moneyIn, room);
  const left = room - sumBy(index, (i) => kept.moneyIn[i]!);
  cutTo(kept.toCome, Math.max(0, left));
  return isCut;
}

/** Whose rows share a limit. `ownRoom`: limit only their rows may fill (a spouse's catch-up in a
 *  shared family group). */
export type Holder = { personId: number; rows: number[]; ownRoom: number };

/** One holder's part of a limit once held: their rows' employee money to come (`employee`), the
 *  money that counts before it (`fixed`: what is in, and all the employer's), and the employer's. */
export type Participant = {
  personId: number;
  rowIndex: number[];
  employee: number;
  fixed: number;
  employer: number;
  ownRoom: number;
};

/** What a participant puts against the shared limit with `money` in all: their own room fills first. */
export const sharedNeed = (p: Pick<Participant, "ownRoom">, money: number) =>
  Math.max(0, money - p.ownRoom);

/** The most employee money still to come when the shared part has `room` for the participant. */
export const mostFor = (p: Participant, room: number) =>
  Math.max(0, Math.max(0, room) + p.ownRoom - p.fixed);

/** Cuts the participants' rows in `part` to `sharedLimit`: what is over comes off everyone's
 *  shared employee money by one share. */
function cutToLimit(
  parts: readonly Participant[],
  sharedLimit: number,
  part: number[],
) {
  const needs = parts.map((p) => sharedNeed(p, p.employee + p.fixed));
  const cuttable = parts.map((p, k) => Math.min(p.employee, needs[k]!));
  const over = sumBy(needs, (n) => n) - sharedLimit;
  const all = sumBy(cuttable, (c) => c);
  if (over <= 0 || all <= 0) return;
  const share = Math.min(1, over / all);
  parts.forEach((p, k) => {
    if (p.employee <= 0) return;
    const factor = 1 - (cuttable[k]! * share) / p.employee;
    for (const i of p.rowIndex) part[i] = part[i]! * factor;
    p.employee *= factor;
  });
}

/**
 * Holds the holders' rows to one shared limit, in place (`kept`): the money already in by itself
 * (over alone, it shows over), then the money to come in the room that leaves. Returns each
 * holder's part once held. `employerCounts`: the type's limit counts employer money.
 */
export function holdToLimit(
  rows: readonly CapRow[],
  holders: readonly Holder[],
  sharedLimit: number,
  employerCounts: boolean,
  kept: HeldMoney,
): Participant[] {
  const employerOf = (index: readonly number[], of: (r: CapRow) => number) =>
    employerCounts ? sumBy(index, (i) => Math.max(0, of(rows[i]!))) : 0;
  const held = holders.map((h): Participant => {
    const employer = employerOf(h.rows, (r) =>
      r.moneyIn ? r.moneyIn.employer : 0,
    );
    return {
      personId: h.personId,
      rowIndex: h.rows,
      employee: sumBy(h.rows, (i) => kept.moneyIn[i]!),
      fixed: employer,
      employer,
      ownRoom: h.ownRoom,
    };
  });
  cutToLimit(held, sharedLimit, kept.moneyIn);
  const toCome = held.map((p): Participant => {
    const later = employerOf(p.rowIndex, (r) => r.employerAnnual);
    return {
      ...p,
      employee: sumBy(p.rowIndex, (i) => kept.toCome[i]!),
      fixed: p.employee + p.fixed + later,
      employer: p.employer + later,
    };
  });
  cutToLimit(toCome, sharedLimit, kept.toCome);
  return toCome;
}
