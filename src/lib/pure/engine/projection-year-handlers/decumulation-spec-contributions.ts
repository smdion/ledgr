/** A decumulation year's Portfolio specs that continue into retirement, reported only. */
import { roundToCents, safeDivide } from "../../../utils/math";
import {
  buildCategoryRecord,
  isRetirementMoney,
  isRetirementParent,
} from "../../../config/account-types";
import {
  asConfigured,
  configuredMoney,
  type LimitGrowth,
  partYearOf,
  projectSpecAmount,
} from "../contribution-projection";
import { yearCapContext, type YearCapRun } from "../spec-routing";
import { capAfterHeld } from "../spec-caps";
import { capAtRoom, maximizedMoney, withStoredAmounts } from "../maximize-rows";
import type { ContributionSpec } from "../types/contribution-spec";
import { overflowByParent, overflowTotal } from "../overflow-by-parent";
import { creditOverflow } from "../individual-accounts/overflow-credits";
import { specKeyOf } from "../individual-accounts/ledger";
import { creditSpecParts } from "../individual-accounts/spec-accounts";
import { carriedPayGrowth } from "./last-paid-year";
import { retirementYearWages, type YearZeroSetup } from "./working-year-wages";
import type {
  PreYearSetup,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

/** A split year's work part as its retired months read it: its specs, what it held of each one's
 *  capped money (`held`, in spec order) and the year's cap run. */
export type WorkPartCaps = {
  specs: readonly ContributionSpec[];
  held: readonly number[];
  capRun: YearCapRun;
};

/** A retirement year's retired months: the plan's year index, the year's setup (its
 *  `spendingShare` is their share of it) and its work part, when it has work months. */
export type RetiredMonths = {
  yearIndex: number;
  setup: Pick<PreYearSetup, "spendingShare"> & YearZeroSetup;
  workPart?: WorkPartCaps;
};

/** A continuing row's yearly money in retirement, as configured: a row that follows pay carries its
 *  last paid year's money, grown with its limit since (`carriedPayGrowth`). */
type RetiredYearMoney = (spec: ContributionSpec) => number;

const retiredYearMoney =
  (
    ctx: ProjectionContext,
    state: ProjectionLoopState,
    lgf: LimitGrowth,
  ): RetiredYearMoney =>
  (spec) =>
    projectSpecAmount(asConfigured(spec), {
      projectedSalary: carriedPayGrowth(ctx, state, spec, lgf),
      salaryBase: 1,
      limitGrowthFactor: lgf,
    });

/** The year's rows, their yearly money as configured and what the work part held of each: its
 *  rows, each continuing spec whole at its money in retirement (an earner away has theirs zeroed
 *  there), at the work months' yearly pay; with none, the continuing specs alone, no wages in `year`. */
function yearRows(
  ctx: ProjectionContext,
  reported: readonly ContributionSpec[],
  { yearIndex, setup, workPart }: RetiredMonths,
  yearlyMoney: RetiredYearMoney,
) {
  // Year 0 keeps a maximize row's stored amount; after it the row's money is its room.
  const atStored = (rows: readonly ContributionSpec[]) =>
    yearIndex === 0 ? withStoredAmounts(rows) : [...rows];
  if (workPart) {
    const whole = new Map(reported.map((s) => [s.contributionAccountId, s]));
    const { amounts, year: cap } = workPart.capRun;
    const rows = atStored(
      workPart.specs.map((s) => whole.get(s.contributionAccountId) ?? s),
    );
    const configured = configuredMoney(rows, amounts);
    const worked = maximizedMoney(rows, configured, cap);
    const money = maximizedMoney(
      rows,
      rows.map((s, i) =>
        whole.has(s.contributionAccountId) ? yearlyMoney(s) : configured[i]!,
      ),
      cap,
    );
    // What the work part held, in the money the retired months size the row in.
    const held = workPart.held.map(
      (h, i) => h * safeDivide(money[i]!, worked[i]!, 0),
    );
    return { rows, money, held, year: cap };
  }
  const year = {
    ctx: yearCapContext(ctx.input, setup.year),
    people: ctx.input.irsLimitCaps.people,
    employerMatch: buildCategoryRecord(() => 0),
    wagesByPerson: null,
  };
  const held = reported.map(() => 0);
  const money = reported.map(yearlyMoney);
  return { rows: atStored(reported), money, held, year };
}

/** The share of year 0 a spec paid before the plan: its checks paid by the as-of day, else the
 *  months before it. */
function shareBeforePlan(
  spec: ContributionSpec,
  year: number,
  firstYearFraction: number,
): number {
  const entry = partYearOf(spec, year);
  if (!entry) return 1 - firstYearFraction;
  if (entry.paid === undefined)
    throw new Error(`${year}: ${spec.name}'s checks entry has no checks paid`);
  return entry.paid;
}

/** Each continuing spec's money in the retired months (`held`): its configured money over them, held
 *  to what the year's limits leave after every row's money before them (year 0's before the plan,
 *  then the work part's), and to what is left of its own yearly money; the rest is over (`over`). */
function retiredMoney(
  ctx: ProjectionContext,
  reported: readonly ContributionSpec[],
  months: RetiredMonths,
  yearlyMoney: RetiredYearMoney,
) {
  const { yearIndex } = months;
  const { year, spendingShare: share } = months.setup;
  const rows = yearRows(ctx, reported, months, yearlyMoney);
  const caps = capAtRoom(rows.rows, rows.money, rows.year).capped;
  const continuing = rows.rows.map((r) =>
    reported.some((s) => s.contributionAccountId === r.contributionAccountId),
  );
  const heldBefore = rows.rows.map((spec, i) => {
    const { cappedAnnual, annual } = caps[i]!;
    const before =
      yearIndex === 0 ? shareBeforePlan(spec, year, ctx.firstYearFraction) : 0;
    return Math.min(cappedAnnual, annual * before) + rows.held[i]!;
  });
  const wanted = rows.rows.map((_, i) =>
    continuing[i]! ? caps[i]!.annual * share : 0,
  );
  // What is left for an IRA is at most the pay the year had.
  const wagesByPerson = retirementYearWages(ctx, months.setup);
  const paid = { ...rows.year, wagesByPerson };
  const room = capAfterHeld(rows.rows, heldBefore, wanted, paid);
  return reported.map((spec) => {
    const i = rows.rows.findIndex(
      (r) => r.contributionAccountId === spec.contributionAccountId,
    );
    if (i < 0)
      throw new Error(`${year}: ${spec.name} isn't in the year's rows`);
    const own = caps[i]!.annual - heldBefore[i]!;
    const held = roundToCents(Math.max(0, Math.min(room[i]!, own)));
    // A maximize row's money is its room, so its cut is never over (capAtRoom).
    const over = rows.rows[i]!.maximize ? 0 : wanted[i]! - held;
    return { held, over: Math.max(0, roundToCents(over)) };
  });
}

/**
 * The year's retired months, each continuing Portfolio spec's capped money to its parts (`specs`),
 * and its money over the limits to the Portfolio brokerages as a working year's overflow
 * (`overflow`): on scratch balances, never added to balances. `total` is all of it.
 */
export function decumulationSpecContributions(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  { lgf, months }: { lgf: LimitGrowth; months: RetiredMonths },
) {
  const byKind = {
    specs: new Map<string, number>(),
    overflow: new Map<string, number>(),
  };
  const specs = (state.contributionSpecs ?? []).filter(
    (s) =>
      !isRetirementMoney(s.parentCategory) &&
      s.retirementBehavior === "continues_after_retirement" &&
      // A percent of pay has no pay to apply to; a maximize row's money is its room.
      (s.method !== "percent_of_salary" ||
        (s.maximize !== undefined && months.yearIndex > 0)),
  );
  if (specs.length === 0) return { total: 0, byKind };
  const yearlyMoney = retiredYearMoney(ctx, state, lgf);
  const money = retiredMoney(ctx, specs, months, yearlyMoney);
  let total = 0;
  for (const [i, spec] of specs.entries()) {
    const amount = money[i]!.held;
    if (amount <= 0) continue;
    total += amount;
    // The spec's parts, as accumulation pays them.
    const parts = state.specToAccount.get(specKeyOf(spec));
    if (parts)
      creditSpecParts({ ...ctx, ...state }, parts, amount, [byKind.specs]);
  }
  const overflow = overflowByParent((parent) =>
    isRetirementParent(parent) ? 0 : money.reduce((sum, m) => sum + m.over, 0),
  );
  if (overflowTotal(overflow) <= 0) return { total, byKind };
  const ledger = {
    ...ctx,
    ...state,
    contributionSpecs: state.contributionSpecs ?? [],
    overflow,
    indBalance: new Map(state.indBalance),
  };
  creditOverflow(ledger, byKind.overflow, new Map());
  return { total: total + overflowTotal(overflow), byKind };
}
