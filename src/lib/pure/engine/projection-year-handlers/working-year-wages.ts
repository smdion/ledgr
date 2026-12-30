/** A working year's income as later years read it: its W-2 wages. */
import { roundToCents, safeDivide, sumBy } from "../../../utils/math";
import { MONTHS_PER_YEAR } from "../../../constants";
import {
  getAccountTypeConfig,
  isHsaTaxType,
  isPreTaxType,
  type AccountCategory,
} from "@/lib/config/account-types";
import { TAX_TREATMENT_TO_TAX_TYPE } from "@/lib/config/tax-treatment-buckets";
import type { IraDeductionOn } from "@/lib/pure/tax/ira-deduction";
import type { IncomeBesideWages, YearIncome } from "@/lib/pure/tax/year-income";
import type { AccumulationSlot } from "../types/routing";
import { monthsBeforePlan, yearZeroPayShare } from "./at-work";
import { salaryByPersonOf, wagesByPersonOf } from "./salary-by-person";
import { otherWagesOn } from "./other-wages";
import type { PreYearSetup, ProjectionContext } from "./types";

const NOTHING_BESIDE_WAGES: IncomeBesideWages = {
  traditionalDraws: 0,
  rothTaxableGrowth: 0,
  realizedGains: 0,
  socialSecurity: { gross: 0, taxable: 0 },
};

/** The employee money a slot holds that income tax skips: its pre-tax and
 *  HSA parts, each part by its tax type. */
function skippedIn(slot: AccumulationSlot): number {
  const type = getAccountTypeConfig(slot.category);
  if (!type.isPayrollDeductible) return 0;
  const parts: [string, number][] =
    type.balanceStructure === "roth_traditional"
      ? [
          [TAX_TREATMENT_TO_TAX_TYPE.pre_tax, slot.traditionalContrib],
          [TAX_TREATMENT_TO_TAX_TYPE.tax_free, slot.rothContrib],
        ]
      : [[type.taxBucketKey, slot.employeeContrib]];
  return sumBy(
    parts.filter(([taxType]) => isPreTaxType(taxType) || isHsaTaxType(taxType)),
    ([, amount]) => amount,
  );
}

/** The payroll money the slots hold that W-2 wages leave out. */
export function payrollTaxSkipped(slots: readonly AccumulationSlot[]): number {
  return roundToCents(sumBy(slots, skippedIn));
}

/** What a working year saves: its slots, each holding `proRate` of a year less its category's
 *  `lateYearCut`, and the share of each category's full-year money income tax skips. */
export type SavedPart = {
  slots: readonly AccumulationSlot[];
  proRate: number;
  lateYearCut: Readonly<Record<AccountCategory, number>>;
  skippedShare: Readonly<Record<AccountCategory, number>>;
};

/** What a year saves, with the Traditional IRA deduction its whole tax year's money earns
 *  (`yearIraDeduction`): what comes off its pay. */
export type YearSaving = SavedPart & { iraDeductionOn: IraDeductionOn };

/** A working year's full-year W-2 wages: its full-year pay less a full
 *  year's skipped payroll money (`fullYearSkippedIn`). */
export function fullYearWages(pay: number, saved: SavedPart): number {
  return roundToCents(pay - sumBy(saved.slots, fullYearSkippedIn(saved)));
}

/** A slot's skipped payroll money and its cut's, grossed up to a full year. The cut splits as the
 *  slot does, or as the full year does when it leaves the slot nothing. */
const fullYearSkippedIn =
  ({ proRate, lateYearCut, skippedShare }: SavedPart) =>
  (slot: AccumulationSlot) => {
    const { category, employeeContrib } = slot;
    const skipped = skippedIn(slot);
    const share = safeDivide(skipped, employeeContrib, skippedShare[category]);
    return safeDivide(skipped + lateYearCut[category] * share, proRate);
  };

/** A full year's HSA payroll money, which leaves Social Security and Medicare wages too. */
export function fullYearHsaPayroll(saved: SavedPart): number {
  const hsaSlots = saved.slots.filter((s) =>
    isHsaTaxType(getAccountTypeConfig(s.category).taxBucketKey),
  );
  return sumBy(hsaSlots, fullYearSkippedIn(saved));
}

/** An earner's part of a year's wages: their `pay` in it, the `months` that pay covers, and the
 *  months of the tax year they `worked`. */
export type EarnerMonths = { pay: number; months: number; worked: number };

/** Year 0's `wages` as its whole tax year: each earner's part (by `pay`) runs at the rate of the
 *  months it covers over the months of the year they worked. The one rule a split year 0's work
 *  months and a working year 0 both read. */
export function taxYearWages(
  wages: number,
  earners: readonly EarnerMonths[],
): number {
  const paid = sumBy(earners, (e) => e.pay);
  const worked = sumBy(earners, (e) =>
    safeDivide(e.pay * e.worked, e.months, 0),
  );
  return roundToCents(safeDivide(wages * worked, paid, wages));
}

/** A tax year's `wages` as its income tax reads them: less its Traditional IRA deduction, which
 *  phases out on the wages before it. */
