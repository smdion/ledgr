import type { calculateContributions } from "@/lib/pure/contributions/contribution-totals";
import type {
  AccountViewMetrics,
  ViewAwareTotals,
} from "@/lib/pure/contributions/view-metrics";
import type { AccountMoney } from "./account-money-shares";
import type { ViewMode } from "./view-mode";
import type { SoFarMarks } from "./money-so-far";
import type { TaxSideMoney } from "./tax-side-money";

export type AccountTypeSnapshot = {
  accountType: string; // display label (e.g. '401(k)','ESPP', 'Long Term Brokerage')
  groupKey: string; // the group's identity (contributionGroup): one label under two parents is two groups
  categoryKey: string; // base config key for color and IRS limit (e.g. 'brokerage' for all brokerage sub-types, 'espp' for ESPP)
  parentCategory: string; // 'Retirement' or 'Portfolio' — from DB parentCategory column
  limit: number; // 0: the type has none
  householdLimit?: number; // on a joint card: the limit group's household limit, which everyone's money counts against
  limitCoverage: string | null; // the HSA coverage `limit` is sized at (a person's: Family on a shared limit)
  /** The rows' own HSA coverage (family if any has it), not the limit's; null if none or not HSA. */
  hsaCoverageType: string | null;
  overBy: number; // how much the configured contributions are over the IRS limit (the figures show the capped amounts)
  capMessages: string[]; // what to fix on this type's contributions (capMessage), if anything
  medicareNote?: string; // why `limit` is lower, when Medicare takes months off it (medicareLimitNote)
  employeeContrib: number;
  employerMatch: number;
  /** The full match at the plan's cap: employerMatch when nothing is left on the table (FOO step 2). */
  employerMatchAvailable: number;
  totalContrib: number; // employee + employer: the plan all year, as the Projected view shows it
  /** What the year's limit counts of this card: money in, and the plan on the checks left. */
  limitMoney: AccountMoney;
  views: Record<ViewMode, AccountViewMetrics>;
  soFar: SoFarMarks; // what is known of the `ytd` view's money
  isMaxedOut: boolean; // the money so far on its limit (limitSums) fills it, none of it estimated
  /** The percent-of-pay election (whole number, e.g. 15); null for fixed-amount contributions. */
  currentPctOfSalary: number | null;
  /** The percent of pay (whole number) that gets the full employer match;
   *  null when the match doesn't depend on the contribution rate. */
  fullMatchPctOfSalary: number | null;
  taxSides: Record<ViewMode, TaxSideMoney>; // each view's own money by tax side
  /** Contributions not deducted from the paycheck (IRA, manually-funded brokerage/HSA), as
   *  buildContribAccounts' isPayrollDeducted. Not tax treatment: a Roth 401k is not here. */
  nonPayrollContrib: number;
  /** The complement of nonPayrollContrib: taken from the paycheck, whatever its tax treatment. */
  payrollDeductedContrib: number;
  bonusContrib: number; // estimated 401k from bonus
  isJoint: boolean;
  hasDiscountBar: boolean; // config-driven: ESPP-style discount bar rendering
  employerMatchLabel: string; // config-driven: 'match' or 'disc.' etc.
  targetAnnual: number | null; // user's self-imposed annual target (null = no target)
  performanceAccountIds: number[]; // the tracked accounts this row's contributions feed: joins it to live status
  /** Only on the line of an ended job, or of a contribution switched off (addPastMoneyLines),
   *  which plans $0. */
  endedJob?: true;
  priorYear?: {
    amount: number; // total designated for prior tax year across this type's groups
    limit: number; // prior year's IRS limit
    remaining: number; // room left in prior year
    contribs: { id: number; amount: number }[]; // per-contrib breakdown for inline editing
  };
};

/** Per-raw-contrib computed data: consumers (the Paycheck page) read it, not re-deriving it. */
export type PerContributionData = {
  contribId: number;
  /** The row's employer match in each view, as its card on Contributions counts it. */
  employerMatch: Record<ViewMode, number>;
  /** The money its yearly limit counts, the bonus check's included, and that money's match: the
   *  same in every view. With no limit on the row, a full year at its rate. */
  annualAmount: number;
  employerMatchAnnual: number;
  limit: number; // resolved IRS limit (with coverage variant + catchup); 0 as on the card
  siblingAnnualTotal: number; // the person's other rows in the limit group, plus others' money on a shared limit
  limitGroup: string | null;
  priorYear?: {
    amount: number; // designated for prior tax year
    limit: number; // prior year's IRS limit
    remaining: number; // room left in prior year
  };
};

export type PersonSnapshot = {
  person: { id: number; name: string };
  /** The pay fields count every job held today (paidJobsToday). Null, as totalCompensation: the
   *  person's job has no pay recorded. */
  salary: number | null;
  /** This tax year's pay: each job's salary, bonus and cash other pay on its checks this year (the cap pass's `totalComp`). */
  totalCompensation: number | null;
  bonusGross: number;
  /** The checks are those of the job Paycheck shows. */
  checksThisYear: number; // its checks this tax year: the per-paycheck divisor
  checksLeft: number;
  /** What each of its checks has left for more payroll money (roomPerCheck). */
  checkRoom: number | null;
  accountTypes: AccountTypeSnapshot[];
  perContribData: PerContributionData[];
  totals: {
    views: Record<ViewMode, ViewAwareTotals>;
    /** Money in so far this year (money-so-far.ts), and the employer's. */
    ytdActualRetirement: number;
    ytdActualPortfolio: number;
    ytdActualRetirementMatch: number;
    ytdActualPortfolioMatch: number;
  };
  result: ReturnType<typeof calculateContributions> | null;
};
