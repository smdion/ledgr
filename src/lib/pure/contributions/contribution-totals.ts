/** Each account's year of contributions and employer match, and the totals with and without match. */
import type {
  ContributionInput,
  ContributionResult,
} from "./contribution.types";
import { roundToCents, sumBy } from "../../utils/math";

export function calculateContributions(
  input: ContributionInput,
): ContributionResult {
  const warnings: string[] = [];
  const accounts = input.contributionAccounts.map((ca) => ({
    name: ca.name,
    group: ca.group,
    annualContribution: roundToCents(ca.annualContribution),
    employerMatch: roundToCents(ca.employerMatch),
  }));

  // Total includes both employee and employer contributions across all accounts
  const totalAnnualContributions = roundToCents(
    sumBy(accounts, (a) => a.annualContribution + a.employerMatch),
  );
  const totalEmployeeOnly = roundToCents(
    sumBy(accounts, (a) => a.annualContribution),
  );

  return {
    totalAnnualContributions,
    totalEmployeeOnly,
    accounts,
    warnings,
  };
}