export const lessIraDeduction = (
  wages: number,
  iraDeductionOn: IraDeductionOn,
): number => roundToCents(wages - iraDeductionOn(wages));

/** A working year's wages as its whole tax year, from its salary and its jobs' other pay
 *  (`otherWagesOn`), what its slots save (`fullYearWages`) and its `wagesBeforePlan` (`before`), less
 *  its IRA deduction: what its record writes, and what its tax is worked out on once the paychecks'
 *  pre-tax deductions are off (`gapYearNeed`). Year 0's pay is a rate over its months left, so each
 *  earner's counts for the months of the calendar year their jobs are held. `inPlan`: the part of
 *  those wages paid in the plan (year 0's months left), else all. */
export function workingYearWages(
  ctx: YearZeroContext,
  setup: YearZeroSetup,
  saved: YearSaving,
  before: number,
): { wages: number; inPlan: number } {
  const salary = setup.effectiveSalary;
  const salaries = salaryByPersonOf(ctx, salary, setup.effectiveSalaryByPerson);
  const other = otherWagesOn(setup.jobsPay, salaries);
  const wages = fullYearWages(salary + other.total, saved);
  if (setup.year !== ctx.input.asOfDate.getFullYear())
    return {
      wages: lessIraDeduction(wages + before, saved.iraDeductionOn),
      inPlan: 1,
    };
  const earners = Object.entries(other.withOther ?? {}).map(([id, pay]) => ({
    pay,
    months: 1,
    worked: yearZeroPayShare(ctx, Number(id), setup.jobsPay),
  }));
  const wholeYear = taxYearWages(wages, earners) + before;
  return {
    wages: lessIraDeduction(wholeYear, saved.iraDeductionOn),
    inPlan: safeDivide(wages * saved.proRate, wholeYear, 0),
  };
}

type YearZeroContext = Pick<
  ProjectionContext,
  "input" | "jobs" | "hasPerPersonSalary"
>;

export type YearZeroSetup = Pick<
  PreYearSetup,
  | "year"
  | "planShare"
  | "workMonths"
  | "effectiveSalary"
  | "effectiveSalaryByPerson"
  | "jobsPay"
>;

/** Each person's pay in a retirement year as an IRA's limit reads it (IRC § 219(b)(1)(B)), by person
 *  id: their salary (as a working year's limit) for their work months and year 0's worked before
 *  the plan, plus ended jobs' wages. $0 with none; null when work months name no one's pay. */
export function retirementYearWages(
  ctx: YearZeroContext,
  setup: YearZeroSetup,
): ReadonlyMap<number, number> | null {
  const { input } = ctx;
  const wages = new Map(input.irsLimitCaps.people.map(({ id }) => [id, 0]));
  const add = (id: number, pay: number) => {
    const own = wages.get(id);
    if (own !== undefined) wages.set(id, own + pay);
  };
  const isYear0 = setup.year === input.asOfDate.getFullYear();
  if (isYear0)
    for (const [id, pay] of Object.entries(input.firstYearWagesBefore ?? {}))
      add(Number(id), pay);
  const { workMonths } = setup;
  if (!workMonths) return wages;
  const salaries = wagesByPersonOf(
    ctx,
    setup.effectiveSalary,
    setup.effectiveSalaryByPerson,
  );
  if (!salaries) return null;
  for (const [id, salary] of salaries) {
    const months = workMonths[id];
    if (months === undefined) continue;
    const worked = months + (isYear0 ? monthsBeforePlan(ctx, id) : 0);
    add(id, (salary * worked) / MONTHS_PER_YEAR);
  }
  return wages;
}

/** Year 0's wages before the plan that no pay in the plan carries: each earner with 0 work months
 *  at their salary and other pay for the months before the plan they worked (gross), and the
 *  federal wages of jobs that ended before the plan (`firstYearWagesBefore`). 0 after year 0. */
export function wagesBeforePlan(
  ctx: YearZeroContext,
  setup: YearZeroSetup,
): number {
  const { input } = ctx;
  if (setup.year !== input.asOfDate.getFullYear()) return 0;
  const ended = sumBy(
    Object.values(input.firstYearWagesBefore ?? {}),
    (w) => w,
  );
  const salaries = otherWagesOn(
    setup.jobsPay,
    salaryByPersonOf(ctx, setup.effectiveSalary, setup.effectiveSalaryByPerson),
  ).withOther;
  const unpaid = sumBy(Object.entries(salaries ?? {}), ([id, salary]) =>
    setup.workMonths?.[Number(id)] === 0
      ? (salary * monthsBeforePlan(ctx, Number(id))) / MONTHS_PER_YEAR
      : 0,
  );
  return roundToCents(ended + unpaid);
}

/** A working year's income: its wages and, in a gap year, the draw's
 *  streams and the year's Social Security. */
export function workingYearIncome(
  wages: number,
  besideWages: IncomeBesideWages = NOTHING_BESIDE_WAGES,
): YearIncome {
  return { wages, rothConversions: 0, ...besideWages };
}
