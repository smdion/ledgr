/** What a person's contribution snapshot is figured from. */
import type { contributionPay } from "@/lib/pure/household/compensation";
import type { ContributionAccountRow } from "./contribution-account-row";
import type { JobForPaycheckInput } from "@/lib/pure/paycheck/paycheck-input";
import type { PayCalendarDay } from "@/lib/utils/date";
import type { isOnPersonCards } from "./row-pay";

/** An account type's IRS limit for the person at a coverage. 0: the type has none. Null: the year's
 *  tax data lacks it. */
export type LimitResolver = (
  accountType: string,
  hsaCoverageType: string | null,
) => number | null;

/** contributionAccountsFor's input, by name: several of its figures share a
 *  type (this year's and last year's IRS limits; age and periods per year),
 *  so a positional swap would compile and move a figure. */
export type PersonContributionAccountsInput<R extends ContributionAccountRow> =
  {
    effectiveContributions: R[];
    /** Every job of the household: whose cards a row is on (isOnPersonCards). */
    jobs: Parameters<typeof isOnPersonCards>[2];
    /** Null: the person has no current job with pay. */
    activeJob:
      | ({
          id: number;
          bonusMonth?: number | null;
          bonusDayOfMonth?: number | null;
        } & Pick<
          JobForPaycheckInput,
          | "payPeriod"
          | "anchorPayDate"
          | "startDate"
          | "endDate"
          | "salaryDivisor"
        >)
      | null;
    person: { id: number; dateOfBirth: string };
    /** The job's contributionPay: base salary and the bonus. */
    pay: ReturnType<typeof contributionPay>;
    asOfDate: PayCalendarDay;
    /** Payroll contribution basis (pay.salary). */
    salary: number;
    periodsPerYear: number;
    /** This year's IRS limits. */
    limitsRecord: Record<string, number>;
    /** Age at Dec 31 of the tax year (`ageInYearOf`): catch-up limits. */
    age: number;
    /** Last year's IRS limits (prior-year contributions). */
    priorYearLimitsRecord: Record<string, number>;
  };
