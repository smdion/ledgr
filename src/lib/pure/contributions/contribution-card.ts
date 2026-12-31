/** One group's card, a person's or a joint one: its entry's money, in cents. */
import { capMessage } from "@/lib/pure/contributions/contribution-caps";
import { medicareLimitNote } from "@/lib/config/display-labels/irs-limit-notes";
import { combinedCoverage } from "@/lib/pure/contributions/limit-coverage";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import type { ContributionGroupEntry } from "@/lib/pure/contributions/contribution-group";
import { soFarMarks } from "@/lib/pure/contributions/money-so-far";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";
import { taxSidesByView } from "@/lib/pure/contributions/tax-side-money";
import { roundToCents, sumBy } from "@/lib/utils/math";

/** The card of a group. `limitRows`: the rows its IRS limit judges (all of a person's of the type,
 *  or a joint group's own); `own`: its limit, its views and a person's prior-year room. */
export function contributionCard(
  groupKey: string,
  e: ContributionGroupEntry,
  limitRows: readonly ContributionAccountRow[],
  own: Pick<
    AccountTypeSnapshot,
    "limit" | "limitCoverage" | "views" | "priorYear" | "isMaxedOut"
  >,
): AccountTypeSnapshot {
  // A row the cap pass didn't hold has no overage.
  const caps = limitRows.flatMap((c) => (c.cap ? [c.cap] : []));
  const medicareStart = caps.find((cap) => cap.medicareStart)?.medicareStart;
  const employerMatch = roundToCents(e.match);
  const bonusContrib = roundToCents(e.bonus);
  const employeeContrib = roundToCents(e.employee) + bonusContrib;
  const hasTwoPays = e.jobIds.size > 1;
  return {
    accountType: e.label,
    groupKey,
    categoryKey: e.categoryKey,
    performanceAccountIds: [...e.performanceAccountIds],
    parentCategory: e.parentCategory,
    ...own,
    hsaCoverageType: combinedCoverage(
      limitRows.map((c) => c.hsaCoverageType ?? null),
    ),
    overBy: roundToCents(sumBy(caps, (cap) => cap.overBy)),
    // Rows with the same thing to fix say it once.
    capMessages: [...new Set(limitRows.map(capMessage))].filter(
      (m) => m !== null,
    ),
    ...(medicareStart && { medicareNote: medicareLimitNote(medicareStart) }),
    employeeContrib,
    employerMatch,
    // Never less than what is received.
    employerMatchAvailable: Math.max(
      employerMatch,
      roundToCents(e.matchAvailable),
    ),
    totalContrib: employeeContrib + employerMatch,
    limitMoney: {
      contributions: roundToCents(e.limitMoney.contributions),
      employerMatch: roundToCents(e.limitMoney.employerMatch),
    },
    // The payroll election as set up ("15% of pay"), not dollars ÷ salary: that ratio mixes in
    // bonus-check money and differs from what the household elects.
    currentPctOfSalary: hasTwoPays ? null : e.electedPercent,
    fullMatchPctOfSalary:
      hasTwoPays || e.fullMatchShareOfPay === null
        ? null
        : roundToCents(e.fullMatchShareOfPay * 100),
    taxSides: taxSidesByView(e),
    soFar: soFarMarks(e.soFarKnown),
    nonPayrollContrib: roundToCents(e.nonPayroll),
    payrollDeductedContrib: roundToCents(e.payrollDeducted),
    bonusContrib,
    isJoint: e.isJoint,
    hasDiscountBar: e.hasDiscountBar,
    employerMatchLabel: e.employerMatchLabel,
    targetAnnual: e.targetAnnual,
    ...(e.endedJob && { endedJob: true }),
  };
}
