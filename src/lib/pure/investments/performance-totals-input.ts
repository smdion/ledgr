/** What `performanceTotals` reads, from the rows as the tables store them. */
import {
  isRetirementMoney,
  type isRetirementParent,
} from "../../config/account-types";
import { accountTypeToPerformanceCategory } from "../../config/display-labels/performance";
import { toNumber } from "../../utils/numbers";
import {
  buildPerfAccountLookups,
  getEffectiveCategory,
} from "./annual-rollups";
import type {
  AccountYear,
  HistoryYear,
  LifetimeTotals,
  performanceTotals,
  YearFigures,
} from "./performance-totals";

type ParentCategory = Parameters<typeof isRetirementParent>[0];

/** An account's record of a year, as stored. */
export type StoredRecord = Record<keyof YearFigures, string> & {
  id: number;
  year: number;
  performanceAccountId: number | null;
  institution: string;
  accountLabel: string;
  parentCategory: ParentCategory;
};

/** A history row, as stored. */
type StoredHistory = Record<keyof YearFigures | keyof LifetimeTotals, string> &
  Pick<HistoryYear, "year" | "category"> & { annualReturnPct: string | null };

type TrackedAccount = {
  id: number;
  accountType: Parameters<typeof accountTypeToPerformanceCategory>[0];
  parentCategory: ParentCategory;
};

/** A row's eight figures as numbers. */
export const figuresOf = (
  r: Record<keyof YearFigures, string | number | null>,
): YearFigures => ({
  beginningBalance: toNumber(r.beginningBalance),
  totalContributions: toNumber(r.totalContributions),
  yearlyGainLoss: toNumber(r.yearlyGainLoss),
  endingBalance: toNumber(r.endingBalance),
  employerContributions: toNumber(r.employerContributions),
  distributions: toNumber(r.distributions),
  fees: toNumber(r.fees),
  rollovers: toNumber(r.rollovers),
});

/** `accounts` are the tracked accounts, closed ones too; each record's is among them. */
export function totalsInput(
  records: readonly StoredRecord[],
  history: readonly StoredHistory[],
  accounts: TrackedAccount[],
): Parameters<typeof performanceTotals>[0] {
  const lookups = buildPerfAccountLookups(accounts);
  return {
    records: records.map((r): AccountYear => ({
      year: r.year,
      category: getEffectiveCategory(r, lookups),
      isRetirement: isRetirementMoney(r.parentCategory),
      ...figuresOf(r),
    })),
    history: history.map((h): HistoryYear => ({
      year: h.year,
      category: h.category,
      ...figuresOf(h),
      lifetimeGains: toNumber(h.lifetimeGains),
      lifetimeContributions: toNumber(h.lifetimeContributions),
      lifetimeMatch: toNumber(h.lifetimeMatch),
      annualReturnPct:
        h.annualReturnPct === null ? null : toNumber(h.annualReturnPct),
    })),
    accounts: accounts.map((a) => ({
      category: accountTypeToPerformanceCategory(a.accountType),
      isRetirement: isRetirementMoney(a.parentCategory),
    })),
  };
}
