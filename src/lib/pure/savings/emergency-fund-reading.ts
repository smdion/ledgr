/** The emergency fund reading: the fund and its months as the Savings Goals card and the
 *  Financial Checkup count them, the other savings goals, cash, and Retirement and Portfolio
 *  money kept apart, with what of the Retirement money can come out now without a penalty. */
import {
  isPortfolioParent,
  isRetirementParent,
} from "@/lib/config/account-types";
import { PORTFOLIO_TAX_TYPE_VALUES } from "@/lib/config/enum-values";
import { emptyTaxBucketMap } from "@/lib/config/tax-treatment-buckets";
import type { BudgetApiService } from "@/lib/config/budget-apps";
import { EMERGENCY_FUND_MONTHS } from "@/lib/config/milestones";
import { emergencyFund } from "@/lib/pure/advice/milestones/habits";
import type { MilestoneStatus } from "@/lib/pure/advice/milestones/milestones.types";
import { buildBuckets } from "@/lib/pure/accounts/tax-buckets/accessible-buckets";
import type { AccountAnalysisEntry } from "@/lib/pure/accounts/tax-buckets/tax-bucket-analysis";
import type { TaxBuckets } from "@/lib/pure/accounts/account-balances.types";
import { roundToCents, sumBy } from "@/lib/utils/math";
import { checkupMonthsOf } from "./efund";
import type { EFundResult } from "./efund.types";
import type { GoalStanding } from "./goal-projections";
import type { SavingsResult } from "./savings.types";

export type EmergencyFundReadingInput = {
  efund: EFundResult | null;
  /** The Budget column the fund's essentials come from; null with no Budget profile. */
  efundColumn: string | null;
  savings: SavingsResult;
  /** Each goal in `savings`, judged on its projection. */
  goalStandings: readonly GoalStanding[];
  emergencyGoalId: number | null;
  cash: {
    /** Null when no cash was ever entered. */
    amount: number | null;
    source: BudgetApiService | "manual";
    cacheAgeDays: number | null;
  };
  /** Tax Buckets' Retirement accounts today, each with its early access. */
  retirementAccounts: AccountAnalysisEntry[];
  /** The latest snapshot's money by parent category and tax bucket. */
  byParent: Record<string, TaxBuckets>;
  snapshotDate: string | null;
  notes: string[];
};

/** One parent's money by tax bucket (basis left out) and its total; null when it has none. */
function parentMoney(
  byParent: Record<string, TaxBuckets>,
  isParent: (parent: string) => boolean,
) {
  const own = Object.entries(byParent).filter(([parent]) => isParent(parent));
  if (own.length === 0) return null;
  const byTaxBucket = emptyTaxBucketMap();
  for (const t of PORTFOLIO_TAX_TYPE_VALUES)
    byTaxBucket[t] = roundToCents(sumBy(own, ([, b]) => b[t]));
  return {
    total: roundToCents(
      sumBy(PORTFOLIO_TAX_TYPE_VALUES, (t) => byTaxBucket[t]),
    ),
    byTaxBucket,
  };
}

/** The Checkup's word on the fund, or why it has none. */
export type EmergencyFundVerdict =
  Exclude<MilestoneStatus, "unknown" | "covered"> | "noEssentials" | "notSetUp";

export function emergencyFundReadingOf(input: EmergencyFundReadingInput) {
  const { efund, savings } = input;
  const months = checkupMonthsOf(efund);
  const essentials = efund ? efund.essentialMonthlyExpenses : null;
  const checkup = emergencyFund("emergencyFund", {
    efundMonths: months,
    efundEssentialMonthly: essentials,
  });
  // An unknown row names its reason by the milestone's own test: $0 essentials, else no goal.
  // ("covered" is the FI milestone's status only; this milestone never sets it.)
  const verdict: EmergencyFundVerdict =
    checkup.status !== "unknown" && checkup.status !== "covered"
      ? checkup.status
      : essentials === 0
        ? "noEssentials"
        : "notSetUp";
  const standingById = new Map(
    input.goalStandings.map(({ goalId, ...standing }) => [goalId, standing]),
  );
  const access = buildBuckets(input.retirementAccounts);
  const retirement = parentMoney(input.byParent, isRetirementParent);
  return {
    leads: months === null ? ("none" as const) : ("checkupMonths" as const),
    verdict: { kind: verdict },
    sentence: checkup.headline,
    nextStep: checkup.nextStep,
    checkup: {
      months,
      alert: checkup.alert,
      minMonths: EMERGENCY_FUND_MONTHS.min,
      fullMonths: EMERGENCY_FUND_MONTHS.full,
    },
    emergencyFund: efund && {
      balance: efund.rawBalance,
      selfLoans: efund.outstandingSelfLoans,
      trueBalance: efund.trueBalance,
      balanceWithRepay: efund.balanceWithRepay,
      currentMonths: efund.monthsCovered,
      repaidMonths: efund.monthsCoveredWithRepay,
      essentialMonthly: efund.essentialMonthlyExpenses,
      budgetColumn: input.efundColumn,
      targetMonths: efund.targetMonths,
      targetAmount: efund.targetAmount,
      neededAfterRepay: efund.neededAfterRepay,
    },
    savingsGoals: {
      totalSaved: savings.totalSaved,
      goals: savings.goals.map((g) => ({
        name: g.name,
        isEmergencyFund: g.goalId === input.emergencyGoalId,
        current: g.current,
        target: g.target,
        monthlyAllocation: g.monthlyAllocation,
        ...standingById.get(g.goalId)!,
      })),
    },
    cash: input.cash,
    // The total and its access split come from Tax Buckets' accounts, so they sum; the
    // tax-bucket split is the latest snapshot's own.
    retirement: retirement && {
      ...retirement,
      total: roundToCents(access.householdTotal),
      accessibleNow: access.householdAccessible,
      locked: access.householdLocked,
      notJudged: access.householdExcluded,
    },
    portfolio: parentMoney(input.byParent, isPortfolioParent),
    snapshotDate: input.snapshotDate,
    notes: input.notes,
  };
}

export type EmergencyFundReading = ReturnType<typeof emergencyFundReadingOf>;
