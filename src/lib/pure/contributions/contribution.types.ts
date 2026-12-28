/** calculateContributions' input and result: each account's year of contributions and match,
 *  and their totals. */

import type { ContributionAccountInput } from "../paycheck/paycheck.types";

export type ContributionInput = {
  contributionAccounts: ContributionAccountInput[];
  limits: Record<string, number>;
  asOfDate: Date;
};

export type ContributionResult = {
  totalAnnualContributions: number; // employee + employer
  totalEmployeeOnly: number; // employee contributions only
  accounts: {
    name: string;
    group: string;
    annualContribution: number;
    employerMatch: number;
  }[];
  warnings: string[];
};
