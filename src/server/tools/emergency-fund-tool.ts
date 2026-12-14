/** The chat's emergency fund tool: the one emergency fund reading, what money the household
 *  could reach in an emergency, each part as its page shows it and never added together. */
import { z } from "zod/v4";
import type { EmergencyFundReading } from "@/lib/pure/savings/emergency-fund-reading";
import { figure, table, type Meaning } from "./figures";
import { LABEL_LIMIT, untrusted, untrustedAll } from "./privacy";
import { defineTool } from "./registry";

const SNAPSHOT =
  "from the latest portfolio snapshot (`snapshotDate`), in dollars of that day";
const IN_CASH =
  "A savings goal's balance is held in cash, so it is part of `cash`: never add the two.";
const LENT =
  "It counts the emergency fund at With Repay: money lent out of the fund counts as if it were back, though it is not there today.";

const M = {
  checkupMonths: {
    label: "Emergency Fund (Financial Checkup)",
    means:
      "Months of essential spending the emergency fund covers, counting its self-loans as repaid (Repaid Months): the Financial Checkup's Emergency Fund row. Null: no emergency fund goal, or no essential spending set.",
    glossary: "Emergency fund",
    calculation: "HH-33",
  },
  alert: {
    label: "Checkup warning",
    means:
      "True when the Financial Checkup marks the Emergency Fund row as a warning.",
  },
  minMonths: {
    label: "Checkup target",
    means:
      "The Financial Checkup counts the fund as reached at this many months.",
  },
  fullMonths: {
    label: "Fully stocked",
    means:
      "The Financial Checkup calls the fund fully stocked at this many months.",
  },
  balance: {
    label: "Current Fund",
    means: `The emergency fund's balance today, as its savings goal records it. ${IN_CASH}`,
  },
  selfLoans: {
    label: "Self-Loan",
    means:
      "Money lent out of the emergency fund and still owed back to it. It is lent out, so it is not money to reach today.",
  },
  trueBalance: {
    label: "True Balance",
    means:
      "The Savings page's Emergency Fund True Balance: the same as Current Fund. Money lent out is already gone from the recorded balance, so nothing is taken off it.",
  },
  balanceWithRepay: {
    label: "With Repay",
    means:
      "Current Fund plus Self-Loan, counting lent money as if it were back: the Savings Goals card's With Repay, and the Total Saved card's Emergency Fund line.",
  },
  currentMonths: {
    label: "Current Months",
    means:
      "Current Fund divided by Essentials a month: the Savings Goals card's Current Months. Null with no essential spending set.",
    calculation: "HH-33",
  },
  repaidMonths: {
    label: "Repaid Months",
    means:
      "With Repay divided by Essentials a month: the months the Financial Checkup counts.",
    calculation: "HH-33",
  },
  essentialMonthly: {
    label: "Essentials a month",
    means:
      "The Budget items marked essential, a month, in `budgetColumn`: what every months figure here divides by.",
  },
  targetMonths: {
    label: "Target months",
    means: "The household's own target for the fund, in months of essentials.",
  },
  targetAmount: {
    label: "Target",
    means: "Target months times Essentials a month.",
  },
  neededAfterRepay: {
    label: "Needed",
    means:
      "Target less With Repay: above zero is still needed, below zero is ahead of the target. Null with no essential spending set.",
  },
  totalSaved: {
    label: "Total Saved",
    means: `Every active savings goal's balance added up: the Savings page's Total Saved. ${LENT} ${IN_CASH}`,
    calculation: "HH-32",
  },
  cash: {
    label: "Cash",
    means:
      "Cash today as the Net Worth page counts it: the budget app's checking, savings and cash accounts, else the cash amount entered in Ledgr (`source` manual). The savings goals' balances are part of it, not extra to it. Money lent out of the emergency fund (Self-Loan) is not in it.",
  },
  cacheAgeDays: {
    label: "Cash read",
    means:
      "Days since the budget app's balances were fetched. Null: entered in Ledgr.",
  },
  retirementTotal: {
    label: "Retirement accounts",
    means: `Retirement money: every account whose parent category is Retirement, ${SNAPSHOT}. It is Tax Buckets' Total across these buckets.`,
    glossary: "Retirement vs Portfolio money",
    calculation: "RET-27",
  },
  accessibleNow: {
    label: "Accessible now",
    means:
      "The part of Retirement money that can come out today without the early-withdrawal penalty, as Tax Buckets counts it (such as Roth contributions or a plan the Rule of 55 frees). Income tax can still apply.",
    calculation: "RET-19",
  },
  locked: {
    label: "Locked",
    means:
      "Retirement money that can't come out today without the early-withdrawal penalty, given each account's withdrawal order (Tax Buckets' Locked).",
    calculation: "RET-19",
  },
  notJudged: {
    label: "Not judged",
    means:
      "Retirement money no early-access rule could be applied to (such as an account with no owner among the people, or with no linked account): neither accessible nor locked.",
  },
  portfolioTotal: {
    label: "Portfolio money",
    means: `Every account whose parent category is Portfolio (savings outside retirement accounts, such as a brokerage account), ${SNAPSHOT}. No early-withdrawal penalty applies; selling can owe capital gains tax.`,
    glossary: "Retirement vs Portfolio money",
    calculation: "RET-27",
  },
} satisfies Record<string, Meaning>;

