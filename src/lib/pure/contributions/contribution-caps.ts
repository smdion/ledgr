/** IRS-limit caps on this tax year's contributions, per person per limit group (config-driven):
 *  only employee money still to come is cut for it, one factor across a person's rows; IRAs also cap
 *  at compensation. Unknown HSA coverage or owner get bounded room, flagged; no limit row: flagged,
 *  uncapped. */
import {
  getAccountTypeConfig,
  getLimitGroup,
  type AccountCategory,
} from "@/lib/config/account-types";
import {
  LIMIT_NOT_SIZED,
  medicareLimitNote,
} from "@/lib/config/display-labels/irs-limit-notes";
import { returnSpouses } from "@/lib/config/filing-status";
import {
  irsLimitBaseKey,
  irsLimitOrNull,
} from "@/lib/pure/contributions/irs-limits";
import {
  compensationOf,
  holdIraRowsToCompensation,
} from "@/lib/pure/contributions/ira-compensation";
import { ageInYear } from "@/lib/utils/date";
import { roundToCents, sumBy } from "@/lib/utils/math";
import type { CapContext, CapRow } from "./contribution-caps.types";
import {
  heldMoneyOf,
  heldYear,
  type Holder,
  holdToLimit,
  holdWithin,
  hsaMonths,
  type LimitSize,
  monthsFor,
  mostFor,
  type Participant,
  sharedNeed,
} from "./already-in";
import { householdOf, holdJointRows } from "./joint-caps";
import { limitCoverage } from "./limit-coverage";
import type { RowRoom } from "./row-room";
import type { CalendarMonth } from "@/lib/pure/retirement/social-security-start";

type CapReason =
  /** Cut to the IRS limit. */
  | "over-limit"
  /** Employer money alone fills the limit — no employee money fits. */
  | "employer-over-limit"
  /** Cut to taxable compensation (IRA). */
  | "over-compensation"
  /** The row has no coverage type: sized at the base (self-only) limit, the lower bound. */
  | "no-coverage"
  /** A joint row: its account is held to the most room any one owner has
   *  left after their own rows (joint-caps.ts); needs an owner. */
  | "no-owner"
  /** Not capped: the year's tax data lacks the limit. */
  | "no-limit-data";

export type CappedContribution = {
  /** The row's limit group; null when its type has no IRS limit. */
  group: string | null;
  /** The year's employee money (regular + bonus) as configured: what is in, and what is to come. */
  annual: number;
  /** Capped yearly employee money — what every figure uses. */
  cappedAnnual: number;
  /** The part of `cappedAnnual` already in. */
  moneyIn: number;
  /** annual − cappedAnnual. */
  overBy: number;
  /** The limit the person's group was held to (incl. catch-up and employer money that counts),
   *  null when no cap applied. For a shared family HSA: the family limit plus their catch-up.
   *  A joint row's: one owner's. */
  limit: number | null;
  /** On a held joint row: the group's household limit (`groupLimits`). */
  householdLimit?: number;
  /** The most employee money this person's rows still paid can put into this group for the year,
   *  net of employer money, money already in and others' capped money. null = no bound. */
  maxEmployee: number | null;
  /** Others' capped money held against this person's limit: the other spouse's under a family HSA
   *  limit both share, past their own catch-up. 0 if no one else shares it, and on a joint row. */
  othersShare: number;
  /** Why the row was cut, bounded or left uncapped; null = within its limit or no IRS limit. */
  reason: CapReason | null;
  /** On their HSA rows, when Medicare takes months off the person's limit: its first month. */
  medicareStart?: CalendarMonth;
};

/** A person's base limit and catch-up on top for a limited type, or why it can't be sized.
 *  Unknown coverage: the base (self-only) limit (the caller flags it). */
function sizeLimit(
  type: string,
  age: number,
  cov: string | null,
  limits: Record<string, number>,
): LimitSize | CapReason {
  const keys = getAccountTypeConfig(type as AccountCategory).irsLimitKeys!;
  const base = limits[irsLimitBaseKey(keys, cov)];
  if (base === undefined) return "no-limit-data";
  const limit = irsLimitOrNull(type, age, cov, limits);
  return limit === null ? "no-limit-data" : { base, catchup: limit - base };
}

type CapResult = {
  byRow: Map<number, CappedContribution>;
  /** Each group's household limit, shared limits counted once (a family HSA's base once plus each
   *  catch-up). A joint account adds one owner's, at most everyone's. Unsizable people add 0. */
  groupLimits: Map<string, number>;
};

