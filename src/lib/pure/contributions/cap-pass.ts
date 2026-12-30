/** The IRS-limit cap pass: a row keeps `contributionValue` and gains `cappedValue` (what every figure reads) and `cap`. */
import {
  type CappedContribution,
  type CapPassed,
  capContributionsByLimitGroup,
  computeValue,
} from "./contribution-caps";
import type { CapRow } from "./contribution-caps.types";
import { type AccountMoney, NOTHING } from "./account-money-shares";
import { keptShare } from "./kept-share";
import {
  isPreTaxTreatment,
  isHsaTreatment,
  getLimitGroup,
  isEmployerPlanType,
} from "@/lib/config/account-types";
import { isPaidThroughPayroll } from "@/lib/pure/paycheck/bonus";
import { roundToCents, safeDivide, sumBy } from "@/lib/utils/math";
import { jobEnded, jobPay } from "./annual-additions";
import type { ContributionRow } from "./contribution-rows";
import {
  type CapPassPerson,
  type RowChecks,
  rowAmountsOverChecks,
} from "./this-year-amounts";
import {
  type RowSoFar,
  type RowYearMoney,
  rowYearMoney,
  toComeOf,
  yearWithMoneyIn,
} from "./year-money";
import { type RowToCome, rowRooms } from "./row-room";

export type CappedRowFields = CapPassed;

/** What is in so far this year for the pass's rows, and in accounts whose contributions are off. */
export type YearSoFar = {
  byRow: ReadonlyMap<number, RowSoFar>;
  switchedOff: readonly (AccountOnLimit & { moneyIn: AccountMoney })[];
  /** Accounts a row that is on pays into, and a job's row now off may have earlier this year. */
  unplanned?: ReadonlySet<number>;
};

/** A row less what it plans: a contribution that is off plans nothing. */
export type AccountOnLimit = Omit<
  CapPassRow,
  "contributionMethod" | "contributionValue"
>;

export type CapPassContext = RowChecks & {
  /** Reads the money in, given each row's year as configured (yearSoFar). Absent, or for a row it
   *  says nothing of: the whole year's plan is still to come. */
  soFar?: (plan: ReadonlyMap<number, RowYearMoney>) => YearSoFar;
  people: readonly CapPassPerson[];
  limits: Record<string, number>;
  filingStatus: string;
  taxYear: number;
};

/** What the pass needs from the household, the same for every row set in a request (this tax
 *  year) whichever profile's pay applies; CapRequestHousehold adds its date (capForRequest). */
export type CapPassHousehold = Omit<CapPassContext, keyof RowChecks | "soFar">;
export type CapRequestHousehold = CapPassHousehold & { asOf: Date };

/** The fields of an effective row the pass reads (DB, profile, sandbox, engine rows). */
export type CapPassRow = {
  id: number;
  personId: number | null;
  jobId: number | null;
  performanceAccountId: number | null;
  accountType: string;
  subType?: string | null;
  label?: string | null;
  parentCategory?: string | null;
  contributionMethod: ContributionRow["contributionMethod"] | null;
  contributionValue: string | number | null;
  taxTreatment: string | null;
  employerMatchType: ContributionRow["employerMatchType"];
  employerMatchValue: string | number | null;
  employerMatchRate?: string | number | null;
  employerMaxMatchPct: string | number | null;
  isPayrollDeducted?: boolean | null;
  fromBonus?: boolean;
  hsaCoverageType?: string | null;
  ownership: ContributionRow["ownership"];
};

/** The aggregate's row shape, from a pass row: its absent fields defaulted, amounts as stored. */
const asContributionRow = (c: CapPassRow): ContributionRow => ({
  ...c,
  accountType: c.accountType as ContributionRow["accountType"],
  subType: c.subType ?? null,
  label: c.label ?? null,
  parentCategory: c.parentCategory ?? "",
  contributionMethod: c.contributionMethod ?? "percent_of_salary",
  contributionValue: c.contributionValue ?? 0,
  taxTreatment: c.taxTreatment ?? "pre_tax",
  employerMatchValue:
    c.employerMatchValue == null ? null : String(c.employerMatchValue),
  employerMaxMatchPct:
    c.employerMaxMatchPct == null ? null : String(c.employerMaxMatchPct),
  fromBonus: c.fromBonus,
});

