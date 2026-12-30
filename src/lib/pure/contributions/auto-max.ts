/** The IRS-limit card's auto-max: the contribution that fills the row's room this year (the cap
 *  pass's), in the account's own method. */
import {
  categoriesWithIrsLimit,
  getAccountTypeConfig,
} from "@/lib/config/account-types";
import type { AccountCategory } from "@/lib/config/account-types";
import type { ContributionMethod } from "@/lib/config/enum-values";
import type { CapPassed } from "./contribution-caps";
import { roundToCents } from "@/lib/utils/math";

/** A row as the auto-max reads it: its value, and the cap pass's room for it this year. */
export type AutoMaxRow = Pick<
  CapPassed,
  "cap" | "maxValue" | "othersInGroup" | "yearUnit"
> & {
  accountType: AccountCategory;
  contributionMethod: ContributionMethod;
  contributionValue: string | number;
};

export type AutoMaxInput = {
  row: AutoMaxRow;
};

/** The contribution that fills the room left, beside the current one. */
export type AutoMaxTarget = {
  method:
    "percent_of_salary" | "fixed_per_period" | "fixed_monthly" | "fixed_annual";
  /** Each in the method's unit, and as the money it puts in this year: what is in, and what it
   *  brings from now to the year's end. */
  current: number;
  currentThisYear: number;
  target: number;
  targetThisYear: number;
  /** The room this year the target leaves unfilled (whole percents round down). */
  underLimitThisYear: number;
  wouldChange: boolean;
};

export type AutoMaxView = {
  /** The account type has an IRS limit; without one there's no auto-max. */
  hasIrsLimit: boolean;
  /** Null when there's no room or no bound. */
  target: AutoMaxTarget | null;
  /** No room is left, and other money on the limit fills it. */
  limitUsedByOthers: boolean;
  /** What the current value puts in this year, for the auto-maxed line; unknown without the
   *  cap pass's unit for the row. */
  currentThisYear: number | undefined;
};

/** Rounded down to the cent, so the target never passes the limit. */
const floorToCent = (amount: number) => Math.floor(amount * 100) / 100;

/** The target in the method's unit: whole percents, or cents, rounded down. */
const targetOf = (method: ContributionMethod, most: number) =>
  method === "percent_of_salary" ? Math.floor(most) : floorToCent(most);

function sizeTarget(input: AutoMaxInput, most: number): AutoMaxTarget | null {
  const { contributionMethod: method, yearUnit, cap } = input.row;
  if (yearUnit === undefined || !cap) return null; // the pass gives a most, a unit and a cap together
  const current = Number(input.row.contributionValue);
  const target = targetOf(method, most);
  return {
    method,
    current,
    currentThisYear: cap.annual,
    target,
    targetThisYear: cap.annual + (target - current) * yearUnit,
    underLimitThisYear: roundToCents((most - target) * yearUnit),
    wouldChange:
      method === "percent_of_salary"
        ? target !== current
        : Math.abs(target - current) > 0.01,
  };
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
    currentThisYear: row.yearUnit === undefined ? undefined : row.cap?.annual,
  };
}