/** Each limit group's row indexes; a joint row is flagged "no-owner" in `reasonOf`. */
function limitGroupsOf(
  rows: readonly CapRow[],
  reasonOf: (CapReason | null)[],
) {
  // Rows by limit group: owned rows by person, joint rows apart.
  const groups = new Map<
    string,
    { byPerson: Map<number, number[]>; joint: number[] }
  >();
  rows.forEach((r, i) => {
    const group = getLimitGroup(r.accountType);
    if (!group) return;
    const g = groups.get(group) ?? {
      byPerson: new Map<number, number[]>(),
      joint: [] as number[],
    };
    groups.set(group, g);
    if (r.personId === null) {
      reasonOf[i] = "no-owner";
      g.joint.push(i);
      return;
    }
    g.byPerson.set(r.personId, [...(g.byPerson.get(r.personId) ?? []), i]);
  });
  return { groups };
}

export function capContributionsByLimitGroup(
  rows: readonly CapRow[],
  ctx: CapContext,
): CapResult {
  const configured = heldMoneyOf(rows);
  const kept = heldMoneyOf(rows);
  const limitOf: (number | null)[] = rows.map(() => null);
  const maxOf: (number | null)[] = rows.map(() => null);
  const othersOf = rows.map(() => 0);
  const reasonOf: (CapReason | null)[] = rows.map(() => null);
  const householdLimitOf: { householdLimit?: number }[] = rows.map(() => ({}));
  const medicareOf: (CalendarMonth | undefined)[] = rows.map(() => undefined);
  const birthYearOf = new Map(ctx.people.map((p) => [p.id, p.birthYear]));
  const groupLimits = new Map<string, number>();
  const flag = (index: readonly number[], reason: CapReason) =>
    index.forEach((i) => (reasonOf[i] ??= reason));
  const { groups } = limitGroupsOf(rows, reasonOf);
  const spouses = returnSpouses(ctx.filingStatus, ctx.people);

  for (const [group, { byPerson, joint }] of groups) {
    // Types sharing a limit group share these settings (config test).
    const type = rows[[...byPerson.values()][0]?.[0] ?? joint[0]!]!
      .accountType as AccountCategory;
    const cfg = getAccountTypeConfig(type);
    const coverage = limitCoverage(type, ctx.filingStatus, rows, spouses);
    const { matters: coverageMatters, sharedFamily, pooled } = coverage;
    const held = monthsFor(coverage, ctx, byPerson);
    const sizeFor = (pid: number, cov = coverage.limitFor(pid)) =>
      held(
        sizeLimit(
          type,
          ageInYear(birthYearOf.get(pid)!, ctx.taxYear),
          cov,
          ctx.limits,
        ),
        pid,
      );
    const employerCounts = cfg.matchCountsTowardLimit;
    /** Each person's money in the group once held: employee and employer, money already in too. */
    const ownedMoney = new Map<number, number>();
    const apply = (holders: readonly Holder[], sharedLimit: number) => {
      const parts = holdToLimit(
        rows,
        holders,
        sharedLimit,
        employerCounts,
        kept,
      );
      const moneyOf = (p: Participant) => p.employee + p.fixed;
      const employerOver =
        sumBy(parts, (p) => sharedNeed(p, p.employer)) > sharedLimit;
      for (const p of parts) {
        const othersNeed = sumBy(parts, (o) =>
          o === p ? 0 : sharedNeed(o, moneyOf(o)),
        );
        const max = mostFor(p, sharedLimit - othersNeed);
        for (const i of p.rowIndex) {
          limitOf[i] = sharedLimit + p.ownRoom;
          maxOf[i] = max;
          othersOf[i] = othersNeed;
        }
        if (employerOver) flag(p.rowIndex, "employer-over-limit");
        ownedMoney.set(p.personId, moneyOf(p));
      }
    };

    const inPool = (pid: number) => sharedFamily && pooled(pid);
    // The spouses share the family limit; each one's catch-up is their own.
    const sized = [...byPerson]
      .filter(([pid]) => inPool(pid))
      .map(([pid, idx]) => ({ pid, idx, size: sizeFor(pid) }));
    const unsized = sized.find((s) => typeof s.size === "string");
    if (unsized) {
      sized.forEach((s) => flag(s.idx, unsized.size as CapReason));
    } else if (sized.length > 0) {
      const sizes = sized.map((s) => s.size as LimitSize);
      groupLimits.set(group, householdOf(sizes));
      apply(
        sized.map((s, k) => ({
          personId: s.pid,
          rows: s.idx,
          ownRoom: sizes[k]!.catchup,
        })),
        sizes[0]!.base,
      );
    }
    for (const [pid, index] of byPerson) {
      if (inPool(pid)) continue;
      const size = sizeFor(pid);
      if (typeof size === "string") {
        flag(index, size);
        continue;
      }
      if (coverageMatters && coverage.byPerson.get(pid) == null)
        flag(index, "no-coverage");
      const whole = size.base + size.catchup;
      apply([{ personId: pid, rows: index, ownRoom: 0 }], whole);
      groupLimits.set(group, (groupLimits.get(group) ?? 0) + whole);
    }

    // Joint rows: each account held to one owner's room after everyone's own rows (flagged to
    // choose an owner), or not held when the tax data lacks someone's limit. On a shared family
    // limit they are the spouses': anyone else counts only with HSA rows.
    if (coverageMatters)
      for (const p of ctx.people)
        for (const i of byPerson.get(p.id) ?? [])
          medicareOf[i] = hsaMonths(p, ctx.taxYear).medicareStart;
    if (joint.length === 0) continue;
    const counted = ctx.people.filter(
      (p) => !sharedFamily || inPool(p.id) || byPerson.has(p.id),
    );
    const householdSizes = counted.map((p) =>
      sizeFor(p.id, coverage.limitFor(p.id) ?? coverage.joint),
    );
    const unsizable = householdSizes.find((z) => typeof z === "string");
    if (unsizable) joint.forEach((i) => (reasonOf[i] = unsizable));
    if (unsizable || householdSizes.length === 0) continue;
    const owners = counted.map((p, k) => ({
      size: householdSizes[k] as LimitSize,
      pooled: inPool(p.id),
      money: ownedMoney.get(p.id) ?? 0,
    }));
    const owned = groupLimits.get(group) ?? 0;
    const state = { kept, limitOf, maxOf, householdLimitOf };
    const terms = { owners, owned, employerCounts };
    groupLimits.set(group, holdJointRows(rows, joint, terms, state));
  }

  // IRA bound on the capped pre-tax money: own pay; on a joint return the lower earner adds the
  // other's pay less their IRA money.
  const { compensation } = compensationOf(ctx, rows, kept);
  const bounded = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const group = getLimitGroup(r.accountType);
    if (!group || r.personId === null) return;
    if (
      !getAccountTypeConfig(r.accountType as AccountCategory)
        .limitBoundedByCompensation
    )
      return;
    bounded.set(group, [...(bounded.get(group) ?? []), i]);
  });
  /** Holds one person's rows within `room`; their most is what the money in leaves of it. */
  const holdTo = (index: readonly number[], room: number) => {
    const isCut = holdWithin(kept, index, room);
    const left = Math.max(0, room - sumBy(index, (i) => kept.moneyIn[i]!));
    for (const i of index) {
      if (isCut) reasonOf[i] = "over-compensation";
      maxOf[i] = Math.min(maxOf[i] ?? Infinity, left);
    }
  };
  holdIraRowsToCompensation(bounded, spouses, compensation, rows, holdTo, kept);

  const out = new Map<number, CappedContribution>();
  rows.forEach((r, i) => {
    const annual = roundToCents(heldYear(configured, i));
    const cappedAnnual = roundToCents(heldYear(kept, i));
    const overBy = roundToCents(annual - cappedAnnual);
    out.set(r.id, {
      group: getLimitGroup(r.accountType),
      annual,
      cappedAnnual,
      moneyIn: roundToCents(kept.moneyIn[i]!),
      overBy,
      limit: limitOf[i]!,
      ...householdLimitOf[i],
      maxEmployee: maxOf[i] === null ? null : roundToCents(maxOf[i]!),
      othersShare: roundToCents(othersOf[i]!),
      reason: reasonOf[i] ?? (overBy > 0 ? "over-limit" : null),
      ...(medicareOf[i] && { medicareStart: medicareOf[i] }),
    });
  });
  return { byRow: out, groupLimits };
}

