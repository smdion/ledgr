import { safeDivide, roundToCents } from "@/lib/utils/math";
import {
  getDisplayGroup,
  type AccountCategory,
  isPayrollFicaExemptCategory,
} from "@/lib/config/account-types";
import type { ContributionAccountInput } from "@/lib/pure/paycheck/paycheck.types";
import {
  type CapPassed,
  computeValue,
} from "@/lib/pure/contributions/contribution-caps";
import {
  computeAnnualContribution,
  fractionFromPercent,
} from "@/lib/pure/contributions/contribution-amount";
import {
  bonusCheckContribution,
  isPaidThroughPayroll,
} from "@/lib/pure/paycheck/bonus";
import { payrollFicaExemptCap } from "@/lib/pure/contributions/irs-limits";
import type { CheckBasis } from "@/lib/pure/paycheck/year-paydays";
import { coveredChecks } from "./row-checks";
import {
  matchPayGroupsWithBonus,
  matchGroupKey,
  computeGroupedEmployerMatch,
  matchDeferralRoom,
} from "@/lib/pure/contributions/employer-match";
import { groupableMatchRow } from "@/lib/pure/contributions/groupable-match-row";
import { annualContributionWithBonus } from "@/lib/pure/contributions/contribution-rows";
import type { PaycheckContributionRow } from "@/lib/pure/contributions/paycheck-contribution-row";

/** A year's lines, each row's money from the bank (`fromBank`) on a line of its own outside payroll:
 *  no check takes it, and the return deducts an HSA's. */
export function withBankLines(
  lines: readonly ContributionAccountInput[],
  rows: readonly ({ id: number } & CapPassed)[],
): ContributionAccountInput[] {
  const fromBank = new Map(rows.map((r) => [r.id, r.fromBank]));
  return lines.flatMap((line) => {
    const amount = line.id === undefined ? undefined : fromBank.get(line.id);
    if (amount === undefined) return [line];
    const bankLine: ContributionAccountInput = {
      ...line,
      annualContribution: amount,
      perPeriodContribution: 0,
      rateOfGross: null,
      isPayrollDeducted: false,
      fromBonus: false,
      employerMatch: 0,
      employerMatchOnBonus: 0,
      ficaExemptAnnualCap: null,
    };
    return [line, bankLine];
  });
}

/** A year's lines with each payroll line set to what its paid checks have put in: the year's one
 *  value averages those checks with the ones to come, which may be at another rate. A line with no
 *  yearly limit has no known money in and stays as it is. */
export function withMoneyIn(
  lines: readonly ContributionAccountInput[],
  rows: readonly ({ id: number } & CapPassed)[],
  paid: { checks: number; bonusGross: number },
): ContributionAccountInput[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return lines.map((line) => {
    const row = line.id === undefined ? undefined : byId.get(line.id);
    if (!line.isPayrollDeducted || !row?.cap || row.yearValue === undefined)
      return line;
    const { cap, fromBank } = row;
    const fromChecks = fromBank ? cap.moneyIn - fromBank : cap.moneyIn;
    const onPaidChecks =
      line.perPeriodContribution * paid.checks +
      bonusCheckContribution(line, paid.bonusGross);
    const share = safeDivide(fromChecks, onPaidChecks, 1);
    return {
      ...line,
      annualContribution: line.annualContribution * share,
      perPeriodContribution: line.perPeriodContribution * share,
      rateOfGross: line.rateOfGross === null ? null : line.rateOfGross * share,
    };
  });
}

/** ContributionAccountInput[] from DB rows for a job and person, each match group's match figured
 *  on its rows together (computeGroupedEmployerMatch) within the group's IRS room (matchDeferralRoom). */
