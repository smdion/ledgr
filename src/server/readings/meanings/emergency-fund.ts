/** What each figure of the chat's emergency fund reading means, in the Savings, Net Worth and
 *  Tax Buckets pages' words. */
import type { Meaning } from "@/server/tools/figures";

const SNAPSHOT = "from the latest portfolio snapshot";
const IN_CASH =
  "A savings goal's recorded balance is held in cash, so it is part of Cash: never add the two. Money lent out of the fund (Self-Loan) is not in Cash.";
const LENT =
  "It counts the emergency fund at With Repay: money lent out of the fund counts as if it were back, though it is not there today.";
const EARLY = "What can come out today without a penalty is in Accessible now.";

export const EFUND_MEANINGS = {
  checkupMonths: {
    label: "Emergency Fund (Financial Checkup)",
    means:
      "Months of essential spending the emergency fund covers, counting its self-loans as repaid (Repaid Months): the Financial Checkup's Emergency Fund row.",
    glossary: "Emergency fund",
    calculation: "HH-33",
  },
  alert: {
    label: "Checkup warning",
    means:
      "Yes when the Financial Checkup marks the Emergency Fund row as a warning.",
    calculation: "HH-33",
  },
  shortfall: {
    label: "To reach the Checkup's target",
    means:
      "What to add to the emergency fund to reach the Checkup's target months: target months less Repaid Months, times Essentials a month.",
    calculation: "HH-33",
  },
  minMonths: {
    label: "Checkup target",
    means:
      "Ledgr's Financial Checkup counts the fund as reached at this many months.",
    calculation: "HH-33",
  },
  fullMonths: {
    label: "Fully stocked",
    means:
      "The Financial Checkup calls the fund fully stocked at this many months.",
    calculation: "HH-33",
  },
  balance: {
    label: "Current Fund",
    means: `The emergency fund's balance today, as its savings goal records it: also the Savings page's Emergency Fund True Balance. Money lent out is already gone from it, so nothing is taken off. ${IN_CASH}`,
    calculation: "HH-33",
  },
  selfLoans: {
    label: "Self-Loan",
    means:
      "Money lent out of the emergency fund and still owed back to it. It is lent out, so it is not money to reach today.",
    calculation: "HH-33",
  },
  balanceWithRepay: {
    label: "With Repay",
    means:
      "Current Fund plus Self-Loan, counting lent money as if it were back: the Savings Goals card's With Repay, and the Total Saved card's Emergency Fund line.",
    calculation: "HH-33",
  },
  currentMonths: {
    label: "Current Months",
    means:
      "Current Fund divided by Essentials a month: the Savings page's Emergency Fund card's months.",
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
      "The Budget items marked essential, a month, in the emergency fund's Budget column: what every months figure here divides by.",
    calculation: "HH-33",
  },
  targetMonths: {
    label: "Target months",
    means:
      "The target for the fund, in months of essentials: the goal's own, else Ledgr's default.",
    calculation: "HH-33",
  },
  targetAmount: {
    label: "Target",
    means: "Target months times Essentials a month.",
    calculation: "HH-33",
  },
  neededAfterRepay: {
    label: "Needed",
    means:
      "Target less With Repay: above zero is still needed, below zero is ahead of the target.",
    calculation: "HH-33",
  },
  totalSaved: {
    label: "Total Saved",
    means: `Every active savings goal's balance added up: the Savings page's Total Saved. ${LENT} ${IN_CASH}`,
    calculation: "HH-32",
  },
  goalBalance: {
    label: "Goal balance",
    means: "A savings goal's balance today. The row names the goal.",
    calculation: "HH-32",
  },
  emergencyGoalBalance: {
    label: "Emergency fund goal balance",
    means:
      "The emergency fund goal's balance, as Total Saved counts it: With Repay, with lent money counted as if it were back.",
    calculation: "HH-32",
  },
  goalTarget: {
    label: "Goal target",
    means: "A savings goal's target balance. The row names the goal.",
    calculation: "HH-32",
  },
  goalMonthly: {
    label: "Goal monthly",
    means:
      "What the active Budget profile puts toward the goal each month. The row names the goal.",
    calculation: "HH-32",
  },
  goalMonthsToTarget: {
    label: "Months to target",
    means:
      "Months until the goal's projected balance first reaches its target, with its planned spending, month changes and pay raises counted. The Savings Goals card shows this count for a goal that is on track, and no count for any other. The row names the goal; zero once the target is met, absent when the goal has no target or doesn't reach it in the decades Ledgr looks ahead.",
    calculation: "HH-34",
  },
  goalStatus: {
    label: "Goal status",
    means:
      "How the Savings page and the Savings Goals card judge the goal on its projected balance, over the years the Savings page is set to show. On track means it holds its target in its target month. With no fixed target, On track means its planned spending never takes it below zero. Behind means it is under target with no target date, or the date has come. Date past view means its date is after those years and it is still short at their end. Needs attention means planned spending takes it below zero. The row names the goal.",
    calculation: "HH-34",
  },
  cash: {
    label: "Cash",
    means:
      "Cash today as the Net Worth page counts it: the budget app's checking, savings and cash accounts, else the cash amount entered in Ledgr. The savings goals' balances are part of it, not extra to it. Money lent out of the emergency fund (Self-Loan) is not in it.",
    calculation: "HH-22",
  },
  cashSource: {
    label: "Cash source",
    means: "Where Cash comes from: the budget app, or entered in Ledgr.",
    calculation: "HH-22",
  },
  cacheAgeDays: {
    label: "Cash read",
    means: "Days since the budget app's balances were fetched.",
    calculation: "HH-22",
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
      "The part of Retirement money that can come out today without the early-withdrawal penalty, as Tax Buckets counts it. Examples are Roth contributions, or a workplace plan's money freed by leaving the job in or after the year of the age the law sets. Income tax can still apply.",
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
    calculation: "RET-19",
  },
  portfolioTotal: {
    label: "Portfolio money",
    means: `Every account whose parent category is Portfolio (savings outside retirement accounts, such as a brokerage account), ${SNAPSHOT}. No early-withdrawal penalty applies; selling can owe capital gains tax.`,
    glossary: "Retirement vs Portfolio money",
    calculation: "RET-27",
  },
  preTax: {
    label: "Traditional",
    means: `Pre-tax in, tax at withdrawal as ordinary income. ${EARLY}`,
    calculation: "RET-27",
  },
  taxFree: {
    label: "Roth",
    means: `After-tax in, tax-free growth, tax-free at a qualified withdrawal. ${EARLY}`,
    calculation: "RET-27",
  },
  hsa: {
    label: "HSA",
    means:
      "Pre-tax in, tax-free out for qualified medical costs. For a medical emergency it can come out with no tax and no penalty, even when counted as Locked or Not judged.",
    calculation: "RET-27",
  },
  afterTax: {
    label: "After-tax / Brokerage",
    means: "After-tax in, capital gains tax on growth.",
    calculation: "RET-27",
  },
} satisfies Record<string, Meaning>;