/**
 * Each limit group's household limit from who holds which account — the
 * same pass with no money in it (for a household-limit total, or a
 * projection that routes a household total rather than per-account specs).
 */
export function accountGroupLimits(
  accounts: readonly {
    personId: number | null;
    accountType: string;
    hsaCoverageType: string | null;
    account?: number | null;
  }[],
  ctx: CapContext,
): Map<string, number> {
  return capContributionsByLimitGroup(
    accounts.map((a, i) => ({
      ...a,
      id: i,
      employeeAnnual: 0,
      employerAnnual: 0,
      reducesCompensation: false,
    })),
    ctx,
  ).groupLimits;
}

/** Rows that went through the IRS-limit cap pass. The builders that turn contribution rows into
 *  yearly figures take only these, so the compiler finds any set of rows that skipped the pass. */
export type CapPassed = RowRoom & {
  readonly capPassed: true;
  /** The value calculations use: the configured value held to what its IRS limit leaves from now
   *  on. Full precision — never rounded or stored. */
  cappedValue?: number;
  /** Once some of the year's money is in: the one value that brings the year's money on all of its
   *  checks (atYearValue), less `fromBank`. */
  yearValue?: number;
  /** Of a payroll row's money in, what its paychecks can't have brought: its owner paid it in from
   *  the bank. Absent when none. */
  fromBank?: number;
  /** The module's verdict for a row of a limited type. */
  cap?: CappedContribution;
  /** With `cap`: the pay this year's money was measured on (the job's checks this year). */
  payThisYear?: number;
};