const EARLY = "What can come out today without a penalty is in Accessible now.";
const BUCKET_LEGEND = {
  preTax: {
    label: "Traditional",
    means: `Pre-tax in, tax at withdrawal as ordinary income. ${EARLY}`,
  },
  taxFree: {
    label: "Roth",
    means: `After-tax in, tax-free growth, tax-free at a qualified withdrawal. ${EARLY}`,
  },
  hsa: {
    label: "HSA",
    means:
      "Pre-tax in, tax-free out for qualified medical costs. For a medical emergency it can come out with no tax and no penalty, even when counted as Locked or Not judged.",
  },
  afterTax: {
    label: "After-tax / Brokerage",
    means: "After-tax in, capital gains tax on growth.",
  },
} satisfies Record<string, Meaning>;

const GOAL_LEGEND = {
  isEmergencyFund: {
    label: "Emergency fund",
    means:
      "True for the emergency fund goal, whose balance here is With Repay: lent money counted as if it were back.",
  },
  current: { label: "Balance", means: "The goal's balance today." },
  target: { label: "Target", means: "The goal's target balance." },
  monthlyAllocation: {
    label: "Monthly",
    means: "What the active Budget profile puts toward the goal each month.",
  },
  monthsToTarget: {
    label: "Months to target",
    means:
      "Months at Monthly until the goal reaches its target. Null: no date.",
  },
} satisfies Partial<Record<string, Meaning>>;

/** One parent's money by tax bucket, with its legend. */
const bucketsOf = (byTaxBucket: Record<keyof typeof BUCKET_LEGEND, number>) =>
  table(BUCKET_LEGEND, [byTaxBucket]);

function fundOf(fund: NonNullable<EmergencyFundReading["emergencyFund"]>) {
  return {
    balance: figure(fund.balance, M.balance),
    selfLoans: figure(fund.selfLoans, M.selfLoans),
    trueBalance: figure(fund.trueBalance, M.trueBalance),
    balanceWithRepay: figure(fund.balanceWithRepay, M.balanceWithRepay),
    currentMonths: figure(fund.currentMonths, M.currentMonths),
    repaidMonths: figure(fund.repaidMonths, M.repaidMonths),
    essentialMonthly: figure(fund.essentialMonthly, M.essentialMonthly),
    budgetColumn:
      fund.budgetColumn === null
        ? null
        : untrusted(fund.budgetColumn, LABEL_LIMIT),
    targetMonths: figure(fund.targetMonths, M.targetMonths),
    targetAmount: figure(fund.targetAmount, M.targetAmount),
    neededAfterRepay: figure(fund.neededAfterRepay, M.neededAfterRepay),
  };
}

export const emergencyFund = defineTool({
  name: "emergency_fund",
  description:
    "Call this for money the household could reach in an emergency, the emergency fund and how many months it covers, savings goals, cash, or how much of the money is Retirement and how much Portfolio. Lead with `pageSays`, the Financial Checkup's own words, and give `nextStep` when it isn't null. `verdict`: reached, behind, noEssentials (no essential spending is set, so no months: say so) or notSetUp (no emergency fund goal: say so). Two months figures differ on purpose: Current Months is the fund's balance today, the Checkup's (Repaid Months) counts money lent out of the fund as if it were back; name the one you give. The emergency fund money to reach today is Current Fund: Self-Loan money is lent out. Give each part on its own with its meaning: the savings goals sit inside `cash`, Retirement and Portfolio money are kept apart, and Ledgr shows no total of them. `retirement` or `portfolio` is null when the household holds no such money. Each figure carries its meaning.",
  input: z.strictObject({}),
  procedure: "projection.readings.getEmergencyFund",
  args: () => undefined,
  shape: (reading) => ({
    ready: true as const,
    pageSays: reading.sentence,
    leads: reading.leads,
    verdict: reading.verdict.kind,
    nextStep: reading.nextStep,
    checkup: {
      months: figure(reading.checkup.months, M.checkupMonths),
      alert: figure(reading.checkup.alert, M.alert),
      minMonths: figure(reading.checkup.minMonths, M.minMonths),
      fullMonths: figure(reading.checkup.fullMonths, M.fullMonths),
    },
    emergencyFund: reading.emergencyFund && fundOf(reading.emergencyFund),
    savingsGoals: {
      totalSaved: figure(reading.savingsGoals.totalSaved, M.totalSaved),
      goals: table(
        GOAL_LEGEND,
        reading.savingsGoals.goals.map((g) => ({
          ...g,
          name: untrusted(g.name, LABEL_LIMIT),
        })),
      ),
    },
    cash: {
      amount: figure(reading.cash.amount, M.cash),
      source: reading.cash.source,
      cacheAgeDays: figure(reading.cash.cacheAgeDays, M.cacheAgeDays),
    },
    retirement: reading.retirement && {
      total: figure(reading.retirement.total, M.retirementTotal),
      accessibleNow: figure(reading.retirement.accessibleNow, M.accessibleNow),
      locked: figure(reading.retirement.locked, M.locked),
      notJudged: figure(reading.retirement.notJudged, M.notJudged),
      byTaxBucket: bucketsOf(reading.retirement.byTaxBucket),
    },
    portfolio: reading.portfolio && {
      total: figure(reading.portfolio.total, M.portfolioTotal),
      byTaxBucket: bucketsOf(reading.portfolio.byTaxBucket),
    },
    snapshotDate: reading.snapshotDate,
    notes: untrustedAll(reading.notes),
    notIncluded: [
      "The home, other assets and debts: net_worth_history has them.",
      "Tax owed on what comes out: Ledgr doesn't work it out for an emergency draw.",
      "Each sinking fund's upcoming planned spending: the Savings page shows it.",
    ],
  }),
});
