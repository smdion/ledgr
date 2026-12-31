/** Which Performance category an account's year record counts in. */

import { isRetirementMoney } from "../../config/account-types";
import {
  accountTypeToPerformanceCategory,
  PERF_CATEGORY_ALL,
  PERF_CATEGORY_RETIREMENT,
  type PerfCategory,
} from "../../config/display-labels/performance";

/** A total's category, as a history row stores it: a performance category or the
 *  "Portfolio" rollup. Text, so any string a row holds. */
export type AnnualCategory = string;

/** parent_category as a row holds it ("Retirement" or "Portfolio" by the
 *  column's check), read as text. */
export type StoredParentCategory = string;

/** The performance_accounts columns these helpers read; a schema row fits
 *  (the account type is what the category lookup takes). */
type PerfAccountRef = {
  id: number;
  accountType: Parameters<typeof accountTypeToPerformanceCategory>[0];
};

export function buildPerfAccountLookups<P extends PerfAccountRef>(
  perfAccounts: P[],
) {
  return new Map(perfAccounts.map((pa) => [pa.id, pa]));
}

export function resolveMaster<P extends PerfAccountRef>(
  a: {
    id: number;
    performanceAccountId: number | null;
    institution: string;
    accountLabel: string;
  },
  byId: Map<number, P>,
): P {
  if (a.performanceAccountId == null) {
    throw new Error(
      `account_performance.id=${a.id} (${a.institution}:${a.accountLabel}) has null performanceAccountId`,
    );
  }
  const master = byId.get(a.performanceAccountId);
  if (!master) {
    throw new Error(
      `account_performance.id=${a.id} references missing performance_account.id=${a.performanceAccountId}`,
    );
  }
  return master;
}

/** The rollup category an account row belongs to — from its account type,
 *  never its parentCategory (Retirement is a read-time rollup, not a row). */
export function getEffectiveCategory(
  a: {
    id: number;
    performanceAccountId: number | null;
    institution: string;
    accountLabel: string;
  },
  byId: Map<number, PerfAccountRef>,
): PerfCategory {
  return accountTypeToPerformanceCategory(
    resolveMaster(a, byId).accountType,
  ) as PerfCategory;
}

/** Whether an account's row counts in a Performance category's row, the
 *  Retirement and Portfolio rollups included. */
export function inPerformanceCategory(
  account: {
    accountType: string | null;
    parentCategory: Parameters<typeof isRetirementMoney>[0];
  },
  category: AnnualCategory,
): boolean {
  if (category === PERF_CATEGORY_ALL) return true;
  if (category === PERF_CATEGORY_RETIREMENT)
    return isRetirementMoney(account.parentCategory);
  return accountTypeToPerformanceCategory(account.accountType) === category;
}
