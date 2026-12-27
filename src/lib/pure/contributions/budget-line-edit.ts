/** A linked contribution's amount set from its budget line, a flat amount a month. */
import type { LinkedEditRefusal } from "@/lib/config/display-labels/budget-saves";
import { roundToCents } from "@/lib/utils/math";

/** Inverse of computeAnnualContribution for the dollar methods; why not for the rest. */
function computeContributionValueFromMonthly(
  method: string,
  monthlyAmount: number,
  periodsPerYear: number,
): number | LinkedEditRefusal {
  switch (method) {
    case "fixed_monthly":
      return monthlyAmount;
    case "fixed_per_period":
      if (periodsPerYear === 0) return "no-pay-schedule";
      return (monthlyAmount * 12) / periodsPerYear;
    case "fixed_annual":
      return monthlyAmount * 12;
    case "percent_of_salary":
      return "percent-of-pay";
    default:
      throw new Error(
        `Cannot edit a "${method}" contribution account from a flat monthly amount`,
      );
  }
}

/** A Contribution Profile's account entries, by account id. */
type Entries = Record<string, Record<string, unknown>>;

/**
 * One edit merged into a profile's account entries: the next entries (`accounts` itself for
 * the same rounded value), or why the edit can't be saved.
 */
export function mergeContributionAccountEdit(
  accounts: Entries,
  contributionAccountId: number,
  monthlyAmount: number,
  /** rowPaySchedule's; 0: no one schedule applies. Undefined: the account is gone. */
  periodsPerYear: number | undefined,
): Entries | LinkedEditRefusal {
  if (periodsPerYear === undefined) return "deleted";
  const accountFields = accounts[String(contributionAccountId)] ?? {};

  // No account-level method to fall back to — a not-yet-valued account
  // defaults to fixed_monthly, the exact unit this edit is already in.
  const method = String(accountFields.contributionMethod ?? "fixed_monthly");
  const value = computeContributionValueFromMonthly(
    method,
    monthlyAmount,
    periodsPerYear,
  );
  if (typeof value === "string") return value;

  const newValue = roundToCents(value);
  const currentValue = accountFields.contributionValue;
  if (currentValue != null && Math.abs(newValue - Number(currentValue)) < 0.005)
    return accounts;

  return {
    ...accounts,
    [String(contributionAccountId)]: {
      ...accountFields,
      contributionValue: String(newValue),
      contributionMethod: method,
    },
  };
}