/** Whose limit a row counts against, and whether its money is left out of W-2 wages (pre-tax and HSA
 *  payroll money). */
const limitFields = (c: AccountOnLimit) => ({
  personId: c.personId,
  account: c.performanceAccountId,
  accountType: c.accountType,
  hsaCoverageType: c.hsaCoverageType ?? null,
  reducesCompensation:
    isPaidThroughPayroll(c) &&
    (isPreTaxTreatment(c.taxTreatment ?? "pre_tax") ||
      isHsaTreatment(c.taxTreatment ?? "pre_tax")),
});

const inBySide = (money: AccountMoney) => ({
  employee: money.contributions,
  employer: money.employerMatch,
});

/** An ended job's row when nothing says what is in: its whole plan. */
const wholePlanIn = (money: RowYearMoney): RowSoFar => ({
  moneyIn: { contributions: money.employee, employerMatch: money.match },
  left: NOTHING,
  bonusLeft: 0,
  onceAYear: false,
});

/** Run once per row set: after the profile and any What-If sandbox apply, before any yearly figure. */
export function capEffectiveContribs<R extends CapPassRow>(
  rows: readonly R[],
  ctx: CapPassContext,
): (R & CappedRowFields)[] {
  return capPassWithYearMoney(rows, ctx).rows;
}

