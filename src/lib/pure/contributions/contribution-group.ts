/** The group a contribution account is shown and totalled under. */
import {
  getDisplayConfig,
  getLimitGroup,
  hasOwnSubTypeDisplay,
  isAfterTaxTreatment,
  isHsaTreatment,
  isKnownCategory,
  isOverflowTarget,
  isRetirementMoney,
  isTaxFree,
} from "@/lib/config/account-types";
import type { TaxTreatment } from "@/lib/config/enum-values";
import { UNNAMED_BROKERAGE_LABEL } from "@/lib/config/display-labels";
import type { PaycheckContributionRow } from "./paycheck-contribution-row";
import type { ContributionAccountRow } from "./contribution-account-row";
import { roundToCents } from "@/lib/utils/math";
import {
  computeViewAwareAccountMetrics,
  type AccountViewMetrics,
} from "./view-metrics";
import type { ViewMode } from "./view-mode";
import { addMoney, type AccountMoney, NOTHING } from "./account-money-shares";
import type { MoneySoFar } from "./money-so-far";
import { noTaxSideMoney, type TaxSideMoney } from "./tax-side-money";

type GroupRow = Pick<
  PaycheckContributionRow,
  | "accountType"
  | "subType"
  | "label"
  | "parentCategory"
  | "performanceAccountId"
>;

/** A group holds one parent category's money: rows of the same label under
 *  the other parent are another group. */
export type ContributionGroup = {
  label: string;
  parentCategory: string;
  /** The key its colour and IRS limit are read by: a sub-type with its own
   *  display (espp), else the account type. */
  categoryKey: string;
  /** Parent, key and identity (its linked account's id when the account names
   *  it, else its label): rows share a group only when all match. */
  groupKey: string;
};

/** What one group (a person's, or the household's joint) adds up while its rows are read. */
export type ContributionGroupEntry = Omit<ContributionGroup, "groupKey"> & {
  employee: number;
  match: number;
  /** What the year's limit counts of the rows' money: money in, and the plan on the checks left.
   *  `employee` and `match` are the plan all year. */
  limitMoney: AccountMoney;
  matchAvailable: number;
  preTax: number;
  taxFree: number;
  afterTax: number;
  hsa: number;
  nonPayroll: number;
  payrollDeducted: number;
  isJoint: boolean;
  hasDiscountBar: boolean;
  employerMatchLabel: string;
  targetAnnual: number | null;
  allocationPriority: number;
  priorYearAmount: number;
  priorYearContributions: { id: number; amount: number }[];
  /** The rows' money so far; one that isn't recorded adds nothing. */
  ytd: AccountMoney;
  /** What is known of each row's money so far. */
  soFarKnown: MoneySoFar["known"][];
  blendedEmployee: number;
  blendedMatch: number;
  /** The rows' own money in `ytd` and in `blendedEmployee`, by tax side (addRowMoney). */
  soFarBySide: TaxSideMoney;
  yearEndBySide: TaxSideMoney;
  performanceAccountIds: Set<number>;
  /** Sum of this account's percent-of-pay elections; null once any of its contributions is a fixed
   *  amount, and for a joint group, which has no pay. */
  electedPercent: number | null;
  /** What the bonus check takes for it (bonusCheckContribution). */
  bonus: number;
  fullMatchShareOfPay: number | null;
  /** Only on the line of an ended job, or of a contribution switched off (addPastMoneyLines). */
  endedJob?: true;
};

/** The side of the cards' four-way tax split a row's money lands on: after-tax and HSA money is
 *  never pre-tax. */
export function taxSideOf(taxTreatment: TaxTreatment): keyof TaxSideMoney {
  if (isTaxFree(taxTreatment)) return "taxFree";
  if (isAfterTaxTreatment(taxTreatment)) return "afterTax";
  return isHsaTreatment(taxTreatment) ? "hsa" : "preTax";
}

/** Adds one row's money to its group: its money so far, and its year-end. Its own money lands on its
 *  tax side in both. */
export function addRowMoney(
  entry: ContributionGroupEntry,
  row: { taxTreatment: TaxTreatment },
  soFar: MoneySoFar,
  yearEnd: AccountMoney,
) {
  const side = taxSideOf(row.taxTreatment);
  entry.ytd = addMoney(entry.ytd, soFar);
  entry.soFarKnown.push(soFar.known);
  entry.soFarBySide[side] += soFar.contributions;
  entry.blendedEmployee += yearEnd.contributions;
  entry.blendedMatch += yearEnd.employerMatch;
  entry.yearEndBySide[side] += yearEnd.contributions;
}

