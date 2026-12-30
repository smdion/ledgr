// The words of a plan what-if, as the chat sends them: each lever's change, why one can't run,
// and what a what-if leaves out.
import type { WhatIfRefusal } from "@/lib/config/what-if-levers";
import { formatCurrency } from "@/lib/utils/format";

/** A retire-age move in words: "Retire 2 years sooner". */
export function retireYearsChange(years: number) {
  const count = Math.abs(years);
  const unit = count === 1 ? "year" : "years";
  return `Retire ${count} ${unit} ${years < 0 ? "sooner" : "later"}`;
}

/** A Retirement budget change in words: "Spend $1,000 a month more in retirement". */
export function retirementSpendingChange(monthly: number) {
  const value = Math.abs(monthly);
  const amount = formatCurrency(value, Number.isInteger(value) ? 0 : 2);
  return `Spend ${amount} a month ${monthly < 0 ? "less" : "more"} in retirement`;
}

/** Why a what-if can't run on this plan. */
export const WHAT_IF_REFUSALS: Record<WhatIfRefusal, string> = {
  notSetUp: "The what-if can't run: the Projection isn't set up yet.",
  noEarner:
    "The what-if can't move retirement: no one in the plan has a job to retire from.",
  alreadyRetired:
    "The what-if can't move retirement: someone with a job in the plan has already retired.",
  retiresInThePast:
    "The what-if can't move retirement that far: someone would retire before this year.",
  retiresAtPlanEnd:
    "The what-if can't move retirement that far: someone would retire at or after the plan's end age.",
  spendingBelowZero:
    "The what-if can't lower spending that far: the Retirement budget would go below $0.",
};

/** More saved each month until retirement, in words: "Save $500 a month more". */
export function extraSavingChange(monthly: number) {
  return `Save ${formatCurrency(monthly, Number.isInteger(monthly) ? 0 : 2)} a month more`;
}

/** What every what-if answer says it is. */
export const WHAT_IF_NOT_YOUR_PLAN =
  "This is a what-if, not your plan. Nothing is saved, and no page shows it.";

/** Why the what-if has no Simulation answer. */
export const WHAT_IF_NO_SIMULATION =
  "A what-if runs at fixed returns only; the Simulation doesn't run for it.";

/** What a what-if keeps from the saved plan. */
export const WHAT_IF_KEEPS_CHANGES_BY_YEAR =
  "Changes by year stay on their calendar years; they don't move with a moved retirement.";

/** Where extra saving goes, and what it leaves out. */
export const WHAT_IF_EXTRA_SAVING =
  "Extra saving goes into a taxable brokerage account held as Retirement money, once a year, rising with inflation, from next month until the year before retirement. It doesn't model an employer match, a tax deduction or a Roth account, so saving in a 401(k), IRA or HSA with room left would do better. It assumes spending falls to pay for it.";

/** Why a spending change misses the years whose spending is typed by year. */
export const WHAT_IF_TYPED_SPENDING =
  "Some retirement years have spending typed in Changes by year, so those years, and the years that carry it on, keep their typed amount.";

/** Why a spending change moves little under a strategy that sizes from the balance. */
export const WHAT_IF_SIZED_FROM_BALANCE =
  "The spending strategy sets some years' withdrawals from the balance, not the Retirement budget, so a spending change moves those years little.";
