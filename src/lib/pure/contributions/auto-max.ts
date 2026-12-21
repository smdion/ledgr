/** The IRS-limit card's auto-max: the room left under the limit and the
 *  contribution that fills it, in the account's own method. */
import {
  categoriesWithIrsLimit,
  getAccountTypeConfig,
} from "@/lib/config/account-types";
import type { AccountCategory } from "@/lib/config/account-types";
import type { ContributionMethod } from "@/lib/config/enum-values";
import { computeAnnualContribution } from "@/lib/pure/contributions/contribution-amount";

export type AutoMaxInput = {
  accountType: AccountCategory;
  contributionMethod: ContributionMethod;
  /** In the method's unit: percent, per paycheck, per month or per year. */
  currentValue: number;
  annualLimit: number | undefined;
  employerMatchAnnual: number;
  /** What the account's other accounts under the same limit put in a year. */
  siblingAnnualContributions: number;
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
  /** The limit less the other accounts' and any counted match; 0 if none. */
  remainingLimit: number;
  /** Null when there's no room, or the method can't be sized. */
  target: AutoMaxTarget | null;
  /** The other accounts already use the whole limit. */
  limitUsedByOthers: boolean;
  /** What the current value comes to in a year, for the auto-maxed line. */
  currentAnnual: number;
};

/** Rounded down to the cent, so the target never passes the limit. */
const floorToCent = (amount: number) => Math.floor(amount * 100) / 100;

const FIXED_METHODS = [
  "fixed_per_period",
  "fixed_monthly",
  "fixed_annual",
] as const;

function sizeTarget(
  input: AutoMaxInput,
  remainingLimit: number,
): AutoMaxTarget | null {
  const { contributionMethod, currentValue: current, salary } = input;
  if (contributionMethod === "percent_of_salary" && salary && salary > 0) {
    const target = Math.floor((remainingLimit / salary) * 100);
    return {
      method: contributionMethod,
      current,
      currentAnnual: annualOf(input),
      target,
      targetAnnual: computeAnnualContribution(
        contributionMethod,
        target,
        salary,
        0,
      ),
      wouldChange: target !== current,
    };
  }
  const method = FIXED_METHODS.find((m) => m === contributionMethod);
  const perYear =
    method === "fixed_per_period"
      ? input.periodsPerYear
      : method === "fixed_monthly"
        ? 12
        : 1;
  if (!method || !perYear) return null;
  const target =
    method === "fixed_annual"
      ? remainingLimit
      : floorToCent(remainingLimit / perYear);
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
function annualOf(input: AutoMaxInput): number {
  const { contributionMethod, currentValue, salary, periodsPerYear } = input;
  if (contributionMethod === "percent_of_salary" && !salary) return 0; // no pay
  return computeAnnualContribution(
    contributionMethod,
    currentValue,
    salary ?? Number.NaN, // read by a percent only, which has pay here
    periodsPerYear ?? Number.NaN, // no pay schedule: no per-check figure
  );
}

/** The money a row's IRS limit counts besides the row's own: the other rows under the limit, and
 *  the row's employer money where the limit counts it (an HSA's). */
function limitUsedBesidesRow(
  input: Pick<
    AutoMaxInput,
    "accountType" | "employerMatchAnnual" | "siblingAnnualContributions"
  >,
): number {
  const category = input.accountType;
  const matchCounts =
    categoriesWithIrsLimit().includes(category) &&
    getAccountTypeConfig(category).matchCountsTowardLimit;
  return (
    input.siblingAnnualContributions +
    (matchCounts ? input.employerMatchAnnual : 0)
  );
}

/** The money a row's IRS limit counts in a year: the row's own, and what it counts besides. */
export function limitUsed(
  accountType: AccountCategory,
  row: {
    annualAmount: number;
    employerMatchAnnual: number;
    siblingAnnualTotal: number;
  },
): number {
  return (
    row.annualAmount +
    limitUsedBesidesRow({
      accountType,
      employerMatchAnnual: row.employerMatchAnnual,
      siblingAnnualContributions: row.siblingAnnualTotal,
    })
  );
}

/** The auto-max preview and target for one contribution. */
export function autoMaxView(input: AutoMaxInput): AutoMaxView {
  const { annualLimit, siblingAnnualContributions } = input;
  const irsCategory = categoriesWithIrsLimit().includes(input.accountType);
  const hasLimit = annualLimit !== undefined && annualLimit > 0;
  const remainingLimit = hasLimit
    ? Math.max(0, annualLimit - limitUsedBesidesRow(input))
    : 0;
  return {
    hasIrsLimit: irsCategory,
    remainingLimit,
    target: remainingLimit > 0 ? sizeTarget(input, remainingLimit) : null,
    limitUsedByOthers:
      remainingLimit <= 0 &&
      hasLimit &&
      siblingAnnualContributions >= annualLimit,
    currentAnnual: annualOf(input),
  };
}