/** One person's groups, by groupKey. */
export function newCategoryMap() {
  return { categoryMap: new Map<string, ContributionGroupEntry>() };
}

/** A group's entry before its rows' money: its target, priority and labels are its first row's. */
export function newGroupEntry(
  group: ContributionGroup,
  row: Pick<
    ContributionAccountRow,
    "accountType" | "subType" | "targetAnnual" | "allocationPriority"
  >,
  isJoint = false,
): ContributionGroupEntry {
  const display = getDisplayConfig(row.accountType, row.subType);
  return {
    label: group.label,
    parentCategory: group.parentCategory,
    categoryKey: group.categoryKey,
    employee: 0,
    match: 0,
    limitMoney: NOTHING,
    matchAvailable: 0,
    preTax: 0,
    taxFree: 0,
    afterTax: 0,
    hsa: 0,
    nonPayroll: 0,
    payrollDeducted: 0,
    isJoint,
    hasDiscountBar: display.hasDiscountBar,
    employerMatchLabel: display.employerMatchLabel,
    targetAnnual: row.targetAnnual ? Number(row.targetAnnual) : null,
    allocationPriority: row.allocationPriority,
    priorYearAmount: 0,
    priorYearContributions: [],
    ytd: NOTHING,
    soFarKnown: [],
    blendedEmployee: 0,
    blendedMatch: 0,
    soFarBySide: noTaxSideMoney(),
    yearEndBySide: noTaxSideMoney(),
    performanceAccountIds: new Set<number>(),
    electedPercent: isJoint ? null : 0,
    bonus: 0,
    fullMatchShareOfPay: null,
  };
}

/** The sums a group's views are built from. */
export type ViewSums = Pick<
  ContributionGroupEntry,
  | "employee"
  | "match"
  | "bonus"
  | "blendedEmployee"
  | "blendedMatch"
  | "ytd"
  | "soFarKnown"
  | "priorYearAmount"
  | "priorYearContributions"
>;

/** One person's groups that share `categoryKey`'s IRS limit, added up: a 401(k) and a 403(b) have
 *  one (IRC 402(g)(3)), and so do a type's groups, one per parent. With no limit, the type's own. */
export function limitSums(
  categoryMap: Map<string, ContributionGroupEntry>,
  categoryKey: string,
): ViewSums {
  const sums: ViewSums = {
    employee: 0,
    match: 0,
    bonus: 0,
    blendedEmployee: 0,
    blendedMatch: 0,
    ytd: NOTHING,
    soFarKnown: [],
    priorYearAmount: 0,
    priorYearContributions: [],
  };
  const limitOf = (key: string) => getLimitGroup(key) ?? key;
  for (const d of categoryMap.values()) {
    if (limitOf(d.categoryKey) !== limitOf(categoryKey)) continue;
    // An ended job's line plans $0, and its money so far still fills the year's limit.
    sums.employee += d.endedJob
      ? d.blendedEmployee
      : d.limitMoney.contributions;
    sums.match += d.endedJob ? d.blendedMatch : d.limitMoney.employerMatch;
    sums.blendedEmployee += d.blendedEmployee;
    sums.blendedMatch += d.blendedMatch;
    sums.ytd = addMoney(sums.ytd, d.ytd);
    sums.soFarKnown.push(...d.soFarKnown);
    sums.priorYearAmount += d.priorYearAmount;
    sums.priorYearContributions.push(...d.priorYearContributions);
  }
  return sums;
}

/** Others' money on the person's limit (the other spouse's on a shared family HSA), as the cap
 *  pass holds it (`cap.othersShare`), read off their own rows. 0 when none of them is capped. */
export function othersOnLimit(rows: readonly LimitRow[]): number {
  const cap = ownCap(rows);
  return cap ? cap.othersShare : 0;
}

/** The limit the cap pass held a person's own rows to: an HSA's for its months, where the type's
 *  yearly limit counts all twelve. Null when none of them was held to one. */
export const heldLimit = (rows: readonly LimitRow[]): number | null => {
  const limit = ownCap(rows)?.limit;
  return limit == null ? null : roundToCents(limit);
};