/**
 * The value a contribution's yearly money is figured from: the capped value if set, else the
 * configured one. Editors, saves and diffs read `contributionValue` itself.
 */
export function computeValue(c: {
  contributionValue: string | number | null | undefined;
  cappedValue?: number;
}): number {
  return c.cappedValue ?? Number(c.contributionValue ?? 0);
}

/** A row as its whole tax year ran: what a year's tax reads (computeValue then gives its
 *  `yearValue`), where a check to come reads the value from now on. */
export const atYearValue = <R extends CapPassed>(row: R): R =>
  row.yearValue === undefined ? row : { ...row, cappedValue: row.yearValue };

/** Down to the cent / hundredth of a percent — the most that can be
 *  entered and still be within the limit. */
const floorTo2 = (v: number) => Math.floor(v * 100 + 1e-9) / 100;

/** The most a row can be set to, in its own method's terms. */
function capMaxLabel(method: string | null, cappedValue: number): string {
  const v = floorTo2(Math.max(0, cappedValue));
  const dollars = `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  switch (method ?? "percent_of_salary") {
    case "percent_of_salary":
      return `${v}% of pay`;
    case "fixed_per_period":
      return `${dollars} per check`;
    case "fixed_monthly":
      return `${dollars} a month`;
    default:
      return `${dollars} a year`;
  }
}

/** A row as its message reads it. */
type MessageRow = {
  contributionMethod: string | null;
  maxValue?: number;
  othersInGroup?: number;
};

/** How far a row is over its limit, and the most it can be set to. */
function overLimitMessage(cap: CappedContribution, row: MessageRow): string {
  const over = `$${Math.ceil(cap.overBy).toLocaleString("en-US")}`;
  if (row.maxValue === undefined || floorTo2(row.maxValue) <= 0)
    return (row.othersInGroup ?? 0) > 0
      ? `${over} over the IRS limit — the other contributions that share this limit already fill it: lower those first.`
      : `${over} over the IRS limit — set it to 0.`;
  const most = capMaxLabel(row.contributionMethod, row.maxValue);
  if (cap.reason === "over-compensation")
    return `${over} more than taxable pay allows — set it to at most ${most}.`;
  if (cap.reason === "employer-over-limit")
    return `Employer money alone fills the IRS limit — set it to ${most}.`;
  return `${over} over the IRS limit — set it to at most ${most}.`;
}

/** What's wrong with a row's contribution and how to fix it — the same
 *  words on the page and in a refused save. null = nothing to fix. */
export function capMessage(
  row: MessageRow & { cap?: CappedContribution },
): string | null {
  const cap = row.cap;
  if (!cap) return null;
  if (cap.overBy >= 0.01) {
    const message = overLimitMessage(cap, row);
    return cap.medicareStart
      ? `${message} ${medicareLimitNote(cap.medicareStart)}`
      : message;
  }
  return (cap.reason && LIMIT_NOT_SIZED[cap.reason]) ?? null;
}
