/** One joint group's card, from its group entry and its rows (jointAccountRows). */
import type { AccountMoney } from "./account-money-shares";
import type { ContributionGroupEntry } from "./contribution-group";
import { capMessage } from "@/lib/pure/contributions/contribution-caps";
import { resolveIrsLimit } from "@/lib/pure/contributions/irs-limits";
import { combinedCoverage } from "@/lib/pure/contributions/limit-coverage";
import type { AccountViewMetrics } from "@/lib/pure/contributions/view-metrics";
import { roundToCents, sumBy } from "@/lib/utils/math";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";

/** A joint group while its rows are read. */
export type JointGroup = {
  entry: ContributionGroupEntry;
  rows: ContributionAccountRow[];
  /** What its card shows as so far: rows' shares, and the whole planned year of rows with none. */
  soFar: AccountMoney;
};

const viewOf = (employee: number, match: number): AccountViewMetrics => ({
  employeeContrib: roundToCents(employee),
  employerMatch: roundToCents(match),
  totalContrib: roundToCents(employee + match),
  fundingPct: 0,
  fundingMissing: 0,
  pctOfSalaryToMax: null,
});

/** The group's card. A joint group has no salary, bonus, prior year or room, so its views
 *  are its money alone; its limit reads the rows' limit coverages (`coverageOf`) combined. */
export function jointGroupSnapshot(
  groupKey: string,
  { entry: e, rows, soFar }: JointGroup,
  coverageOf: (row: ContributionAccountRow) => string | null,
  householdAge: number,
  limitsRecord: Record<string, number>,
): AccountTypeSnapshot {
  const c = rows[0]!;
  const limitCoverage = combinedCoverage(rows.map(coverageOf));
  // A row the cap pass didn't hold has no overage.
  const caps = rows.flatMap((r) => (r.cap ? [r.cap] : []));
  return {
    accountType: e.label,
    groupKey,
    categoryKey: e.categoryKey,
    parentCategory: e.parentCategory,
    overBy: roundToCents(sumBy(caps, (cap) => cap.overBy)),
    capMessages: rows.map(capMessage).filter((m) => m !== null),
    hsaCoverageType: combinedCoverage(
      rows.map((r) => r.hsaCoverageType ?? null),
    ),
    limitCoverage,
    limit: resolveIrsLimit(
      c.accountType,
      householdAge,
      limitCoverage,
      limitsRecord,
    ),
    employeeContrib: roundToCents(e.employee),
    employerMatch: roundToCents(e.match),
    employerMatchAvailable: roundToCents(e.matchAvailable),
    totalContrib: roundToCents(e.employee + e.match),
    views: {
      projected: viewOf(e.employee, e.match),
      blended: viewOf(e.blendedEmployee, e.blendedMatch),
      ytd: viewOf(soFar.contributions, soFar.employerMatch),
    },
    ytdDataStale: false,
    currentPctOfSalary: null,
    fullMatchPctOfSalary: null,
    performanceAccountIds: [...e.performanceAccountIds],
    tradContrib: roundToCents(e.trad),
    taxFreeContrib: roundToCents(e.taxFree),
    afterTaxContrib: roundToCents(e.afterTax),
    hsaContrib: roundToCents(e.hsa),
    nonPayrollContrib: roundToCents(e.nonPayroll),
    payrollDeductedContrib: roundToCents(e.payrollDeducted),
    bonusContrib: 0,
    isJoint: true,
    hasDiscountBar: e.hasDiscountBar,
    employerMatchLabel: e.employerMatchLabel,
    targetAnnual: e.targetAnnual,
    allocationPriority: e.allocationPriority,
  };
}