/** capEffectiveContribs, with each row's money that year after the cut (rowYearMoney), when asked. */
export function capPassWithYearMoney<R extends CapPassRow>(
  rows: readonly R[],
  ctx: CapPassContext,
) {
  // Always from the configured values (a re-run never compounds).
  const configured = rows.map(({ ...r }) => {
    const fields = r as Partial<CappedRowFields>;
    delete fields.cappedValue;
    delete fields.yearValue;
    delete fields.fromBank;
    delete fields.cap;
    delete (fields as { capPassed?: true }).capPassed;
    return r as R;
  });
  const passRows = configured.map(asContributionRow);
  const amounts = rowAmountsOverChecks(passRows, ctx);
  // The year's plan as configured, and what of it is in and still to come.
  const plan = rowYearMoney(passRows, amounts, ctx, () => 1, []);
  const known = ctx.soFar?.(plan);
  const soFarById = new Map(known?.byRow);
  for (const c of passRows)
    if (!soFarById.has(c.id) && jobEnded(c.jobId, ctx.jobSalaries))
      soFarById.set(c.id, wholePlanIn(plan.get(c.id)!));
  const toComeOfPlan = (id: number): AccountMoney => {
    const soFar = soFarById.get(id);
    const money = plan.get(id)!;
    return soFar
      ? toComeOf(soFar, money)
      : { contributions: money.employee, employerMatch: money.match };
  };
  const switchedOff = (known?.switchedOff ?? []).map((r): CapRow => ({
    ...limitFields(r),
    id: r.id,
    employeeAnnual: 0,
    employerAnnual: 0,
    moneyIn: inBySide(r.moneyIn),
  }));

  const { byRow } = capContributionsByLimitGroup(
    [
      ...configured.map((c): CapRow => {
        const toCome = toComeOfPlan(c.id);
        const soFar = soFarById.get(c.id);
        return {
          ...limitFields(c),
          id: c.id,
          employeeAnnual: toCome.contributions,
          employerAnnual: toCome.employerMatch,
          ...(soFar && { moneyIn: inBySide(soFar.moneyIn) }),
        };
      }),
      ...switchedOff,
    ],
    {
      taxYear: ctx.taxYear,
      filingStatus: ctx.filingStatus,
      limits: ctx.limits,
      people: ctx.people.map((p) => ({
        ...p,
        wages: sumBy(
          ctx.jobSalaries.filter((js) => js.job.personId === p.id),
          jobPay,
        ),
      })),
    },
  );

  // One unit of a row's value is linear money: over the year's checks, and still to come.
  const oneEach = passRows.map((r) => ({ ...r, contributionValue: 1 }));
  const units = rowYearMoney(
    oneEach,
    rowAmountsOverChecks(oneEach, ctx),
    ctx,
    () => 1,
    [],
  );
  const later = new Map(
    configured.map((c): [number, RowToCome] => {
      const soFar = soFarById.get(c.id);
      const unit = units.get(c.id)!;
      const isShare = soFar && !soFar.onceAYear;
      return [
        c.id,
        {
          money: toComeOfPlan(c.id).contributions,
          value: Number(c.contributionValue),
          unit: isShare ? toComeOf(soFar, unit).contributions : unit.employee,
        },
      ];
    }),
  );
  const roomOf = rowRooms(configured, byRow, (id) => later.get(id)!);
  const limited = new Set(
    configured.filter((c) => getLimitGroup(c.accountType)).map((c) => c.id),
  );
  const factorOf = (id: number) =>
    limited.has(id) ? keptShare(byRow.get(id)!, later.get(id)!.money) : 1;
  /** The row's value from now on: what its limit leaves of its money to come, in its own terms. */
  const cappedValueOf = (c: R) => {
    const { money, unit, value } = later.get(c.id)!;
    const factor = factorOf(c.id);
    return soFarById.get(c.id)?.onceAYear
      ? value - safeDivide(money * (1 - factor), unit, 0)
      : value * factor;
  };
  const moneyAt = (factor: (id: number) => number) =>
    rowYearMoney(passRows, amounts, ctx, factor, passed);
  // The plan at the values from now on, over all of the year's checks.
  const planMoney = () => {
    const share = new Map(
      passed.map((c) => [
        c.id,
        safeDivide(computeValue(c), later.get(c.id)!.value, 1),
      ]),
    );
    return moneyAt((id) => share.get(id)!);
  };
  const yearMoney = () =>
    new Map(
      [...moneyAt(factorOf)].map(([id, money]) => {
        const soFar = soFarById.get(id);
        if (!soFar || !limited.has(id)) return [id, money];
        return [id, yearWithMoneyIn(soFar, byRow.get(id)!.moneyIn, money)];
      }),
    );
  const passed = configured.map((c): R & CappedRowFields => {
    const cap = byRow.get(c.id)!;
    if (!getLimitGroup(c.accountType)) return { ...c, capPassed: true };
    return {
      ...c,
      capPassed: true,
      cap,
      payThisYear: amounts.salaryById.get(c.id)!,
      cappedValue: cappedValueOf(c),
      ...yearValueOf(c, cap),
      ...roomOf(c),
    };
  });
  /** Money in that the paychecks can't have brought. Money goes into a plan at work only from pay.
   *  An HSA or IRA also takes its owner's own deposits, and Performance doesn't say which are
   *  which: of its account's money in, the checks paid took what every payroll row there plans for
   *  them, at most (an ended job's row too, whose share a current row holds). None where a row now
   *  off or at $0 may have paid in: what its checks took isn't known. */
  function fromBankOf(c: R, cap: CappedContribution) {
    const accountId = c.performanceAccountId;
    if (!isPaidThroughPayroll(c) || isEmployerPlanType(c.accountType)) return 0;
    if (accountId === null || known?.unplanned?.has(accountId)) return 0;
    const together = configured.filter(
      (r) => r.performanceAccountId === accountId && isPaidThroughPayroll(r),
    );
    if (together.some((r) => Number(r.contributionValue) === 0)) return 0;
    const moneyIn = sumBy(together, (r) => byRow.get(r.id)!.moneyIn);
    const planned = sumBy(
      together,
      (r) => plan.get(r.id)!.employee - toComeOfPlan(r.id).contributions,
    );
    const fromBank = Math.max(0, moneyIn - planned);
    return roundToCents(fromBank * safeDivide(cap.moneyIn, moneyIn, 0));
  }
  /** With money in: the one value that brings the year's money on all of the year's checks, and the
   *  money that came from the bank instead. */
  function yearValueOf(c: R, cap: CappedContribution) {
    const unit = units.get(c.id)!.employee;
    if (!soFarById.has(c.id) || unit <= 0) return {};
    const fromBank = fromBankOf(c, cap);
    return {
      yearValue: (cap.cappedAnnual - fromBank) / unit,
      ...(fromBank > 0 && { fromBank }),
    };
  }
  return { rows: passed, planMoney, yearMoney };
}
