/** The IRS-limit card's auto-max: the contribution that fills the row's room this year (the cap
 *  pass's), in the account's own method. */
import {
  categoriesWithIrsLimit,
  getAccountTypeConfig,
} from "@/lib/config/account-types";
import type { AccountCategory } from "@/lib/config/account-types";
import type { ContributionMethod } from "@/lib/config/enum-values";
import { computeAnnualContribution } from "@/lib/pure/contributions/contribution-amount";
import type { CapPassed } from "./contribution-caps";

/** A row as the auto-max reads it: its value, and the cap pass's room for it this year. */
export type AutoMaxRow = Pick<
  CapPassed,
  "cap" | "maxValue" | "othersInGroup"
> & {
  accountType: AccountCategory;
  contributionMethod: ContributionMethod;
  contributionValue: string | number;
};

export type AutoMaxInput = {
  row: AutoMaxRow;
  /** The row's job's yearly pay and checks, for the yearly figures shown. */
  salary: number | undefined;
  periodsPerYear: number | undefined;
};

/** The contribution that fills the room left, beside the current one. */
export type AutoMaxTarget = {
  method:
    "percent_of_salary" | "fixed_per_period" | "fixed_monthly" | "fixed_annual";
  /** Each in the method's unit, and per year. */
  current: number;
  currentAnnual: number;
  target: number;
  targetAnnual: number;
  wouldChange: boolean;
};

export type AutoMaxView = {
  /** The account type has an IRS limit; without one there's no auto-max. */
  hasIrsLimit: boolean;
  /** Null when there's no room, no bound, or the method can't be sized. */
  target: AutoMaxTarget | null;
  /** No room is left, and other money on the limit fills it. */
  limitUsedByOthers: boolean;
  /** What the current value comes to in a year, for the auto-maxed line. */
  currentAnnual: number;
};

/** Rounded down to the cent, so the target never passes the limit. */
const floorToCent = (amount: number) => Math.floor(amount * 100) / 100;

/** The target in the method's unit: whole percents, or cents, rounded down. */
const targetOf = (method: ContributionMethod, most: number) =>
  method === "percent_of_salary" ? Math.floor(most) : floorToCent(most);

const perYearOf = (
  method: ContributionMethod,
  periodsPerYear: number | undefined,
) =>
  method === "fixed_per_period"
    ? periodsPerYear
    : method === "fixed_monthly"
      ? 12
      : 1;

function sizeTarget(input: AutoMaxInput, most: number): AutoMaxTarget | null {
  const { salary, periodsPerYear } = input;
  const { contributionMethod: method } = input.row;
  const current = Number(input.row.contributionValue);
  const target = targetOf(method, most);
  if (method === "percent_of_salary") {
    if (!salary || salary <= 0) return null;
    return {
      method,
      current,
      currentAnnual: annualOf(input),
      target,
      targetAnnual: computeAnnualContribution(method, target, salary, 0),
      wouldChange: target !== current,
    };
  }
  const perYear = perYearOf(method, periodsPerYear);
  if (!perYear) return null;
  return {
    method,
    current,
    currentAnnual: annualOf(input),
    target,
    targetAnnual: computeAnnualContribution(method, target, 0, perYear),
    wouldChange: Math.abs(target - current) > 0.01,
  };
}

/** What the current value comes to in a year, in its method's unit. */
function annualOf({ row, salary, periodsPerYear }: AutoMaxInput): number {
  const { contributionMethod } = row;
  if (contributionMethod === "percent_of_salary" && !salary) return 0; // no pay
  return computeAnnualContribution(
    contributionMethod,
    Number(row.contributionValue),
    salary ?? Number.NaN, // read by a percent only, which has pay here
    periodsPerYear ?? Number.NaN, // no pay schedule: no per-check figure
  );
}

/** The money a row's IRS limit counts in a year: the row's own, its other rows', and the row's
 *  employer money where the limit counts it (an HSA's). */
export function limitUsed(
  accountType: AccountCategory,
  row: {
    annualAmount: number;
    employerMatchAnnual: number;
    siblingAnnualTotal: number;
  },
): number {
  const matchCounts =
    categoriesWithIrsLimit().includes(accountType) &&
    getAccountTypeConfig(accountType).matchCountsTowardLimit;
  return (
    row.annualAmount +
    row.siblingAnnualTotal +
    (matchCounts ? row.employerMatchAnnual : 0)
  );
}

/** The auto-max preview and target for one contribution: the most the cap pass leaves the row
 *  this year (`maxValue`, money already in and every other row on the limit counted). */
export function autoMaxView(input: AutoMaxInput): AutoMaxView {
  const { row } = input;
  const most = row.maxValue;
  const full =
    most !== undefined && targetOf(row.contributionMethod, most) <= 0;
  // A row with a most has its other money too (rowRooms sets them together).
  const othersFill = full && row.othersInGroup! + row.cap!.othersShare > 0;
  return {
    hasIrsLimit: categoriesWithIrsLimit().includes(row.accountType),
    target: most !== undefined && !full ? sizeTarget(input, most) : null,
    limitUsedByOthers: othersFill,
    currentAnnual: annualOf(input),
  };
}