type LimitRow = Pick<ContributionAccountRow, "ownership" | "cap">;
const ownCap = (rows: readonly LimitRow[]) =>
  rows.find((r) => r.ownership !== "joint" && r.cap)?.cap;

/** The projected, Year-End and year-to-date views of a group's (or a limit's) sums. `others`: money
 *  of others that counts toward the limit, this tax year's and so far; only a limit's room reads it. */
export function groupViews(
  sums: ViewSums,
  limit: number,
  salary: number,
  matchCountsTowardLimit: boolean,
  others = { thisYear: 0, soFar: 0 },
): Record<ViewMode, AccountViewMetrics> {
  return computeViewAwareAccountMetrics({
    projected: {
      employeeContrib:
        roundToCents(sums.employee) +
        roundToCents(sums.bonus) +
        others.thisYear,
      employerMatch: roundToCents(sums.match),
    },
    blended: {
      employeeContrib: roundToCents(sums.blendedEmployee) + others.thisYear,
      employerMatch: roundToCents(sums.blendedMatch),
    },
    ytdActual: {
      contributions: sums.ytd.contributions + others.soFar,
      employerMatch: sums.ytd.employerMatch,
    },
    limit,
    salary,
    matchCountsTowardLimit,
  });
}

/** A group's own figures, with the share and room of the limit it counts toward (limitSums). */
export function withLimitRoom(
  own: Record<ViewMode, AccountViewMetrics>,
  onLimit: Record<ViewMode, AccountViewMetrics>,
): Record<ViewMode, AccountViewMetrics> {
  const view = (mode: ViewMode): AccountViewMetrics => ({
    ...own[mode],
    fundingPct: onLimit[mode].fundingPct,
    fundingMissing: onLimit[mode].fundingMissing,
    pctOfSalaryToMax: onLimit[mode].pctOfSalaryToMax,
  });
  return {
    projected: view("projected"),
    blended: view("blended"),
    ytd: view("ytd"),
  };
}

export function contributionGroup(
  row: GroupRow,
  linkedAccountLabel: string | null | undefined,
): ContributionGroup {
  const ownSubType = hasOwnSubTypeDisplay(row.accountType, row.subType);
  const { label, identity } = groupName(row, linkedAccountLabel, ownSubType);
  const categoryKey =
    ownSubType && row.subType ? row.subType.toLowerCase() : row.accountType;
  return {
    label,
    parentCategory: row.parentCategory,
    categoryKey,
    groupKey: JSON.stringify([row.parentCategory, identity, categoryKey]),
  };
}

/** The name shown beside an overflow account's type: its sub-type's own
 *  label, else its label, else its sub-type; null when it has neither. */
export function contributionSubTypeLabel(
  row: Pick<GroupRow, "accountType" | "subType" | "label">,
): string | null {
  if (!isOverflowType(row.accountType) || !(row.subType || row.label))
    return null;
  return hasOwnSubTypeDisplay(row.accountType, row.subType)
    ? getDisplayConfig(row.accountType, row.subType).displayLabel
    : (row.label ?? row.subType);
}

/** Its type's label (a sub-type's own first, as ESPP). An overflow type takes the
 *  linked account's name (identity: its id), then "<label> Brokerage", then a
 *  brokerage of its own stored parent category. */
function groupName(
  row: GroupRow,
  linkedAccountLabel: string | null | undefined,
  ownSubType: boolean,
): { label: string; identity: string | number } {
  const named = (label: string) => ({ label, identity: label });
  const display = getDisplayConfig(row.accountType, row.subType);
  if (!isOverflowType(row.accountType) || ownSubType)
    return named(display.displayLabel);
  if (linkedAccountLabel)
    return {
      label: linkedAccountLabel,
      identity: row.performanceAccountId ?? linkedAccountLabel,
    };
  if (row.label) return named(`${row.label} Brokerage`);
  return named(
    isRetirementMoney(row.parentCategory)
      ? UNNAMED_BROKERAGE_LABEL.retirement
      : UNNAMED_BROKERAGE_LABEL.portfolio,
  );
}

/** A stored type this version doesn't know absorbs no overflow. */
function isOverflowType(accountType: string): boolean {
  return isKnownCategory(accountType) && isOverflowTarget(accountType);
}