export function buildContribAccounts(
  jobContributions: (PaycheckContributionRow & CapPassed)[],
  personalContributions: (PaycheckContributionRow & CapPassed)[],
  salary: number,
  basis: CheckBasis,
  /** The year's limits and the person's age at Dec 31: each account's FICA-exempt cap (payrollFicaExemptCap)
   *  and the pay its match counts (401(a)(17)). Required, so no caller treats exempt payroll money as FICA wages. */
  ficaContext: { limits: Record<string, number>; ageAtYearEnd: number | null },
  /** The job's bonus (contributionPay). Each account takes its share only when set to (fromBonus);
   *  its match counts it the same way (matchPayGroupsWithBonus). */
  bonusGross = 0,
): ContributionAccountInput[] {
  const allContributions = [...jobContributions, ...personalContributions];
  const bonusGroups = matchPayGroupsWithBonus(allContributions);
  const matchPay = (c: (typeof allContributions)[number]) =>
    salary + (bonusGroups.has(matchGroupKey(c)) ? bonusGross : 0);

  const annualById = new Map<number, number>();
  for (const c of allContributions) {
    annualById.set(
      c.id,
      computeAnnualContribution(
        c.contributionMethod,
        computeValue(c),
        salary,
        basis.periodsPerYear,
      ),
    );
  }

  type Row = (typeof allContributions)[number];
  const roomOf = matchDeferralRoom(allContributions);
  const groupedMatch = (
    annualOf: (c: Row) => number,
    payOf: (c: Row) => number,
  ) =>
    computeGroupedEmployerMatch(
      allContributions.map((c) =>
        groupableMatchRow(c, annualOf(c), payOf(c), roomOf(c)),
      ),
      ficaContext.limits,
    );
  const matchByRow = groupedMatch(
    (c) =>
      annualContributionWithBonus(
        c,
        { salary, bonusGross },
        basis.periodsPerYear,
      ),
    matchPay,
  );

  // The same match on regular paychecks alone: the difference is the bonus check's deferral's.
  const baseMatchByRow =
    bonusGroups.size > 0 && bonusGross > 0
      ? groupedMatch(
          (c) => annualById.get(c.id)!,
          () => salary,
        )
      : matchByRow;

  const accounts = allContributions.map((c) => {
    const contributionValue = computeValue(c);
    const annual = annualById.get(c.id)!;
    const covered = coveredChecks(c, basis);
    const perPeriod =
      c.contributionMethod === "fixed_per_period"
        ? contributionValue
        : safeDivide(annual, covered, 0);

    const match = matchByRow.get(c.id)!;

    const group = getDisplayGroup(c.accountType as AccountCategory);
    const isPayrollDeducted = isPaidThroughPayroll(c);

    return {
      id: c.id,
      name: c.subType || c.label || c.accountType,
      // What a year of every payday takes: 27 checks' in a year of 27.
      annualContribution: roundToCents(
        annual * safeDivide(basis.paydays, covered, 1),
      ),
      perPeriodContribution: roundToCents(perPeriod),
      rateOfGross:
        c.contributionMethod === "percent_of_salary"
          ? fractionFromPercent(contributionValue)
          : null,
      taxTreatment: c.taxTreatment,
      isPayrollDeducted,
      fromBonus: c.fromBonus === true,
      group,
      employerMatch: roundToCents(match.matchAnnual),
      employerMatchOnBonus: roundToCents(
        match.matchAnnual - baseMatchByRow.get(c.id)!.matchAnnual,
      ),
      employerMatchAvailable: roundToCents(match.matchAvailableAnnual),
      fullMatchShareOfPay: match.fullMatchShareOfPay,
      employerMatchTaxTreatment: match.employerMatchTaxTreatment,
      // A capped row's payroll money is within the IRS limit less employer money: all exempt.
      ficaExemptAnnualCap: !isPayrollDeducted
        ? null
        : c.cap && isPayrollFicaExemptCategory(c.accountType)
          ? Infinity
          : payrollFicaExemptCap(
              c.accountType,
              ficaContext.ageAtYearEnd,
              c.hsaCoverageType ?? null,
              ficaContext.limits,
              match.matchAnnual,
            ),
    };
  });
  return accounts;
}
